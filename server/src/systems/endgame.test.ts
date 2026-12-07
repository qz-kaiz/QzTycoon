import { describe, expect, it } from 'vitest';
import {
  BUTTON_RANGE, HEAD_START_CASH, OFFLINE_MAX_MS, PLOT_SLOTS, UPGRADES, incomeMultiplier, plotLocalToWorld, speciesOfIsland,
  dropperSpeedMultiplier, embersForReforge, netWorth,
} from '@qztycoon/shared';
import { addFound, checkEmberBuy, checkReforge, checkSetHat, offlinePay, planReforge } from './endgame.js';

const forge = plotLocalToWorld(0, PLOT_SLOTS.grand_forge!.x, PLOT_SLOTS.grand_forge!.z);

describe('addFound', () => {
  it('adds once and reports newly completed islands', () => {
    const list = speciesOfIsland('jungle');
    const found: string[] = list.slice(1).slice();
    expect(addFound(found, 'stegosaurus')).toEqual([]);
    expect(addFound(found, list[0]!)).toEqual(['jungle']);
    expect(addFound(found, list[0]!)).toEqual([]);
    expect(found.filter((s) => s === list[0])).toHaveLength(1);
  });
});

describe('checkReforge', () => {
  const ok = { region: 'volcano', ko: false, plot: 0, owned: ['grand_forge'], x: forge.x, z: forge.z } as const;
  it('matrix', () => {
    expect(checkReforge(ok)).toEqual({ ok: true });
    expect(checkReforge({ ...ok, plot: -1 })).toMatchObject({ code: 'need_plot' });
    expect(checkReforge({ ...ok, x: forge.x + BUTTON_RANGE + 1 })).toMatchObject({ code: 'station_too_far' });
    expect(checkReforge({ ...ok, region: 'volcano_mine' })).toMatchObject({ code: 'station_too_far' });
    expect(checkReforge({ ...ok, region: 'jungle' })).toMatchObject({ code: 'station_too_far' });
    expect(checkReforge({ ...ok, ko: true })).toMatchObject({ code: 'station_too_far' });
    expect(checkReforge({ ...ok, owned: ['borders'] })).toMatchObject({ code: 'reforge_locked' });
  });
});

describe('planReforge', () => {
  it('pays Embers for net worth and keeps borders, Head Start cash and (Memory Stone) discoveries', () => {
    const owned = ['borders', 'grand_forge'];
    const plan = planReforge({ cash: 5, vault: 5, owned, mined: { stone: 3 }, emberItems: [], bestNetWorth: 1e12 });
    const nw = netWorth(5, 5, owned);
    expect(plan.gained).toBe(embersForReforge(nw));
    expect(plan.owned).toEqual(['borders']);
    expect(plan.cash).toBe(0);
    expect(plan.mined).toEqual({});
    expect(plan.bestNetWorth).toBe(1e12);
    const p2 = planReforge({ cash: 5, vault: 0, owned, mined: { stone: 3 }, emberItems: ['head_start', 'memory_stone'], bestNetWorth: 0 });
    expect(p2.cash).toBe(HEAD_START_CASH);
    expect(p2.mined).toEqual({ stone: 3 });
    expect(p2.bestNetWorth).toBe(netWorth(5, 0, owned));
  });
});

describe('ember shop and hats', () => {
  it('refusals', () => {
    expect(checkEmberBuy('nope', [], 99)).toEqual({ ok: false, code: 'ignore' });
    expect(checkEmberBuy(5, [], 99)).toEqual({ ok: false, code: 'ignore' });
    expect(checkEmberBuy('ember_anvil', ['ember_anvil'], 99)).toEqual({ ok: false, code: 'ember_owned' });
    expect(checkEmberBuy('ember_anvil', [], 24)).toEqual({ ok: false, code: 'ember_too_poor' });
    expect(checkEmberBuy('ember_anvil', [], 25)).toMatchObject({ ok: true, price: 25 });
  });
  it('hats', () => {
    expect(checkSetHat('nope', [], [])).toEqual({ ok: false, code: 'ignore' });
    expect(checkSetHat(3, [], [])).toEqual({ ok: false, code: 'ignore' });
    expect(checkSetHat('golden_helm', [], [])).toMatchObject({ ok: false, code: 'hat_locked' });
    expect(checkSetHat('golden_helm', [], ['golden_helm'])).toMatchObject({ ok: true, id: 'golden_helm' });
    expect(checkSetHat('', [], [])).toMatchObject({ ok: true, id: '' });
    expect(checkSetHat('leaf_crown', speciesOfIsland('jungle'), [])).toMatchObject({ ok: true });
    const locked = checkSetHat('leaf_crown', [], []);
    expect(locked).toMatchObject({ ok: false, code: 'hat_locked' });
    expect((locked as { text: string }).text).toContain('Jungle');
  });
});

describe('offlinePay', () => {
  const owned = UPGRADES.filter((u) => u.id === 'conveyor' || u.dropperOre === 'stone').map((u) => u.id);
  const base = { owned, power: 0, found: [] as string[], embersEarned: 0, emberItems: [] as string[], now: 10 * 3_600_000 };
  it('pays after 2 hours, nothing after 30 s, nothing with no timestamp, capped at 4 hours', () => {
    const two = offlinePay({ ...base, savedAt: base.now - 2 * 3_600_000 });
    expect(two.cash).toBeGreaterThan(0);
    expect(two.countedMs).toBe(2 * 3_600_000);
    expect(offlinePay({ ...base, savedAt: base.now - 30_000 })).toMatchObject({ cash: 0, countedMs: 0 });
    expect(offlinePay({ ...base, savedAt: 0 }).cash).toBe(0);
    const long = offlinePay({ ...base, savedAt: base.now - 9 * 3_600_000 });
    expect(long.countedMs).toBe(OFFLINE_MAX_MS);
    expect(long.awayMs).toBe(9 * 3_600_000);
    expect(long.cash).toBe(offlinePay({ ...base, savedAt: base.now - 4 * 3_600_000 }).cash);
    expect(offlinePay({ ...base, savedAt: base.now + 5000 }).cash).toBe(0);
  });
  it('uses the income multiplier and dropper speed', () => {
    const plain = offlinePay({ ...base, savedAt: base.now - 3_600_000 }).cash;
    const anvil = offlinePay({ ...base, emberItems: ['ember_anvil'], savedAt: base.now - 3_600_000 }).cash;
    expect(anvil / plain).toBeCloseTo(1.5, 1);
    expect(incomeMultiplier({ power: 0, found: [], embersEarned: 0, emberItems: ['ember_anvil'] })).toBe(1.5);
    expect(dropperSpeedMultiplier(['ember_bellows'])).toBe(1.5);
  });
});
