import { describe, expect, it } from 'vitest';
import {
  CRATER_EXIT,
  CRATER_ROCK_COUNT,
  CRATER_ROCK_RESPAWN_MS,
  DEX_ISLAND_INCOME_BONUS,
  DINO_BY_ID,
  EMBER_ITEMS,
  ERUPTION_INTERVAL_MS,
  ERUPTION_OPEN_MS,
  ERUPTION_WARNING_MS,
  FOSSIL_CHANCE,
  HATS,
  HAT_IDS,
  HEAD_START_CASH,
  ISLAND_HATS,
  ISLAND_IDS,
  LAVA_RAIN_COUNT,
  LAVA_RAIN_PUSH,
  LAVA_RAIN_RADIUS,
  MINE_ROCK_RESPAWN_MS,
  OFFLINE_MAX_MS,
  PLOT_SLOTS,
  PORTAL_BY_ID,
  REGIONS,
  ROCK_COUNT,
  ROCK_RESPAWN_MS,
  UPGRADE_BY_ID,
  buyRefusal,
  collideRegion,
  completedIslands,
  dexIncomeMultiplier,
  dropperSpeedMultiplier,
  emberIncomeMultiplier,
  emberRefusal,
  embersForReforge,
  eruptionAt,
  eruptionOffsetFor,
  fossilChance,
  fossilLuck,
  hatRefusal,
  incomeMultiplier,
  isCraterRock,
  isWalkable,
  islandDexProgress,
  lavaDropsBetween,
  lavaPush,
  lavaRainDrop,
  leaderboardScore,
  machineIncomePerSecond,
  mineLayer,
  netWorth,
  offlineEarnings,
  reforgeRefusal,
  reforgeResult,
  rockLayout,
  rockRespawnMs,
  rankRows,
  rollFossil,
  rollWeek,
  speciesOfIsland,
  splitCash,
  visibleUpgrades,
  weekKey,
  VOLCANO_RADIUS,
  WORLD_RADIUS,
} from './index';

describe('eruptions', () => {
  it('runs calm, a 60 s warning, then a 3 min open crater every 20 minutes', () => {
    const base = 1_000 * ERUPTION_INTERVAL_MS; // start of cycle 1000
    expect(eruptionAt(base)).toEqual({ phase: 'calm', cycle: 1000, elapsedMs: 0, endsInMs: ERUPTION_INTERVAL_MS - ERUPTION_OPEN_MS - ERUPTION_WARNING_MS });
    const warnAt = base + ERUPTION_INTERVAL_MS - ERUPTION_OPEN_MS - ERUPTION_WARNING_MS;
    expect(eruptionAt(warnAt - 1).phase).toBe('calm');
    expect(eruptionAt(warnAt)).toMatchObject({ phase: 'warning', elapsedMs: 0, endsInMs: ERUPTION_WARNING_MS });
    expect(eruptionAt(warnAt + ERUPTION_WARNING_MS)).toMatchObject({ phase: 'open', elapsedMs: 0, endsInMs: ERUPTION_OPEN_MS });
    expect(eruptionAt(base + ERUPTION_INTERVAL_MS - 1)).toMatchObject({ phase: 'open', cycle: 1000, endsInMs: 1 });
    expect(eruptionAt(base + ERUPTION_INTERVAL_MS)).toMatchObject({ phase: 'calm', cycle: 1001 });
  });
  it('can jump to any phase with an offset (tests, playtest server)', () => {
    const now = Date.UTC(2026, 11, 7, 9, 3, 21);
    for (const phase of ['calm', 'warning', 'open'] as const) {
      expect(eruptionAt(now + eruptionOffsetFor(phase, now))).toMatchObject({ phase, elapsedMs: 0 });
    }
  });
  it('rains the same lava on every client, on walkable ground, over the whole open phase', () => {
    expect(lavaRainDrop(7, 3)).toEqual(lavaRainDrop(7, 3));
    expect(lavaRainDrop(7, 3)).not.toEqual(lavaRainDrop(8, 3));
    let n = 0;
    for (let t = 0; t < ERUPTION_OPEN_MS; t += 1000) {
      for (const d of lavaDropsBetween(42, t, t + 1000)) {
        n++;
        expect(Math.hypot(d.x, d.z)).toBeGreaterThan(VOLCANO_RADIUS + 1);
        expect(Math.hypot(d.x, d.z)).toBeLessThan(WORLD_RADIUS);
        expect(d.landAt).toBeGreaterThanOrEqual(t);
        expect(d.landAt).toBeLessThan(t + 1000);
      }
    }
    expect(n).toBe(LAVA_RAIN_COUNT);
    expect(lavaPush(10, 0, 30, 0)).toBeNull();
    const p = lavaPush(20 + LAVA_RAIN_RADIUS - 0.5, 0, 20, 0)!;
    expect(p.x).toBeCloseTo(20 + LAVA_RAIN_RADIUS - 0.5 + LAVA_RAIN_PUSH);
  });
});

describe('Crater Depths and Magma Core', () => {
  it('lays out the crater: walkable spawn, ten Magma Core rocks clear of lava, eruption-only crack', () => {
    const crater = REGIONS.crater;
    expect(crater.kind).toBe('mine');
    expect(crater.pvp).toBe(true);
    expect(crater.island).toBe('volcano');
    expect(isWalkable('crater', crater.spawn.x, crater.spawn.z)).toBe(true);
    expect(mineLayer('crater', crater.spawn.z)).toBe(4);
    const rocks = Array.from({ length: ROCK_COUNT }, (_, i) => rockLayout(i)).filter((r) => r.region === 'crater');
    expect(rocks.length).toBe(CRATER_ROCK_COUNT);
    // Crater rocks come last so every older rock index stays put.
    expect(rocks[0]!.index).toBe(ROCK_COUNT - CRATER_ROCK_COUNT);
    for (const r of rocks) {
      expect(r.ore).toBe('magma_core');
      expect(isCraterRock(r.index)).toBe(true);
      expect(rockRespawnMs(r.index)).toBe(CRATER_ROCK_RESPAWN_MS);
      for (const o of crater.obstacles) expect(Math.hypot(r.x - o.x, r.z - o.z)).toBeGreaterThan(o.r + 1.8);
      expect(Math.hypot(r.x - crater.spawn.x, r.z - crater.spawn.z)).toBeGreaterThan(4);
    }
    expect(rockRespawnMs(0)).toBe(ROCK_RESPAWN_MS);
    expect(rockRespawnMs(24)).toBe(MINE_ROCK_RESPAWN_MS);
    const crack = PORTAL_BY_ID.get('crater_in')!;
    expect(crack.region).toBe('volcano_mine');
    expect(crack.eruptionOnly).toBe(true);
    expect(crack.to).toBe('crater');
    const out = PORTAL_BY_ID.get('crater_out')!;
    expect(out.eruptionOnly).toBeFalsy();
    expect(out.toX).toBe(CRATER_EXIT.x);
    expect(isWalkable('volcano_mine', CRATER_EXIT.x, CRATER_EXIT.z)).toBe(true);
    expect(Math.hypot(CRATER_EXIT.x - crack.x, CRATER_EXIT.z - crack.z)).toBeGreaterThan(4);
    const c = collideRegion('crater', crater.origin.x + 100, crater.origin.z);
    expect(isWalkable('crater', c.x, c.z)).toBe(true);
  });
  it('always finds a Legendary or Mythic piece in Magma Core; Lucky Pick raises the usual chance', () => {
    expect(fossilChance('magma_core')).toBe(1);
    expect(fossilChance('stone')).toBe(FOSSIL_CHANCE);
    expect(fossilChance('stone', fossilLuck(['lucky_pick']))).toBeCloseTo(FOSSIL_CHANCE * 1.25);
    for (let i = 0; i < 50; i++) {
      const id = rollFossil('magma_core', 0, Math.random);
      expect(id).not.toBeNull();
      expect(['legendary', 'mythic']).toContain(DINO_BY_ID.get(id!)!.rarity);
    }
  });
});

describe('Grand Forge, Reforge and Embers', () => {
  const ready = new Set(['furnace_5', 'dropper_amber', 'dropper_sunstone']);
  it('shows the Grand Forge once every ore is automated and the Swamp is open', () => {
    expect(visibleUpgrades(ready, ['jungle']).some((u) => u.id === 'grand_forge')).toBe(false);
    expect(visibleUpgrades(ready, ['jungle', 'swamp']).some((u) => u.id === 'grand_forge')).toBe(true);
    expect(buyRefusal('grand_forge', ready, {}, 1e11, ['jungle'])).toBe('island_locked');
    expect(buyRefusal('grand_forge', ready, {}, 1e11, ['jungle', 'swamp'])).toBeNull();
    expect(buyRefusal('grand_forge', new Set(['furnace_5']), {}, 1e11, ['jungle', 'swamp'])).toBe('locked');
    expect(PLOT_SLOTS.grand_forge).toBeDefined();
  });
  it('pays Embers on the square root of net worth and resets the run', () => {
    expect(reforgeRefusal(['furnace_5'])).toBe('no_grand_forge');
    expect(reforgeRefusal(['grand_forge'])).toBeNull();
    expect(embersForReforge(0)).toBe(0);
    expect(embersForReforge(1e9)).toBe(10);
    expect(embersForReforge(1e10)).toBe(31);
    expect(netWorth(5, 10, ['conveyor', 'grand_forge'])).toBe(15 + UPGRADE_BY_ID.get('conveyor')!.price + UPGRADE_BY_ID.get('grand_forge')!.price);
    expect(reforgeResult(['conveyor', 'borders', 'grand_forge'], { stone: 30 }, [])).toEqual({ owned: ['borders'], cash: 0, mined: {} });
    expect(reforgeResult(['grand_forge'], { stone: 30 }, ['head_start', 'memory_stone'])).toEqual({ owned: [], cash: HEAD_START_CASH, mined: { stone: 30 } });
  });
  it('sells Ember items once each; machines have plot slots', () => {
    expect(emberRefusal('nope', [], 100)).toBe('unknown');
    expect(emberRefusal('ember_anvil', ['ember_anvil'], 100)).toBe('owned');
    expect(emberRefusal('ember_anvil', [], 1)).toBe('too_poor');
    expect(emberRefusal('ember_anvil', [], 25)).toBeNull();
    for (const e of EMBER_ITEMS) if (e.kind === 'machine') expect(PLOT_SLOTS[e.id], e.id).toBeDefined();
    expect(dropperSpeedMultiplier(['ember_bellows'])).toBe(1.5);
  });
});

describe('Dino-dex rewards, hats and income', () => {
  const volcano = speciesOfIsland('volcano');
  it('completes an island when every one of its species has been owned', () => {
    expect(ISLAND_IDS.reduce((n, i) => n + speciesOfIsland(i).length, 0)).toBe(264);
    expect(completedIslands([])).toEqual([]);
    expect(completedIslands(volcano)).toEqual(['volcano']);
    expect(completedIslands(volcano.slice(1))).toEqual([]);
    expect(islandDexProgress('volcano', volcano.slice(1))).toEqual({ found: volcano.length - 1, total: volcano.length });
    expect(dexIncomeMultiplier(volcano)).toBeCloseTo(1 + DEX_ISLAND_INCOME_BONUS);
  });
  it('unlocks island hats with the Dino-dex and Ember hats in the shop', () => {
    expect(HAT_IDS.length).toBe(Object.keys(HATS).length);
    expect(hatRefusal('', [], [])).toBeNull();
    expect(hatRefusal('crown_of_nope', [], [])).toBe('unknown');
    expect(hatRefusal(ISLAND_HATS.volcano, [], [])).toBe('locked');
    expect(hatRefusal(ISLAND_HATS.volcano, volcano, [])).toBeNull();
    expect(hatRefusal('golden_helm', volcano, [])).toBe('locked');
    expect(hatRefusal('golden_helm', [], ['golden_helm'])).toBeNull();
  });
  it('multiplies income by power, the Dino-dex, Embers and the Ember Anvil', () => {
    const base = { power: 0, found: [] as string[], embersEarned: 0, emberItems: [] as string[] };
    expect(incomeMultiplier(base)).toBe(1);
    expect(incomeMultiplier({ ...base, emberItems: ['ember_anvil'] })).toBe(1.5);
    expect(emberIncomeMultiplier(10)).toBeCloseTo(1.2);
    expect(incomeMultiplier({ ...base, embersEarned: 10 })).toBeCloseTo(1.2);
    expect(incomeMultiplier({ ...base, power: 1e9 })).toBeCloseTo(1.5);
    expect(incomeMultiplier({ ...base, found: volcano })).toBeCloseTo(1.05);
  });
});

describe('offline earnings', () => {
  it('pays 25% of machine income for up to 4 hours, nothing for short breaks', () => {
    const stone = ['conveyor', 'dropper_stone'];
    expect(machineIncomePerSecond([], 1)).toBe(0);
    expect(machineIncomePerSecond(stone, 1)).toBe(1);
    expect(offlineEarnings(stone, 1, 30_000)).toEqual({ cash: 0, countedMs: 0 });
    expect(offlineEarnings(stone, 1, 3_600_000)).toEqual({ cash: 900, countedMs: 3_600_000 });
    expect(offlineEarnings(stone, 1, 10 * 3_600_000)).toEqual({ cash: 3600, countedMs: OFFLINE_MAX_MS });
    // Two droppers but the starter furnace smelts 1 ore/s: half of each.
    expect(machineIncomePerSecond(['conveyor', 'dropper_stone', 'dropper_copper'], 1)).toBeCloseTo(2.5);
    expect(machineIncomePerSecond(['conveyor', 'dropper_stone', 'furnace_2'], 2, 1.5)).toBeCloseTo(3);
  });
});

describe('parties and leaderboards', () => {
  it('splits cash and finds ISO weeks in UTC', () => {
    expect(splitCash(100, 3)).toBe(33);
    expect(splitCash(100, 0)).toBe(0);
    expect(weekKey(Date.UTC(2026, 11, 7, 0, 0))).toBe('2026-W50'); // a Monday
    expect(weekKey(Date.UTC(2026, 11, 6, 23, 59))).toBe('2026-W49'); // the Sunday before
    expect(weekKey(Date.UTC(2027, 0, 1))).toBe('2026-W53');
    expect(weekKey(Date.UTC(2027, 0, 4))).toBe('2027-W01');
  });
  it('scores all-time totals and weekly gains', () => {
    const now = Date.UTC(2026, 11, 9);
    const stats = { power: 500, species: 12, bestNetWorth: 1e6, earned: 3e6 };
    const week = rollWeek({ id: '2026-W40', power: 1, species: 1, earned: 1 }, now, { power: 100, species: 10, bestNetWorth: 0, earned: 1e6 });
    expect(week).toEqual({ id: '2026-W50', power: 100, species: 10, earned: 1e6 });
    expect(rollWeek(week, now, stats)).toBe(week);
    expect(leaderboardScore('power', 'all', stats, week, '2026-W50')).toBe(500);
    expect(leaderboardScore('richest', 'all', stats, week, '2026-W50')).toBe(1e6);
    expect(leaderboardScore('species', 'all', stats, week, '2026-W50')).toBe(12);
    expect(leaderboardScore('power', 'week', stats, week, '2026-W50')).toBe(400);
    expect(leaderboardScore('richest', 'week', stats, week, '2026-W50')).toBe(2e6);
    expect(leaderboardScore('species', 'week', stats, week, '2026-W50')).toBe(2);
    expect(leaderboardScore('power', 'week', stats, week, '2026-W51')).toBe(0);
    expect(leaderboardScore('power', 'week', { ...stats, power: 50 }, week, '2026-W50')).toBe(0);
  });
  it('ranks rows with shared ranks for ties and leaves out zeros', () => {
    const rows = [{ name: 'a', value: 5 }, { name: 'b', value: 9 }, { name: 'c', value: 5 }, { name: 'd', value: 0 }, { name: 'e', value: 1 }];
    expect(rankRows(rows).map((r) => [r.name, r.rank])).toEqual([['b', 1], ['a', 2], ['c', 2], ['e', 4]]);
  });
});
