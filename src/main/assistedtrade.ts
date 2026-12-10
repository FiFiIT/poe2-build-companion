import { searchStats, withWornMinimums } from '../shared/searchstats';
import type { ItemInfo, Stats, UpgradeRequest } from '../shared/types';
import { movementSpeedOf, MOVEMENT_SPEED_STAT, weightedSearchUrl, type PobModWeight, type TradeQuery } from '../shared/upgrades';
import { blockingWarnings, judgeSlot } from '../shared/verdict';

type Calculate = <T>(cmd: string, args: Record<string, unknown>) => Promise<T>;
export type AssistedRequest = Pick<UpgradeRequest, 'budget' | 'currency' | 'dpsWeight' | 'instantOnly' | 'wornMinimum'> & { league: string };
export const rankingModes = ['weighted', 'dps', 'ehp', 'maximum_hit', 'movement_speed', 'cost_effectiveness'] as const;
export type Ranking = (typeof rankingModes)[number];
export interface ManualCandidate {
  id: string;
  itemText: string;
  amount: number;
  currency: AssistedRequest['currency'];
  priceSource: 'observed_listing' | 'estimate';
  listingId?: string;
}

const SET_LIMIT = 64;

export async function recommendSearch(calculate: Calculate, slot: string, current: ItemInfo | null, req: AssistedRequest) {
  const { query, mods, defences } = await calculate<{
    query: TradeQuery; mods: PobModWeight[]; defences?: Parameters<typeof searchStats>[1]['defences'];
  }>('upgradeQuery', {
    slot, dpsWeight: req.dpsWeight, ehpWeight: 1 - req.dpsWeight,
    instantOnly: req.instantOnly, maxPrice: req.budget, maxPriceType: req.currency,
  });
  const wornMods = current?.mods.map((mod) => mod.text) ?? [];
  const stats = searchStats(mods, { slot, defences: defences ?? null });
  const recommended = req.wornMinimum ? withWornMinimums(stats, wornMods) : stats;
  const minimumMovementSpeed = slot === 'Boots' ? movementSpeedOf(wornMods) : 0;
  const required = recommended.flatMap((stat) => stat.atLeast === undefined ? [] : [{ id: stat.id, value: { min: stat.atLeast } }]);
  if (minimumMovementSpeed > 0) required.push({ id: MOVEMENT_SPEED_STAT, value: { min: minimumMovementSpeed } });
  if (required.length) query.query.stats.push({ type: 'and', filters: required });
  return {
    slot, current: current?.title ?? current?.name ?? null,
    searchUrl: weightedSearchUrl(req.league, query, null),
    criteria: { budget: req.budget, currency: req.currency, instantOnly: req.instantOnly, minimumMovementSpeed, recommended },
  };
}

const hitTypes = ['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos'] as const;
const attributes = ['Str', 'Dex', 'Int'] as const;

function measured(stats: Stats) {
  const maximumHits = Object.fromEntries(hitTypes.map((type) => [type, stats[`${type}MaximumHitTaken`] ?? null]));
  const hits = Object.values(maximumHits);
  return {
    dps: stats.CombinedDPS ?? null, ehp: stats.TotalEHP ?? null, maximumHits,
    weakestMaximumHit: hits.every((hit) => hit !== null) ? Math.min(...hits as number[]) : null,
    movementSpeedPct: stats.EffectiveMovementSpeedMod == null ? null : Math.round((stats.EffectiveMovementSpeedMod - 1) * 1000) / 10,
  };
}

function unmetRequirements(stats: Stats) {
  return {
    attributes: attributes.flatMap((attribute) => {
      const actual = stats[attribute];
      const required = stats[`Req${attribute}`];
      return actual != null && required != null && actual < required ? [{ attribute, actual, required }] : [];
    }),
    resistances: hitTypes.slice(1).flatMap((element) => {
      const missing = stats[`Missing${element}Resist`];
      return missing != null && missing > 0 ? [{ element, missing }] : [];
    }),
  };
}

function comparison(before: Stats, after: Stats, slot: string, replaces: string | null, dpsWeight: number, price: number | null) {
  const verdict = judgeSlot(before, { slot, replaces, after, delta: {} });
  const dpsChangePct = (before.CombinedDPS ?? 0) > 0 && after.CombinedDPS != null ? verdict.dpsPct : null;
  const ehpChangePct = (before.TotalEHP ?? 0) > 0 && after.TotalEHP != null ? verdict.ehpPct : null;
  const weightedGainPct = (dpsChangePct === null && dpsWeight > 0) || (ehpChangePct === null && dpsWeight < 1)
    ? null
    : (dpsChangePct ?? 0) * dpsWeight + (ehpChangePct ?? 0) * (1 - dpsWeight);
  return {
    after: measured(after), dpsChangePct, ehpChangePct, weightedGainPct,
    gainPerBudgetCurrency: price !== null && weightedGainPct !== null ? weightedGainPct / price : null,
    blocking: blockingWarnings(before, after), warnings: verdict.warnings, unmetRequirements: unmetRequirements(after),
  };
}

function priceDetails(candidate: ManualCandidate) {
  return { amount: candidate.amount, currency: candidate.currency, source: candidate.priceSource, independentlyVerified: false };
}

function itemDetails(item: ItemInfo) {
  return { name: item.title ?? item.name, base: item.base, quality: item.quality ?? null, mods: item.mods };
}

function rank<T extends ReturnType<typeof comparison>>(candidates: T[], mode: Ranking, cost: (candidate: T) => number, overBudget: (candidate: T) => boolean = () => false) {
  const metric = (candidate: T) => ({
    weighted: candidate.weightedGainPct, dps: candidate.after.dps, ehp: candidate.after.ehp,
    maximum_hit: candidate.after.weakestMaximumHit, movement_speed: candidate.after.movementSpeedPct,
    cost_effectiveness: candidate.gainPerBudgetCurrency,
  })[mode] ?? -Infinity;
  const bucket = (candidate: T) => Number(candidate.blocking.length > 0 || overBudget(candidate));
  candidates.sort((a, b) => bucket(a) - bucket(b) || metric(b) - metric(a) || cost(a) - cost(b));
}

/** Evaluates already acquired items. No market client, exchange rates or network dependency. */
export async function evaluateCandidates(calculate: Calculate, slot: string, candidates: ManualCandidate[], req: AssistedRequest, rankBy: Ranking) {
  const { before, replaces, results } = await calculate<{
    before: Stats; replaces: string | null;
    results: ({ key: string; after: Stats; item: ItemInfo; qualityNote?: string } | { key: string; error: string })[];
  }>('evaluate', { slot, items: candidates.map(({ id, itemText }) => ({ key: id, itemText })) });
  const errors: { id: string; error: string }[] = [];
  const ranked = results.flatMap((result) => {
    const candidate = candidates.find(({ id }) => id === result.key)!;
    if ('error' in result) {
      errors.push({ id: candidate.id, error: result.error });
      return [];
    }
    const comparablePrice = candidate.currency === req.currency ? candidate.amount : null;
    const withinBudget = comparablePrice === null ? null : comparablePrice <= req.budget;
    return [{
      id: candidate.id, item: itemDetails(result.item),
      ...(result.qualityNote ? { qualityNote: result.qualityNote } : {}),
      price: priceDetails(candidate), withinBudget,
      ...comparison(before, result.after, slot, replaces, req.dpsWeight, comparablePrice),
    }];
  });
  rank(ranked, rankBy, (candidate) => candidate.price.currency === req.currency ? candidate.price.amount : Infinity, (candidate) => candidate.withinBudget === false);
  return { slot, replaces, before: measured(before), baselineUnmetRequirements: unmetRequirements(before), rankBy, ranked, errors };
}

interface SetRequest {
  key: string;
  items: { key: string; slot: string; itemText: string }[];
}
export interface SetCalculations {
  before: Stats;
  results: ({
    key: string;
    after: Stats;
    items: { key: string; slot: string; replaces: string | null; item: ItemInfo; qualityNote?: string }[];
  } | { key: string; error: string })[];
}

/** Exhaustive within the batch limit. One option per slot, including keeping the worn item. */
export async function optimizeEquipment(
  calculate: (sets: SetRequest[]) => Promise<SetCalculations>,
  groups: ReadonlyMap<string, ManualCandidate[]>,
  req: AssistedRequest,
  rankBy: Ranking,
) {
  const candidates = new Map<string, ManualCandidate>();
  const excluded: { id: string; slot: string; reason: string }[] = [];
  const options = [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([slot, items]) =>
    items.flatMap((item) => {
      if (item.currency !== req.currency || item.amount > req.budget) {
        excluded.push({ id: item.id, slot, reason: item.currency !== req.currency ? 'different currency' : 'over budget' });
        return [];
      }
      candidates.set(item.id, item);
      return [{ key: item.id, slot, itemText: item.itemText }];
    }));
  const sets: SetRequest[] = [];
  const totals = new Map<string, number>();
  function collect(index: number, items: SetRequest['items'], total: number) {
    if (index === options.length) {
      if (!items.length) return;
      if (sets.length === SET_LIMIT) throw new Error(`More than ${SET_LIMIT} affordable sets. Select fewer candidates or a smaller budget.`);
      const key = String(sets.length + 1);
      sets.push({ key, items });
      totals.set(key, total);
      return;
    }
    collect(index + 1, items, total);
    for (const item of options[index]) {
      const candidate = candidates.get(item.key)!;
      const next = total + candidate.amount;
      const duplicate = candidate.listingId && items.some(({ key }) => candidates.get(key)?.listingId === candidate.listingId);
      if (!duplicate && Number.isFinite(next) && next - req.budget <= Number.EPSILON * req.budget * options.length) {
        collect(index + 1, [...items, item], next);
      }
    }
  }
  collect(0, [], 0);
  const { before, results } = await calculate(sets);
  const errors: { ids: string[]; error: string }[] = [];
  const ranked = results.flatMap((result) => {
    if ('error' in result) {
      errors.push({ ids: sets[Number(result.key) - 1].items.map((item) => item.key), error: result.error });
      return [];
    }
    const total = totals.get(result.key)!;
    const items = result.items.map(({ key, slot, replaces, item, qualityNote }) => ({
      id: key, slot, replaces, item: itemDetails(item), price: priceDetails(candidates.get(key)!),
      ...(qualityNote ? { qualityNote } : {}),
    }));
    return [{
      action: 'replace' as const, items, totalPrice: { amount: total, currency: req.currency, includesEstimate: items.some(({ price }) => price.source === 'estimate') },
      ...comparison(before, result.after, 'Equipment set', null, req.dpsWeight, total),
    }];
  });
  const keep = {
    action: 'keep' as const, items: [],
    totalPrice: { amount: 0, currency: req.currency, includesEstimate: false },
    ...comparison(before, before, 'Equipment set', null, req.dpsWeight, null),
    gainPerBudgetCurrency: 0,
  };
  const alternatives = [...ranked, keep];
  rank(alternatives, rankBy, (candidate) => candidate.totalPrice.amount);
  return { before: measured(before), baselineUnmetRequirements: unmetRequirements(before), rankBy, evaluated: results.length, ranked: alternatives, errors, excluded };
}
