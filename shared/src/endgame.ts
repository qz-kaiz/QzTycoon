/**
 * Endgame (Phase 6): Reforge and Embers, the Ember shop, hats, Dino-dex island rewards, the combined
 * income multiplier and offline earnings. Every tunable number for these lives here; server and
 * client both use these pure helpers.
 */
import { DINOS, powerIncomeMultiplier } from './dinos';
import { UPGRADE_BY_ID, dropperRates, hasGrandForge, ingotValue, smeltRate, type OreId } from './economy';
import { ISLAND_IDS, type IslandId } from './world';

// ---------------------------------------------------------------------------------------------
// Reforge and Embers
// ---------------------------------------------------------------------------------------------

/**
 * Reforge resets cash, machines (owned upgrades) and ore discoveries, and pays Embers for how far
 * the run got. Kept: dinos and their levels, fossil pieces, bone dust, the Dino-dex (found), island
 * access, the squad, lava bombs, Embers, Ember items and hats, plus the upgrades listed here.
 */
export const REFORGE_KEEPS: readonly string[] = ['borders'];

export type ReforgeRefusal = 'no_grand_forge';
/** Can this plot Reforge? Needs a Grand Forge. (Range and region checks are the server's.) */
export function reforgeRefusal(owned: Iterable<string>): ReforgeRefusal | null {
  return hasGrandForge(owned) ? null : 'no_grand_forge';
}

/** Embers a Reforge pays: EMBER_SCALE x the square root of net worth in billions (4 at $1B, ~28 at $50B, 40 at $100B).
 *  Tuned in the Phase 7 balance pass (tools/sim): a first Reforge pays about 35 Embers. */
export const EMBER_SCALE = 4;
export function embersForReforge(netWorth: number): number {
  return Math.floor(EMBER_SCALE * Math.sqrt(Math.max(0, netWorth) / 1e9));
}

/** Each Ember ever earned adds this much income, for good (spending Embers never lowers it). */
export const EMBER_INCOME_PER = 0.02;
export function emberIncomeMultiplier(embersEarned: number): number {
  return 1 + EMBER_INCOME_PER * Math.max(0, Math.floor(embersEarned));
}

/** What a Reforge leaves on the plot and in the pocket. */
export function reforgeResult(
  owned: Iterable<string>,
  mined: Partial<Record<OreId, number>>,
  emberItems: readonly string[],
): { owned: string[]; cash: number; mined: Partial<Record<OreId, number>> } {
  const kept = [...owned].filter((id) => REFORGE_KEEPS.includes(id) && UPGRADE_BY_ID.has(id));
  return {
    owned: kept,
    cash: emberItems.includes('head_start') ? HEAD_START_CASH : 0,
    mined: emberItems.includes('memory_stone') ? { ...mined } : {},
  };
}

// ---------------------------------------------------------------------------------------------
// Ember shop (Embers only; items are kept forever, through every Reforge)
// ---------------------------------------------------------------------------------------------

export type EmberItemId = 'ember_anvil' | 'ember_bellows' | 'memory_stone' | 'head_start' | 'lucky_pick' | 'golden_helm' | 'ember_crown';

export interface EmberItemDef {
  id: EmberItemId;
  name: string;
  description: string;
  /** Short effect line for the shop card. */
  effect: string;
  /** Price in Embers. */
  price: number;
  /** machine = stands on your plot (PLOT_SLOTS has its slot); perk = invisible bonus; hat = cosmetic. */
  kind: 'machine' | 'perk' | 'hat';
}

export const EMBER_ANVIL_MULT = 1.5;
export const EMBER_BELLOWS_MULT = 1.5;
export const HEAD_START_CASH = 1_000_000;
export const LUCKY_PICK_MULT = 1.25;

export const EMBER_ITEMS: readonly EmberItemDef[] = [
  { id: 'ember_anvil', name: 'Ember Anvil', description: 'An anvil that never cools. Every ingot comes out better.', effect: 'x1.5 ingot value, forever', price: 25, kind: 'machine' },
  { id: 'ember_bellows', name: 'Ember Bellows', description: 'Blows ember-hot air through every dropper.', effect: 'Droppers 50% faster, forever', price: 20, kind: 'machine' },
  { id: 'memory_stone', name: 'Memory Stone', description: 'Remembers every ore you have discovered.', effect: 'Keep ore discoveries when you Reforge', price: 15, kind: 'perk' },
  { id: 'head_start', name: 'Head Start', description: 'A sack of coins waiting after every Reforge.', effect: 'Start each run with $1M', price: 10, kind: 'perk' },
  { id: 'lucky_pick', name: 'Lucky Pick', description: 'Fossils seem to find you.', effect: '+25% fossil chance when mining by hand', price: 20, kind: 'perk' },
  { id: 'golden_helm', name: 'Golden Helm', description: 'Shiny. Very shiny.', effect: 'Hat', price: 5, kind: 'hat' },
  { id: 'ember_crown', name: 'Ember Crown', description: 'A crown of living flame for a master forger.', effect: 'Hat', price: 30, kind: 'hat' },
];

export const EMBER_ITEM_BY_ID: ReadonlyMap<string, EmberItemDef> = new Map(EMBER_ITEMS.map((e) => [e.id, e]));
export function isEmberItemId(v: unknown): v is EmberItemId {
  return typeof v === 'string' && EMBER_ITEM_BY_ID.has(v);
}

export type EmberRefusal = 'unknown' | 'owned' | 'too_poor';
export function emberRefusal(id: string, emberItems: readonly string[], embers: number): EmberRefusal | null {
  const def = EMBER_ITEM_BY_ID.get(id);
  if (!def) return 'unknown';
  if (emberItems.includes(id)) return 'owned';
  if (embers < def.price) return 'too_poor';
  return null;
}

/** Dropper speed with Ember items (Ember Bellows). Multiplies every dropper's ore per second. */
export function dropperSpeedMultiplier(emberItems: readonly string[]): number {
  return emberItems.includes('ember_bellows') ? EMBER_BELLOWS_MULT : 1;
}
/** Fossil luck with Ember items (Lucky Pick); pass to rollFossil. */
export function fossilLuck(emberItems: readonly string[]): number {
  return emberItems.includes('lucky_pick') ? LUCKY_PICK_MULT : 1;
}

// ---------------------------------------------------------------------------------------------
// Dino-dex island rewards
// ---------------------------------------------------------------------------------------------

/** Each island whose every species you have owned adds this much income, for good. */
export const DEX_ISLAND_INCOME_BONUS = 0.05;

const SPECIES_BY_ISLAND: Record<IslandId, string[]> = { volcano: [], jungle: [], swamp: [] };
for (const d of DINOS) SPECIES_BY_ISLAND[d.home].push(d.id);

/** Species whose home is `island` (the Dino-dex page of that island). */
export function speciesOfIsland(island: IslandId): readonly string[] {
  return SPECIES_BY_ISLAND[island];
}

/** How many of an island's species are in `found`, and how many there are. */
export function islandDexProgress(island: IslandId, found: Iterable<string>): { found: number; total: number } {
  const set = found instanceof Set ? (found as Set<string>) : new Set(found);
  const all = SPECIES_BY_ISLAND[island];
  return { found: all.filter((id) => set.has(id)).length, total: all.length };
}

/** Islands whose every species is in `found` (species ever owned). */
export function completedIslands(found: Iterable<string>): IslandId[] {
  const set = found instanceof Set ? (found as Set<string>) : new Set(found);
  return ISLAND_IDS.filter((island) => SPECIES_BY_ISLAND[island].every((id) => set.has(id)));
}

export function dexIncomeMultiplier(found: Iterable<string>): number {
  return 1 + DEX_ISLAND_INCOME_BONUS * completedIslands(found).length;
}

/** The name-tag badge for completing an island's Dino-dex. */
export const ISLAND_BADGES: Record<IslandId, { name: string; color: number }> = {
  volcano: { name: 'Lava Badge', color: 0xff6a1a },
  jungle: { name: 'Leaf Badge', color: 0x3ec46d },
  swamp: { name: 'Mushroom Badge', color: 0xb86bff },
};

// ---------------------------------------------------------------------------------------------
// Hats (cosmetic): one per completed island, plus the Ember shop hats
// ---------------------------------------------------------------------------------------------

export type HatId = 'lava_helm' | 'leaf_crown' | 'mushroom_cap' | 'golden_helm' | 'ember_crown';
export const HAT_IDS: readonly HatId[] = ['lava_helm', 'leaf_crown', 'mushroom_cap', 'golden_helm', 'ember_crown'];

export interface HatDef {
  id: HatId;
  name: string;
  /** How to unlock it (for the card when it is still locked). */
  unlock: string;
  /** Completing this island's Dino-dex unlocks it... */
  island?: IslandId;
  /** ...or buying this Ember shop item. */
  ember?: EmberItemId;
  color: number;
}

export const HATS: Record<HatId, HatDef> = {
  lava_helm: { id: 'lava_helm', name: 'Lava Helm', unlock: 'Find every Volcano Island dino', island: 'volcano', color: 0xff6a1a },
  leaf_crown: { id: 'leaf_crown', name: 'Leaf Crown', unlock: 'Find every Jungle Isle dino', island: 'jungle', color: 0x3ec46d },
  mushroom_cap: { id: 'mushroom_cap', name: 'Mushroom Cap', unlock: 'Find every Swamp Isle dino', island: 'swamp', color: 0xb86bff },
  golden_helm: { id: 'golden_helm', name: 'Golden Helm', unlock: 'Buy it in the Ember shop', ember: 'golden_helm', color: 0xffc83d },
  ember_crown: { id: 'ember_crown', name: 'Ember Crown', unlock: 'Buy it in the Ember shop', ember: 'ember_crown', color: 0xff3d00 },
};

export const ISLAND_HATS: Record<IslandId, HatId> = { volcano: 'lava_helm', jungle: 'leaf_crown', swamp: 'mushroom_cap' };

export function isHatId(v: unknown): v is HatId {
  return typeof v === 'string' && (HAT_IDS as readonly string[]).includes(v);
}

export function hatUnlocked(id: HatId, found: Iterable<string>, emberItems: readonly string[]): boolean {
  const def = HATS[id];
  if (def.island) return completedIslands(found).includes(def.island);
  return !!def.ember && emberItems.includes(def.ember);
}

export type HatRefusal = 'unknown' | 'locked';
/** Can the player wear `id`? '' (the plain cap) always works. */
export function hatRefusal(id: string, found: Iterable<string>, emberItems: readonly string[]): HatRefusal | null {
  if (id === '') return null;
  if (!isHatId(id)) return 'unknown';
  return hatUnlocked(id, found, emberItems) ? null : 'locked';
}

// ---------------------------------------------------------------------------------------------
// Income
// ---------------------------------------------------------------------------------------------

export interface IncomeSources {
  /** Total dino power. */
  power: number;
  /** Species ever owned. */
  found: Iterable<string>;
  embersEarned: number;
  emberItems: readonly string[];
}

/**
 * Everything that multiplies ingot value on top of the plot's machines: dino power (up to +50%),
 * completed Dino-dex islands (+5% each), Embers ever earned (+2% each) and the Ember Anvil (x1.5).
 * Pass it as `incomeMultiplier` to ingotValue.
 */
export function incomeMultiplier(src: IncomeSources): number {
  return (
    powerIncomeMultiplier(src.power) *
    dexIncomeMultiplier(src.found) *
    emberIncomeMultiplier(src.embersEarned) *
    (src.emberItems.includes('ember_anvil') ? EMBER_ANVIL_MULT : 1)
  );
}

// ---------------------------------------------------------------------------------------------
// Offline earnings: machines keep working at 25% speed for up to 4 hours, paid straight to cash
// ---------------------------------------------------------------------------------------------

export const OFFLINE_RATE = 0.25;
export const OFFLINE_MAX_MS = 4 * 60 * 60_000;
/** Shorter absences earn nothing (and show no Welcome back popup). */
export const OFFLINE_MIN_MS = 60_000;

/**
 * Cash per second a plot's droppers and furnace make at full speed: every dropper's ore, slowed
 * evenly if the furnace can't smelt that much, at ingot value with `incomeMult`.
 */
export function machineIncomePerSecond(owned: Iterable<string>, incomeMult: number, dropperSpeed = 1): number {
  const list = [...owned];
  const rates = dropperRates(list);
  let ore = 0;
  let cash = 0;
  for (const [id, rate] of Object.entries(rates) as [OreId, number][]) {
    const r = rate * dropperSpeed;
    ore += r;
    cash += r * ingotValue(id, list, incomeMult);
  }
  if (ore <= 0) return 0;
  const smelt = smeltRate(list);
  return ore > smelt ? cash * (smelt / ore) : cash;
}

/** What the plot made while its owner was away `awayMs`, and how much of that time counted. */
export function offlineEarnings(
  owned: Iterable<string>,
  incomeMult: number,
  awayMs: number,
  dropperSpeed = 1,
): { cash: number; countedMs: number } {
  if (!(awayMs >= OFFLINE_MIN_MS)) return { cash: 0, countedMs: 0 };
  const countedMs = Math.min(awayMs, OFFLINE_MAX_MS);
  const cash = Math.floor(machineIncomePerSecond(owned, incomeMult, dropperSpeed) * OFFLINE_RATE * (countedMs / 1000));
  return { cash, countedMs };
}
