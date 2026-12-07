/**
 * Endgame rules on the server (Phase 6): Dino-dex rewards, Reforge, the Ember shop, hats and offline
 * earnings. Free of Colyseus; the room applies the results.
 */
import {
  BUTTON_RANGE,
  HATS,
  ISLAND_BADGES,
  ISLAND_HATS,
  ISLANDS,
  PLOT_SLOTS,
  EMBER_ITEM_BY_ID,
  completedIslands,
  dropperSpeedMultiplier,
  embersForReforge,
  emberRefusal,
  hatRefusal,
  incomeMultiplier,
  isHatId,
  netWorth,
  offlineEarnings,
  plotLocalToWorld,
  reforgeRefusal,
  reforgeResult,
  type IslandId,
  type NoticeCode,
  type OreId,
  type RegionId,
} from '@qztycoon/shared';

// ---------------------------------------------------------------------------------------------
// Dino-dex
// ---------------------------------------------------------------------------------------------

/** The slice of an array these helpers use (ArraySchema satisfies it). */
export interface StringList extends Iterable<string> {
  includes(v: string): boolean;
  push(...v: string[]): unknown;
}

/** Adds `species` to `found` if missing; returns the islands whose Dino-dex this just completed. */
export function addFound(found: StringList, species: string): IslandId[] {
  if (found.includes(species)) return [];
  const before = completedIslands(found);
  found.push(species);
  return completedIslands(found).filter((i) => !before.includes(i));
}

export function islandCompleteText(island: IslandId): string {
  const name = ISLANDS[island].name;
  return `You found every ${name} dino! +5% income forever, the ${HATS[ISLAND_HATS[island]].name} hat and the ${ISLAND_BADGES[island].name}.`;
}

export function islandCompleteChat(player: string, island: IslandId): string {
  return `${player} completed the ${ISLANDS[island].name} Dino-dex!`;
}

// ---------------------------------------------------------------------------------------------
// Reforge
// ---------------------------------------------------------------------------------------------

export interface ReforgeCheckInput {
  region: RegionId;
  ko: boolean;
  /** Plot index, or -1. */
  plot: number;
  owned: readonly string[];
  x: number;
  z: number;
}

export type ReforgeCheck = { ok: true } | { ok: false; code: NoticeCode };

/** Can this player Reforge right now? Plot, surface, in reach of the Grand Forge, then the upgrade. */
export function checkReforge(i: ReforgeCheckInput): ReforgeCheck {
  if (i.plot < 0) return { ok: false, code: 'need_plot' };
  if (i.region !== 'volcano' || i.ko) return { ok: false, code: 'station_too_far' };
  const slot = PLOT_SLOTS.grand_forge;
  const w = slot ? plotLocalToWorld(i.plot, slot.x, slot.z) : null;
  if (!w || Math.hypot(i.x - w.x, i.z - w.z) > BUTTON_RANGE) return { ok: false, code: 'station_too_far' };
  if (reforgeRefusal(i.owned) !== null) return { ok: false, code: 'reforge_locked' };
  return { ok: true };
}

export interface ReforgePlan {
  gained: number;
  netWorth: number;
  bestNetWorth: number;
  owned: string[];
  cash: number;
  mined: Partial<Record<OreId, number>>;
}

export function planReforge(i: {
  cash: number;
  vault: number;
  owned: readonly string[];
  mined: Partial<Record<OreId, number>>;
  emberItems: readonly string[];
  bestNetWorth: number;
}): ReforgePlan {
  const nw = netWorth(i.cash, i.vault, i.owned);
  const result = reforgeResult(i.owned, i.mined, i.emberItems);
  return { gained: embersForReforge(nw), netWorth: nw, bestNetWorth: Math.max(i.bestNetWorth, nw), ...result };
}

// ---------------------------------------------------------------------------------------------
// Ember shop and hats
// ---------------------------------------------------------------------------------------------

export type EmberCheck = { ok: true; id: string; price: number; name: string } | { ok: false; code: NoticeCode | 'ignore' };

export function checkEmberBuy(id: unknown, emberItems: readonly string[], embers: number): EmberCheck {
  if (typeof id !== 'string') return { ok: false, code: 'ignore' };
  const why = emberRefusal(id, emberItems, embers);
  if (why === 'unknown') return { ok: false, code: 'ignore' };
  if (why === 'owned') return { ok: false, code: 'ember_owned' };
  if (why === 'too_poor') return { ok: false, code: 'ember_too_poor' };
  const def = EMBER_ITEM_BY_ID.get(id)!;
  return { ok: true, id, price: def.price, name: def.name };
}

export type HatCheck = { ok: true; id: string; name: string } | { ok: false; code: NoticeCode | 'ignore'; text?: string };

export function checkSetHat(id: unknown, found: Iterable<string>, emberItems: readonly string[]): HatCheck {
  if (typeof id !== 'string') return { ok: false, code: 'ignore' };
  if (id !== '' && !isHatId(id)) return { ok: false, code: 'ignore' };
  const why = hatRefusal(id, found, emberItems);
  if (why === 'locked' && isHatId(id)) return { ok: false, code: 'hat_locked', text: `${HATS[id].name} is locked: ${HATS[id].unlock}.` };
  if (why) return { ok: false, code: 'ignore' };
  return { ok: true, id, name: isHatId(id) ? HATS[id].name : 'Plain cap' };
}

// ---------------------------------------------------------------------------------------------
// Offline earnings
// ---------------------------------------------------------------------------------------------

export interface OfflineInput {
  owned: readonly string[];
  /** Total dino power. */
  power: number;
  found: readonly string[];
  embersEarned: number;
  emberItems: readonly string[];
  savedAt: number;
  now: number;
}

/** What machines made while the player was away; zero when there is no timestamp or it was brief. */
export function offlinePay(i: OfflineInput): { cash: number; countedMs: number; awayMs: number } {
  if (!(i.savedAt > 0)) return { cash: 0, countedMs: 0, awayMs: 0 };
  const awayMs = Math.max(0, i.now - i.savedAt);
  const mult = incomeMultiplier({ power: i.power, found: i.found, embersEarned: i.embersEarned, emberItems: i.emberItems });
  const { cash, countedMs } = offlineEarnings(i.owned, mult, awayMs, dropperSpeedMultiplier(i.emberItems));
  return { cash, countedMs, awayMs };
}
