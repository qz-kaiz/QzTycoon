/**
 * Money-loop rules: mining, deposit, collect, buy and the per-plot production tick. Everything here
 * is free of Colyseus and takes the clock as an argument, so it is easy to test with fake time.
 */
import {
  BASE_BACKPACK_CAPACITY,
  FURNACE_QUEUE_MAX,
  MINE_RANGE,
  MINE_SWING_MS,
  ORES,
  ORE_IDS,
  backpackCapacity,
  buyRefusal,
  dropperRates,
  hasAutoCollect,
  ingotValue,
  isOreId,
  isRockIndex,
  isUpgradeId,
  pickaxeDamage,
  pickaxeTier,
  type RegionId,
  powerIncomeMultiplier,
  rockLayout,
  smeltRate,
  type MinedMessage,
  type NoticeCode,
  type OreId,
} from '@qztycoon/shared';

/** The slice of Map / MapSchema these rules use. */
export interface NumMap {
  get(key: string): number | undefined;
  set(key: string, value: number): unknown;
  delete(key: string): unknown;
  forEach(cb: (value: number, key: string) => void): void;
}

export function totalOf(m: NumMap): number {
  let t = 0;
  m.forEach((v) => (t += v));
  return t;
}

/** Add `delta` to a counter; counters that reach 0 are removed so state stays small. */
export function addTo(m: NumMap, key: string, delta: number): void {
  const v = (m.get(key) ?? 0) + delta;
  if (v > 0) m.set(key, v);
  else m.delete(key);
}

export function toRecord(m: NumMap): Partial<Record<OreId, number>> {
  const out: Partial<Record<OreId, number>> = {};
  m.forEach((v, k) => {
    if (isOreId(k) && v > 0) out[k] = v;
  });
  return out;
}

export function fillMap(m: NumMap & { clear(): void }, rec: Partial<Record<OreId, number>>): void {
  m.clear();
  for (const ore of ORE_IDS) {
    const n = rec[ore];
    if (n && n > 0) m.set(ore, n);
  }
}

export function capacityOf(owned: Iterable<string>): number {
  return Math.max(BASE_BACKPACK_CAPACITY, backpackCapacity(owned));
}

// ---------------------------------------------------------------------------------------------
// Mining
// ---------------------------------------------------------------------------------------------

/** Extra reach allowed for network lag. */
export const MINE_RANGE_SLACK = 0.75;
/** A swing may come this much sooner than MINE_SWING_MS (timer jitter). */
export const MINE_SWING_JITTER_MS = 50;

export interface RockLike {
  ore: string;
  hp: number;
  alive: boolean;
}

export interface MineInput {
  rock: unknown;
  x: number;
  z: number;
  owned: Iterable<string>;
  rocks: ArrayLike<RockLike>;
  carried: NumMap;
  mined: NumMap;
  /** Time of this player's previous accepted swing. */
  lastSwingAt: number;
  now: number;
  /** Region the player is in (default: the island). Rocks only work in their own region. */
  region?: RegionId;
}

export type MineOutcome =
  /** Invalid, too fast, or the rock is already broken: nothing happens and the swing is not counted. */
  | { kind: 'ignored' }
  | { kind: 'refused'; code: NoticeCode }
  | { kind: 'swing'; msg: MinedMessage; broke: boolean; backpackFull: boolean };

/** Applies one pickaxe swing. Mutates the rock, `carried` and `mined` on success. */
export function mineRock(i: MineInput): MineOutcome {
  if (!isRockIndex(i.rock)) return { kind: 'ignored' };
  if (i.now - i.lastSwingAt < MINE_SWING_MS - MINE_SWING_JITTER_MS) return { kind: 'ignored' };
  const rock = i.rocks[i.rock];
  if (!rock || !rock.alive || !isOreId(rock.ore)) return { kind: 'ignored' };
  const layout = rockLayout(i.rock);
  if (layout.region !== (i.region ?? 'volcano')) return { kind: 'ignored' };
  if (Math.hypot(i.x - layout.x, i.z - layout.z) > MINE_RANGE + MINE_RANGE_SLACK) {
    return { kind: 'refused', code: 'mine_too_far' };
  }
  const def = ORES[rock.ore];
  if (pickaxeTier(i.owned) < def.pickaxeTier) return { kind: 'refused', code: 'mine_weak_pickaxe' };

  const damage = pickaxeDamage(i.owned);
  rock.hp = Math.max(0, rock.hp - damage);
  const broke = rock.hp <= 0;
  let gained = 0;
  if (broke) {
    rock.alive = false;
    gained = Math.max(0, Math.min(def.yield, capacityOf(i.owned) - totalOf(i.carried)));
    if (gained > 0) {
      addTo(i.carried, def.id, gained);
      addTo(i.mined, def.id, gained);
    }
  }
  return {
    kind: 'swing',
    msg: { rock: i.rock, damage, broke, ore: def.id, gained },
    broke,
    backpackFull: broke && gained < def.yield,
  };
}

/** Restores rocks whose respawn time has come. `respawnAt[i]` is 0 for rocks that are standing. */
export function respawnRocks(rocks: ArrayLike<RockLike>, respawnAt: number[], now: number): void {
  for (let i = 0; i < respawnAt.length; i++) {
    const at = respawnAt[i]!;
    if (at <= 0 || at > now) continue;
    const rock = rocks[i];
    respawnAt[i] = 0;
    if (!rock || !isOreId(rock.ore)) continue;
    rock.hp = ORES[rock.ore].rockHp;
    rock.alive = true;
  }
}

// ---------------------------------------------------------------------------------------------
// Deposit
// ---------------------------------------------------------------------------------------------

export type DepositResult = { ok: true; moved: number } | { ok: false; code: NoticeCode };

/** Moves carried ore into the furnace queue, as much as fits. */
export function depositOre(carried: NumMap, furnace: NumMap): DepositResult {
  if (totalOf(carried) <= 0) return { ok: false, code: 'nothing_to_deposit' };
  let room = FURNACE_QUEUE_MAX - totalOf(furnace);
  if (room <= 0) return { ok: false, code: 'furnace_full' };
  let moved = 0;
  for (const ore of ORE_IDS) {
    const have = carried.get(ore) ?? 0;
    if (have <= 0 || room <= 0) continue;
    const n = Math.min(have, room);
    addTo(carried, ore, -n);
    addTo(furnace, ore, n);
    room -= n;
    moved += n;
  }
  return { ok: true, moved };
}

// ---------------------------------------------------------------------------------------------
// Buy
// ---------------------------------------------------------------------------------------------

const REFUSAL_NOTICE = {
  owned: 'buy_owned',
  locked: 'buy_locked',
  island_locked: 'buy_island_locked',
  not_discovered: 'buy_not_discovered',
  too_poor: 'buy_too_poor',
} as const;

/** Notice code for why `id` cannot be bought, or null if it can. 'unknown' ids yield 'ignore'. */
export function checkBuy(
  id: unknown,
  owned: ReadonlySet<string>,
  mined: Partial<Record<OreId, number>>,
  cash: number,
  islands: readonly string[] = [],
): { ok: true; id: string } | { ok: false; code: NoticeCode | 'ignore' } {
  if (typeof id !== 'string' || !isUpgradeId(id)) return { ok: false, code: 'ignore' };
  const why = buyRefusal(id, owned, mined, cash, islands);
  if (why === null) return { ok: true, id };
  if (why === 'unknown') return { ok: false, code: 'ignore' };
  return { ok: false, code: REFUSAL_NOTICE[why] };
}

// ---------------------------------------------------------------------------------------------
// Production tick
// ---------------------------------------------------------------------------------------------

export interface PlotEcon {
  owned: Iterable<string>;
  vault: number;
  furnace: NumMap;
}

/** Private fractional progress for one plot (not synced). */
export interface PlotRuntime {
  dropAcc: Partial<Record<OreId, number>>;
  smeltAcc: number;
  autoAcc: number;
  /** Cash auto-collected since the last COLLECTED message. */
  autoPending: number;
  autoNotifiedAt: number;
  /** Owner's dino power, last known (kept while the owner is offline and the plot is held). */
  power: number;
  /**
   * Owner's full income multiplier (power, Dino-dex, Embers, Ember Anvil), last known. When null the
   * multiplier comes from `power` alone (before the room has set it).
   */
  incomeMult: number | null;
  /** Dropper speed multiplier (Ember Bellows), last known. */
  dropperSpeed: number;
}

export function createPlotRuntime(): PlotRuntime {
  return { dropAcc: {}, smeltAcc: 0, autoAcc: 0, autoPending: 0, autoNotifiedAt: 0, power: 0, incomeMult: null, dropperSpeed: 1 };
}

/** Ores from most to least valuable per ore (stable for equal values). */
const SMELT_ORDER: readonly OreId[] = [...ORE_IDS].sort((a, b) => ORES[b].ingotValue - ORES[a].ingotValue);

/** Auto-collector empties the vault this often. */
export const AUTO_COLLECT_MS = 1000;

/**
 * Advances a plot by `dtSec` seconds: droppers feed the furnace, the furnace smelts into the vault.
 * Returns true when the auto-collector is due, so the caller can move vault into the owner's cash.
 */
export function tickPlot(plot: PlotEcon, rt: PlotRuntime, dtSec: number): { autoCollectDue: boolean } {
  if (!(dtSec > 0)) return { autoCollectDue: false };
  const owned = [...plot.owned];
  const incomeMultiplier = rt.incomeMult ?? powerIncomeMultiplier(rt.power);

  // Droppers
  const rates = dropperRates(owned);
  for (const ore of ORE_IDS) {
    const rate = rates[ore];
    if (!rate) continue;
    const acc = (rt.dropAcc[ore] ?? 0) + rate * rt.dropperSpeed * dtSec;
    const whole = Math.floor(acc + 1e-9);
    rt.dropAcc[ore] = acc - whole;
    if (whole <= 0) continue;
    const room = FURNACE_QUEUE_MAX - totalOf(plot.furnace);
    if (room > 0) addTo(plot.furnace, ore, Math.min(whole, room));
  }

  // Furnace
  let acc = rt.smeltAcc + smeltRate(owned) * dtSec;
  let budget = Math.floor(acc + 1e-9);
  let smelted = 0;
  if (budget > 0) {
    for (const ore of SMELT_ORDER) {
      if (budget <= 0) break;
      const have = plot.furnace.get(ore) ?? 0;
      if (have <= 0) continue;
      const n = Math.min(have, budget);
      addTo(plot.furnace, ore, -n);
      plot.vault += n * ingotValue(ore, owned, incomeMultiplier);
      budget -= n;
      smelted += n;
    }
  }
  acc -= smelted;
  // An idle furnace does not bank unused smelting time.
  if (totalOf(plot.furnace) <= 0) acc -= Math.floor(acc + 1e-9);
  rt.smeltAcc = acc;

  // Auto-collector
  let autoCollectDue = false;
  if (hasAutoCollect(owned)) {
    rt.autoAcc += dtSec * 1000;
    if (rt.autoAcc >= AUTO_COLLECT_MS) {
      rt.autoAcc = 0;
      autoCollectDue = true;
    }
  } else {
    rt.autoAcc = 0;
  }
  return { autoCollectDue };
}
