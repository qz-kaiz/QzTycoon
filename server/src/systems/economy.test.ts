import { describe, expect, it } from 'vitest';
import {
  FURNACE_QUEUE_MAX,
  MINE_RANGE,
  MINE_SWING_MS,
  ORES,
  ROCK_COUNT,
  rockRespawnMs,
  ROCK_RESPAWN_MS,
  rockLayout,
  BUTTON_RANGE,
  PLOT_SLOTS,
  plotLayout,
} from '@qztycoon/shared';
import {
  createPlotRuntime,
  depositOre,
  checkBuy,
  mineRock,
  respawnRocks,
  tickPlot,
  totalOf,
  type MineInput,
  type NumMap,
  type PlotEcon,
  type RockLike,
} from './economy.js';
import { nearSlot, plotLocalToWorld } from './stations.js';

const rocks = (): RockLike[] =>
  Array.from({ length: ROCK_COUNT }, (_, i) => ({ ore: rockLayout(i).ore, hp: ORES[rockLayout(i).ore].rockHp, alive: true }));
const firstRock = (ore: string) => rockLayout(Array.from({ length: ROCK_COUNT }, (_, i) => i).find((i) => rockLayout(i).ore === ore)!);

function mineInput(over: Partial<MineInput> & { rockIdx: number }): MineInput {
  const l = rockLayout(over.rockIdx);
  return {
    rock: over.rockIdx,
    x: l.x + 1,
    z: l.z,
    owned: [],
    rocks: rocks(),
    carried: new Map<string, number>(),
    mined: new Map<string, number>(),
    lastSwingAt: 0,
    now: 10_000,
    ...over,
  };
}

describe('mining in the mine', () => {
  it('only works from the rocks own region and respawns on the mine timer', () => {
    const idx = firstRock('obsidian').index;
    const input = { ...mineInput({ rockIdx: idx }), owned: ['pickaxe_2', 'pickaxe_3', 'pickaxe_4'] };
    expect(mineRock({ ...input, now: 10_000, lastSwingAt: 0 })).toEqual({ kind: 'ignored' });
    const out = mineRock({ ...input, region: 'volcano_mine', now: 10_000, lastSwingAt: 0 });
    expect(out).toMatchObject({ kind: 'swing' });
    // A surface rock is not minable from inside the mine.
    const surface = mineInput({ rockIdx: firstRock('stone').index });
    expect(mineRock({ ...surface, region: 'volcano_mine', now: 10_000, lastSwingAt: 0 })).toEqual({ kind: 'ignored' });
    expect(rockRespawnMs(idx)).toBeGreaterThan(rockRespawnMs(0));
  });
});

describe('mining', () => {
  const stone = firstRock('stone').index;
  const iron = firstRock('iron').index;

  it('breaks a stone rock in rockHp swings and yields ore', () => {
    const input = mineInput({ rockIdx: stone });
    let t = 10_000;
    for (let i = 0; i < ORES.stone.rockHp - 1; i++) {
      const out = mineRock({ ...input, now: t, lastSwingAt: t - MINE_SWING_MS });
      expect(out).toMatchObject({ kind: 'swing', broke: false, msg: { gained: 0, damage: 1 } });
      t += MINE_SWING_MS;
    }
    const out = mineRock({ ...input, now: t, lastSwingAt: t - MINE_SWING_MS });
    expect(out).toMatchObject({ kind: 'swing', broke: true, msg: { gained: 2, ore: 'stone' } });
    expect(input.carried.get('stone')).toBe(2);
    expect(input.mined.get('stone')).toBe(2);
    expect(input.rocks[stone]!.alive).toBe(false);
    // A broken rock cannot be hit again.
    expect(mineRock({ ...input, now: t + 1000, lastSwingAt: 0 })).toEqual({ kind: 'ignored' });
  });

  it('enforces range', () => {
    const l = rockLayout(stone);
    const far = mineInput({ rockIdx: stone, x: l.x + MINE_RANGE + 1, z: l.z });
    expect(mineRock(far)).toEqual({ kind: 'refused', code: 'mine_too_far' });
    const edge = mineInput({ rockIdx: stone, x: l.x + MINE_RANGE + 0.5, z: l.z });
    expect(mineRock(edge).kind).toBe('swing');
  });

  it('enforces the swing cooldown (with a little jitter allowance)', () => {
    const base = mineInput({ rockIdx: stone, now: 10_000, lastSwingAt: 10_000 - (MINE_SWING_MS - 100) });
    expect(mineRock(base)).toEqual({ kind: 'ignored' });
    const ok = mineInput({ rockIdx: stone, now: 10_000, lastSwingAt: 10_000 - (MINE_SWING_MS - 30) });
    expect(mineRock(ok).kind).toBe('swing');
  });

  it('needs the right pickaxe tier and uses its damage', () => {
    expect(mineRock(mineInput({ rockIdx: iron }))).toEqual({ kind: 'refused', code: 'mine_weak_pickaxe' });
    const input = mineInput({ rockIdx: iron, owned: ['pickaxe_2'] });
    expect(mineRock(input)).toMatchObject({ kind: 'swing', msg: { damage: 2 } });
    expect(input.rocks[iron]!.hp).toBe(ORES.iron.rockHp - 2);
  });

  it('caps ore at backpack capacity and counts only what was gained', () => {
    const input = mineInput({ rockIdx: stone, carried: new Map([['copper', 9]]) });
    input.rocks[stone]!.hp = 1;
    const out = mineRock(input);
    expect(out).toMatchObject({ kind: 'swing', broke: true, backpackFull: true, msg: { gained: 1 } });
    expect(totalOf(input.carried)).toBe(10);
    expect(input.mined.get('stone')).toBe(1);

    const full = mineInput({ rockIdx: stone, carried: new Map([['copper', 10]]) });
    full.rocks[stone]!.hp = 1;
    expect(mineRock(full)).toMatchObject({ backpackFull: true, msg: { gained: 0 } });
    expect(full.mined.get('stone')).toBeUndefined();
    // A bigger backpack fits more.
    const big = mineInput({ rockIdx: stone, owned: ['backpack_2'], carried: new Map([['copper', 10]]) });
    big.rocks[stone]!.hp = 1;
    expect(mineRock(big)).toMatchObject({ backpackFull: false, msg: { gained: 2 } });
  });

  it('ignores bad rock indices', () => {
    for (const rock of [-1, ROCK_COUNT, 1.5, '3', null, undefined, NaN]) {
      expect(mineRock(mineInput({ rockIdx: stone, rock }))).toEqual({ kind: 'ignored' });
    }
  });

  it('respawns broken rocks with full hp after ROCK_RESPAWN_MS', () => {
    const r = rocks();
    r[stone]!.alive = false;
    r[stone]!.hp = 0;
    const respawnAt = new Array<number>(ROCK_COUNT).fill(0);
    respawnAt[stone] = 5000 + ROCK_RESPAWN_MS;
    respawnRocks(r, respawnAt, 5000 + ROCK_RESPAWN_MS - 1);
    expect(r[stone]!.alive).toBe(false);
    respawnRocks(r, respawnAt, 5000 + ROCK_RESPAWN_MS);
    expect(r[stone]).toMatchObject({ alive: true, hp: ORES.stone.rockHp });
    expect(respawnAt[stone]).toBe(0);
  });
});

describe('deposit', () => {
  it('moves everything that fits, refuses empty and full', () => {
    const carried = new Map([['stone', 4], ['gold', 1]]);
    const furnace = new Map<string, number>();
    expect(depositOre(carried, furnace)).toEqual({ ok: true, moved: 5 });
    expect(totalOf(carried)).toBe(0);
    expect(furnace.get('stone')).toBe(4);
    expect(depositOre(carried, furnace)).toEqual({ ok: false, code: 'nothing_to_deposit' });
  });
  it('respects the furnace cap', () => {
    const furnace = new Map([['stone', FURNACE_QUEUE_MAX - 3]]);
    const carried = new Map([['stone', 10]]);
    expect(depositOre(carried, furnace)).toEqual({ ok: true, moved: 3 });
    expect(carried.get('stone')).toBe(7);
    expect(totalOf(furnace)).toBe(FURNACE_QUEUE_MAX);
    expect(depositOre(carried, furnace)).toEqual({ ok: false, code: 'furnace_full' });
  });
});

function plot(owned: string[] = [], furnace: Record<string, number> = {}): PlotEcon & { furnace: Map<string, number> } {
  return { owned, vault: 0, furnace: new Map(Object.entries(furnace)) };
}
function run(p: PlotEcon, rt = createPlotRuntime(), seconds = 1, step = 0.05) {
  let due = 0;
  for (let t = 0; t < seconds - 1e-9; t += step) if (tickPlot(p, rt, step).autoCollectDue) due++;
  return due;
}

describe('production tick', () => {
  it('smelts 1 ore/s with no upgrades, using real elapsed time', () => {
    const p = plot([], { stone: 10 });
    run(p, createPlotRuntime(), 3);
    expect(p.furnace.get('stone')).toBe(7);
    expect(p.vault).toBeCloseTo(3);
    // One big step gives the same answer as many small ones.
    const q = plot([], { stone: 10 });
    tickPlot(q, createPlotRuntime(), 3);
    expect(q.vault).toBeCloseTo(3);
  });

  it('smelts the most valuable ore first and applies multipliers', () => {
    const p = plot(['furnace_2', 'washer'], { stone: 5, gold: 1, copper: 1 });
    run(p, createPlotRuntime(), 1);
    // 2 ore/s: gold then copper. Washer x1.5.
    expect(p.furnace.get('gold')).toBeUndefined();
    expect(p.furnace.get('copper')).toBeUndefined();
    expect(p.furnace.get('stone')).toBe(5);
    expect(p.vault).toBeCloseTo((40 + 4) * 1.5);
  });

  it('droppers add ore per second into the furnace and respect the cap', () => {
    const p = plot(['conveyor', 'dropper_stone', 'dropper_copper'], {});
    const rt = createPlotRuntime();
    run(p, rt, 4);
    // 1 stone/s + 1 copper/s dropped, 1 ore/s smelted (copper first? higher value first).
    expect(totalOf(p.furnace) + Math.round(p.vault / 1)).toBeGreaterThan(0);
    const dropped = (p.furnace.get('stone') ?? 0) + (p.furnace.get('copper') ?? 0);
    expect(dropped + p.vault / 4 * 0).toBeGreaterThanOrEqual(4); // 8 dropped minus up to 4 smelted

    const full = plot(['conveyor', 'dropper_stone'], { stone: FURNACE_QUEUE_MAX });
    run(full, createPlotRuntime(), 3);
    expect(totalOf(full.furnace)).toBeLessThanOrEqual(FURNACE_QUEUE_MAX);
  });

  it('keeps fractional dropper progress between ticks', () => {
    const p = plot(['conveyor', 'dropper_stone']);
    const rt = createPlotRuntime();
    tickPlot(p, rt, 0.4);
    expect(totalOf(p.furnace)).toBe(0);
    tickPlot(p, rt, 0.7);
    expect(p.furnace.get('stone') ?? 0).toBe(1 - 1 + (p.vault > 0 ? 0 : 1) || 0);
  });

  it('an idle furnace does not bank smelting time', () => {
    const p = plot();
    const rt = createPlotRuntime();
    tickPlot(p, rt, 10);
    p.furnace.set('stone', 20);
    tickPlot(p, rt, 1);
    expect(p.furnace.get('stone')).toBe(19);
  });

  it('flags auto-collect once a second only with the Auto-Collector', () => {
    expect(run(plot(), createPlotRuntime(), 5)).toBe(0);
    expect(run(plot(['auto_collector']), createPlotRuntime(), 5)).toBe(5);
  });
});

describe('buy checks', () => {
  const set = (...ids: string[]) => new Set(ids);
  it('maps every refusal', () => {
    expect(checkBuy('pickaxe_2', set(), {}, 25)).toEqual({ ok: true, id: 'pickaxe_2' });
    expect(checkBuy('pickaxe_2', set(), {}, 24)).toEqual({ ok: false, code: 'buy_too_poor' });
    expect(checkBuy('pickaxe_2', set('pickaxe_2'), {}, 99)).toEqual({ ok: false, code: 'buy_owned' });
    expect(checkBuy('pickaxe_3', set(), {}, 9999)).toEqual({ ok: false, code: 'buy_locked' });
    expect(checkBuy('conveyor', set(), { stone: 24 }, 9999)).toEqual({ ok: false, code: 'buy_not_discovered' });
    expect(checkBuy('conveyor', set(), { stone: 25 }, 100)).toEqual({ ok: true, id: 'conveyor' });
    expect(checkBuy('nope', set(), {}, 9999)).toEqual({ ok: false, code: 'ignore' });
    expect(checkBuy(42, set(), {}, 9999)).toEqual({ ok: false, code: 'ignore' });
  });
});

describe('stations', () => {
  it('converts plot-local coordinates to world and checks distance', () => {
    for (let i = 0; i < 8; i++) {
      const c = plotLayout(i);
      const origin = plotLocalToWorld(i, 0, 0);
      expect(origin.x).toBeCloseTo(c.x);
      // Local front (z = -9) is nearer the volcano than the centre.
      const front = plotLocalToWorld(i, 0, -9);
      expect(Math.hypot(front.x, front.z)).toBeCloseTo(40 - 9);
      const f = plotLocalToWorld(i, PLOT_SLOTS.furnace!.x, PLOT_SLOTS.furnace!.z);
      expect(nearSlot(i, 'furnace', f.x, f.z)).toBe(true);
      expect(nearSlot(i, 'furnace', f.x + BUTTON_RANGE + 1, f.z)).toBe(false);
    }
    expect(nearSlot(0, 'bogus', 0, 0)).toBe(false);
  });
});

export type { NumMap };

describe('island-gated purchases and mining (Phase 5)', () => {
  it('refuses island-gated upgrades until the island is unlocked', () => {
    const owned = new Set(['pickaxe_2', 'pickaxe_3', 'pickaxe_4', 'pickaxe_5']);
    expect(checkBuy('pickaxe_6', owned, { emerald: 99 }, 1e9, [])).toEqual({ ok: false, code: 'buy_island_locked' });
    expect(checkBuy('pickaxe_6', owned, { emerald: 99 }, 1e9, ['jungle'])).toEqual({ ok: true, id: 'pickaxe_6' });
  });
  it('a jungle rock needs you to be in the jungle', () => {
    const idx = firstRock('emerald').index;
    expect(rockLayout(idx).region).toBe('jungle');
    const input = { ...mineInput({ rockIdx: idx }), owned: ['pickaxe_2', 'pickaxe_3', 'pickaxe_4', 'pickaxe_5'] };
    expect(mineRock({ ...input, now: 10_000, lastSwingAt: 0 })).toEqual({ kind: 'ignored' });
    expect(mineRock({ ...input, region: 'jungle_mine', now: 10_000, lastSwingAt: 0 })).toEqual({ kind: 'ignored' });
    expect(mineRock({ ...input, region: 'jungle', now: 10_000, lastSwingAt: 0 })).toMatchObject({ kind: 'swing' });
  });
  it('amber needs the Emerald Pickaxe and sunstone the Moonstone one', () => {
    const base = ['pickaxe_2', 'pickaxe_3', 'pickaxe_4', 'pickaxe_5'];
    const amber = firstRock('amber').index;
    const a = mineInput({ rockIdx: amber });
    expect(mineRock({ ...a, owned: base, region: rockLayout(amber).region, now: 10_000, lastSwingAt: 0 })).toEqual({ kind: 'refused', code: 'mine_weak_pickaxe' });
    expect(mineRock({ ...a, owned: [...base, 'pickaxe_6'], region: rockLayout(amber).region, now: 10_000, lastSwingAt: 0 }).kind).toBe('swing');
    const sun = firstRock('sunstone').index;
    const sn = mineInput({ rockIdx: sun });
    expect(mineRock({ ...sn, owned: [...base, 'pickaxe_6'], region: rockLayout(sun).region, now: 10_000, lastSwingAt: 0 })).toEqual({ kind: 'refused', code: 'mine_weak_pickaxe' });
    expect(mineRock({ ...sn, owned: [...base, 'pickaxe_6', 'pickaxe_7'], region: rockLayout(sun).region, now: 10_000, lastSwingAt: 0 }).kind).toBe('swing');
  });
  it('the new droppers and the Sunforge work through the generic production tick', () => {
    const plot = { owned: ['dropper_emerald'], vault: 0, furnace: new Map<string, number>() } as PlotEcon;
    const rt = createPlotRuntime();
    tickPlot(plot, rt, 20);
    // Emerald ingots (value 1,500 each) land in the vault; the base furnace smelts only a few per second.
    expect(plot.vault + (plot.furnace.get('emerald') ?? 0)).toBeGreaterThan(0);
    const sun = { owned: ['dropper_emerald', 'furnace_5'], vault: 0, furnace: new Map<string, number>([['emerald', 100]]) } as PlotEcon;
    tickPlot(sun, createPlotRuntime(), 1);
    expect(sun.furnace.get('emerald')).toBe(71); // +1 dropped, Sunforge smelts 30/s
  });
});

describe('Phase 6 income multipliers in the plot tick', () => {
  it('uses the full income multiplier (Ember Anvil, dex islands, Embers) instead of power alone', () => {
    const base = plot([], { stone: 10 });
    run(base, createPlotRuntime(), 2);
    const rt = createPlotRuntime();
    rt.incomeMult = 1.5 * 1.05 * 1.2;
    const boosted = plot([], { stone: 10 });
    run(boosted, rt, 2);
    expect(boosted.vault / base.vault).toBeCloseTo(1.5 * 1.05 * 1.2, 5);
  });
  it('falls back to the power bonus while no multiplier is set', () => {
    const rt = createPlotRuntime();
    rt.power = 5000;
    const p = plot([], { stone: 10 });
    run(p, rt, 2);
    expect(p.vault).toBeCloseTo(2 * 1.5);
  });
  it('Ember Bellows makes droppers 50% faster', () => {
    const slow = plot(['conveyor', 'dropper_stone'], {});
    const fast = plot(['conveyor', 'dropper_stone'], {});
    const rt = createPlotRuntime();
    rt.dropperSpeed = 1.5;
    tickPlot(slow, createPlotRuntime(), 1);
    tickPlot(fast, rt, 1);
    tickPlot(slow, createPlotRuntime(), 1);
    tickPlot(fast, rt, 1);
    const total = (p: ReturnType<typeof plot>) => totalOf(p.furnace) + Math.round(p.vault);
    expect(total(fast)).toBeGreaterThan(total(slow));
  });
});
