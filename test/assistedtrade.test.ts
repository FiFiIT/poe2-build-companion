import { describe, expect, it } from 'vitest';
import { evaluateCandidates, optimizeEquipment, type AssistedRequest, type ManualCandidate, type SetCalculations } from '../src/main/assistedtrade';
import type { ItemInfo, Stats } from '../src/shared/types';

const request: AssistedRequest = { league: 'Standard', budget: 10, currency: 'divine', dpsWeight: 0.5, instantOnly: true };
const item: ItemInfo = { name: 'Boots', base: 'Sandals', rarity: 'RARE', corrupted: false, mods: [], raw: '' };
const before: Stats = {
  CombinedDPS: 100, TotalEHP: 100, PhysicalMaximumHitTaken: 100, FireMaximumHitTaken: 200,
  ColdMaximumHitTaken: 200, LightningMaximumHitTaken: 200, ChaosMaximumHitTaken: 200,
  EffectiveMovementSpeedMod: 1.2, Str: 95, ReqStr: 100, MissingFireResist: 10,
};
const candidate = (id: string, amount: number, currency: ManualCandidate['currency'] = 'divine'): ManualCandidate =>
  ({ id, itemText: id, amount, currency, priceSource: id === 'speed' ? 'estimate' : 'observed_listing' });
const candidates = [candidate('damage', 8), candidate('defence', 6), candidate('speed', 1), candidate('otherCurrency', 1, 'exalted'), candidate('overBudget', 12), candidate('invalid', 2)];
const after: Record<string, Stats> = {
  damage: { ...before, CombinedDPS: 140 },
  defence: { ...before, TotalEHP: 150, PhysicalMaximumHitTaken: 130 },
  speed: { ...before, CombinedDPS: 120, EffectiveMovementSpeedMod: 1.4 },
  otherCurrency: before,
  overBudget: { ...before, CombinedDPS: 500, TotalEHP: 500 },
};
const calculate = async <T>(cmd: string, args: Record<string, unknown>) => {
  expect(cmd).toBe('evaluate');
  expect(args).toEqual({ slot: 'Boots', items: candidates.map((c) => ({ key: c.id, itemText: c.itemText })) });
  return {
    before, replaces: 'Current Boots',
    results: candidates.map(({ id }) => id === 'invalid' ? { key: id, error: 'Cannot parse' } : { key: id, item, after: after[id] }),
  } as T;
};

describe('manual trade candidates', () => {
  it.each([
    ['weighted', 'defence'], ['dps', 'damage'], ['ehp', 'defence'],
    ['maximum_hit', 'defence'], ['movement_speed', 'speed'], ['cost_effectiveness', 'speed'],
  ] as const)('ranks by %s with over-budget candidates last', async (mode, top) => {
    const result = await evaluateCandidates(calculate, 'Boots', candidates, request, mode);
    expect(result.ranked[0].id).toBe(top);
    expect(result.ranked.at(-1)).toMatchObject({ id: 'overBudget', withinBudget: false });
    expect(result.replaces).toBe('Current Boots');
  });

  it('labels price provenance and reports existing deficits, incomparable prices and invalid items', async () => {
    const result = await evaluateCandidates(calculate, 'Boots', candidates, request, 'weighted');
    expect(result.ranked.find((c) => c.id === 'speed')?.price).toMatchObject({ source: 'estimate', independentlyVerified: false });
    expect(result.ranked.find((c) => c.id === 'defence')?.price).toMatchObject({ source: 'observed_listing', independentlyVerified: false });
    expect(result.ranked.find((c) => c.id === 'otherCurrency')).toMatchObject({ withinBudget: null, gainPerBudgetCurrency: null });
    expect(result.ranked[0].unmetRequirements).toEqual({ attributes: [{ attribute: 'Str', actual: 95, required: 100 }], resistances: [{ element: 'Fire', missing: 10 }] });
    expect(result.errors).toEqual([{ id: 'invalid', error: 'Cannot parse' }]);
  });
});

describe('shared upgrade budget', () => {
  it('recommends keeping all equipment for worse or unaffordable candidates', async () => {
    const calculateSet = async (sets: { key: string }[]): Promise<SetCalculations> => ({
      before,
      results: sets.map(({ key }) => ({
        key, after: { ...before, CombinedDPS: 90, TotalEHP: 95 },
        items: [{ key: 'poor', slot: 'Boots', replaces: 'Current Boots', item }],
      })),
    });
    const groups = new Map([['Boots', [candidate('poor', 1)]]]);
    for (const rankBy of ['weighted', 'cost_effectiveness', 'movement_speed'] as const) {
      const result = await optimizeEquipment(calculateSet, groups, request, rankBy);
      expect(result.ranked[0]).toMatchObject({ action: 'keep', totalPrice: { amount: 0 }, dpsChangePct: 0, ehpChangePct: 0 });
    }
    const result = await optimizeEquipment(calculateSet, groups, { ...request, budget: 0.5 }, 'ehp');
    expect(result.evaluated).toBe(0);
    expect(result.ranked.map(({ action }) => action)).toEqual(['keep']);
  });

  it('enumerates affordable alternatives, keeping worn slots or replacing them together', async () => {
    const groups = new Map([
      ['Ring 1', [{ ...candidate('first', 0.1), listingId: 'same listing' }, candidate('too-expensive', 4)]],
      ['Ring 2', [{ ...candidate('duplicate', 0.1), listingId: 'same listing' }, candidate('speed', 0.2), candidate('wrong-currency', 1, 'exalted')]],
    ]);
    const result = await optimizeEquipment(async (sets) => {
      expect(sets.map(({ items }) => items.map(({ key }) => key))).toEqual([
        ['duplicate'], ['speed'], ['first'], ['first', 'speed'],
      ]);
      return {
        before,
        results: sets.map((set) => ({
          key: set.key,
          after: { ...before, TotalEHP: set.items.length === 2 ? 200 : 100 },
          items: set.items.map((entry) => ({ ...entry, replaces: 'Current Ring', item })),
        })),
      };
    }, groups, { ...request, budget: 0.3 }, 'ehp');
    expect(result.ranked[0].items.map(({ id }) => id)).toEqual(['first', 'speed']);
    expect(result.ranked[0].totalPrice.amount).toBeCloseTo(0.3);
    expect(result.ranked[0].totalPrice.includesEstimate).toBe(true);
    expect(result.excluded.map(({ reason }) => reason)).toEqual(['over budget', 'different currency']);
  });

  it('does not silently truncate the optimization search space or call PoB on an oversized batch', async () => {
    const groups = new Map(['Boots', 'Helmet', 'Belt'].map((slot) => [
      slot, Array.from({ length: 5 }, (_, i) => candidate(slot + i, 1)),
    ]));
    const neverCalled = async (): Promise<SetCalculations> => { throw new Error('PoB was called'); };
    await expect(optimizeEquipment(neverCalled, groups, request, 'ehp')).rejects.toThrow('More than 64');
  });
});
