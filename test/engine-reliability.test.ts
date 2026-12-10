import { buildSync } from 'esbuild';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Engine } from '../src/main/engine';
import { evaluateCandidates, optimizeEquipment, recommendSearch, type AssistedRequest, type SetCalculations } from '../src/main/assistedtrade';
import { decodeBuildCode } from '../src/shared/buildcode';
import { tradeItemToPob, type TradeItem } from '../src/shared/tradeitem';
import type { Comparison, Overview } from '../src/shared/types';

describe.skipIf(process.platform !== 'win32')('headless PoB simulation reliability', () => {
  let directory: string;
  let engine: Engine;
  let baseline: Overview;
  const xml = decodeBuildCode(readFileSync('test/fixtures/deadeye.code', 'utf8').trim());
  const boots = JSON.parse(readFileSync('test/fixtures/trade-boots.json', 'utf8'))[0].item as TradeItem;
  const itemText = tradeItemToPob({ ...boots, properties: boots.properties?.filter((p) => p.name !== 'Quality') });
  const request: AssistedRequest = { league: 'Standard', budget: 10, currency: 'divine', dpsWeight: 0.6, instantOnly: true };

  beforeAll(async () => {
    directory = mkdtempSync(resolve('.engine-test-'));
    const host = join(directory, 'engine.cjs');
    buildSync({ entryPoints: ['src/engine/host.ts'], outfile: host, bundle: true, platform: 'node', external: ['koffi'] });
    const bridge = readFileSync('src/engine/bridge.lua', 'utf8')
      .replace('\t\t\tafter = pickStats(build.calcsTab.mainOutput)', '\t\t\t' + [
        'if req.testWait then while true do end end',
        'if req.testError then error("injected calculation error") end',
        'after = pickStats(build.calcsTab.mainOutput)',
      ].join('\n\t\t\t'))
      .replace('local restored, restoreErr = pcall(function()', 'local restored, restoreErr = pcall(function()\n\t\t\tif req.testRestoreError then error("injected restoration error") end')
      .replace('local changes = applyEquips(set.items, true)', 'local changes = applyEquips(set.items, true)\n\t\t\tif set.testWait then while true do end end');
    writeFileSync(join(directory, 'bridge.lua'), bridge);
    engine = new Engine(host, resolve('vendor/PathOfBuilding-PoE2'));
    await engine.request('load', { xml });
    baseline = await overview();
  }, 30_000);

  afterAll(() => {
    engine?.stop();
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  const overview = async () => (await engine.request<Overview>('overview')).result;
  const calculate = async <T>(cmd: string, args: Record<string, unknown>) => (await engine.request<T>(cmd, args)).result;
  const mods = ['+150 to maximum Life'];

  it('restores full overview after an exception while temporary modifiers are active', async () => {
    await expect(engine.request('whatIf', { mods, testError: true })).rejects.toThrow('injected calculation error');
    expect(await overview()).toEqual(baseline);
  });

  it('restarts from the committed snapshot if temporary state cannot be restored', async () => {
    await expect(engine.request('whatIf', { mods, testRestoreError: true })).rejects.toThrow('injected restoration error');
    expect(await overview()).toEqual(baseline);
  }, 30_000);

  it('serializes competing simulations and skips a cancelled queued operation', async () => {
    const controller = new AbortController();
    const first = engine.request<{ before: Overview['stats']; after: Overview['stats'] }>('whatIf', { mods });
    const skipped = expect(engine.request('whatIf', { mods, testError: true }, 5000, controller.signal)).rejects.toThrow(/abort/i);
    const second = engine.request<{ before: Overview['stats']; after: Overview['stats'] }>('whatIf', { mods: ['+54 to Strength'] });
    controller.abort();
    const [a, b, , read] = await Promise.all([first, second, skipped, overview()]);
    expect(a.result.before).toEqual(baseline.stats);
    expect(b.result.before).toEqual(baseline.stats);
    expect(a.result.after.Life).not.toEqual(b.result.after.Life);
    expect(read).toEqual(baseline);
  });

  it('terminates a cancelled calculation and restores before serving a queued read', async () => {
    const controller = new AbortController();
    const calculation = engine.request('whatIf', { mods, testWait: true }, 10_000, controller.signal);
    const read = overview();
    const timer = setTimeout(() => controller.abort(), 150);
    try {
      await expect(calculation).rejects.toThrow('Calculation cancelled');
      expect(await read).toEqual(baseline);
    } finally {
      clearTimeout(timer);
    }
  }, 30_000);

  it('terminates a timed-out calculation and restores before serving a queued read', async () => {
    const calculation = engine.request('whatIf', { mods, testWait: true }, 150);
    const read = overview();
    await expect(calculation).rejects.toThrow('in time');
    expect(await read).toEqual(baseline);
  }, 30_000);

  it.each([undefined, 0, 7, 20])('preserves quality %s when parsing and simulating replacements', async (quality) => {
    const text = quality === undefined ? itemText : itemText.replace(/(Item Level: [^\r\n]+)/, `$1\nQuality: ${quality}%`);
    const comparison = await calculate<Comparison>('compare', { itemText: text });
    expect(comparison.item.quality).toBe(quality ?? 0);
    expect(comparison.qualityNote).toBe(quality === undefined ? 'No quality was supplied. PoB used 0%.' : undefined);
    const result = await evaluateCandidates(calculate, 'Boots', [
      { id: 'boots', itemText: text, amount: 2, currency: 'divine', priceSource: 'observed_listing' },
    ], request, 'ehp');
    expect(result.ranked[0].item.quality).toBe(quality ?? 0);
    expect(result.ranked[0].after.ehp).toBe(comparison.slots.find((slot) => slot.slot === 'Boots')?.after.TotalEHP);
    expect(await overview()).toEqual(baseline);
  });

  it('preserves quality and corruption for a manually supplied corrupted item', async () => {
    const text = itemText.replace(/(Item Level: [^\r\n]+)/, '$1\nQuality: 7%') + '\nCorrupted';
    const comparison = await calculate<Comparison>('compare', { itemText: text });
    expect(comparison.item).toMatchObject({ quality: 7, corrupted: true });
    expect(await overview()).toEqual(baseline);
  });

  it('generates offline weighted criteria for an explicit league and price currency', async () => {
    const current = baseline.gear.find((g) => g.slot === 'Boots')!.item;
    const result = await recommendSearch(calculate, 'Boots', current, request);
    const url = new URL(result.searchUrl);
    const search = JSON.parse(url.searchParams.get('q')!);
    expect(url.pathname).toBe('/trade2/search/poe2/Standard');
    expect(search.query.filters.trade_filters.filters.price).toEqual({ max: 10, option: 'divine' });
    expect(result.criteria.recommended.length).toBeGreaterThan(0);
    expect(await overview()).toEqual(baseline);
  }, 30_000);

  it('replays the last successful local equip after a timeout', async () => {
    const equipped = (await engine.request<Overview>('equip', { slot: 'Boots', itemText })).result;
    expect(equipped.gear).not.toEqual(baseline.gear);
    await expect(engine.request('whatIf', { mods, testWait: true }, 150)).rejects.toThrow('in time');
    expect(await overview()).toEqual(equipped);
    await engine.request('load', { xml });
  }, 30_000);

  const helmet = 'Rarity: Rare\nNew Ward\nGrinning Mask\nItem Level: 80\nQuality: 7%\nImplicits: 0\n+120 to maximum Life\n+20% to Fire Resistance';
  const completeSet = { key: 'valid', items: [{ key: 'boots', slot: 'Boots', itemText }, { key: 'helmet', slot: 'Helmet', itemText: helmet }] };

  it('calculates the same stats as an actual two-slot equip in a test instance and isolates failed sets', async () => {
    const invalid = { ...completeSet, key: 'invalid', items: [completeSet.items[0], { ...completeSet.items[1], itemText: 'invalid item' }] };
    const response = await engine.evaluateSets<SetCalculations>([invalid, completeSet]);
    expect(response.result.before).toEqual(baseline.stats);
    expect(response.result.results[0]).toMatchObject({ key: 'invalid', error: expect.stringContaining('Helmet') });
    expect(response.result.results[1]).toMatchObject({ key: 'valid', items: [
      { slot: 'Boots', replaces: expect.stringContaining('Vengeance Trail') },
      { slot: 'Helmet', replaces: expect.stringContaining('Kraken Ward'), item: { quality: 7 } },
    ] });
    expect(await overview()).toEqual(baseline);
    try {
      for (const { slot, itemText } of completeSet.items) await engine.request('equip', { slot, itemText });
      expect(response.result.results[1]).toMatchObject({ after: (await overview()).stats });
    } finally {
      await engine.request('load', { xml });
    }
  }, 30_000);

  it('runs the shared-budget workflow on Deadeye and returns submitted costs with the joint result', async () => {
    const result = await optimizeEquipment(async (sets) => (await engine.evaluateSets<SetCalculations>(sets)).result, new Map([
      ['Boots', [{ id: '1', itemText, amount: 4, currency: 'divine', priceSource: 'observed_listing' }]],
      ['Helmet', [{ id: '2', itemText: helmet, amount: 6, currency: 'divine', priceSource: 'estimate' }]],
    ]), request, 'ehp');
    expect(result.evaluated).toBe(3);
    const pair = result.ranked.find(({ items }) => items.length === 2);
    expect(pair?.totalPrice).toEqual({ amount: 10, currency: 'divine', includesEstimate: true });
    expect(pair?.after.weakestMaximumHit).toBeGreaterThan(0);
    expect(await overview()).toEqual(baseline);
  }, 30_000);

  it('discards a timed-out isolated worker without modifying the active build', async () => {
    const started = engine.evaluateSets([{ ...completeSet, testWait: true }], 1000);
    const after = overview();
    await expect(started).rejects.toThrow('in time');
    expect(await after).toEqual(baseline);
  }, 30_000);

  it('cancels the isolated worker and continues serving the active build', async () => {
    const controller = new AbortController();
    const started = engine.evaluateSets([{ ...completeSet, testWait: true }], 15_000, controller.signal);
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      await expect(started).rejects.toThrow(/cancel|abort|stopped/i);
      expect(await overview()).toEqual(baseline);
    } finally {
      clearTimeout(timer);
    }
  }, 30_000);
});
