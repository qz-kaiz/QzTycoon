/**
 * Economy v1 (Phase 2): ores, ore rocks, upgrades and the pure rules both sides use.
 * Every tunable number for the money loop lives here. Server and client both import these
 * helpers so prices, multipliers and unlock rules can never disagree.
 */
import { PLOT_COUNT } from './constants';
import { MINE_ORIGIN, type RegionId } from './world';

export const ECONOMY_VERSION = 1;

// ---------------------------------------------------------------------------------------------
// Ores
// ---------------------------------------------------------------------------------------------

export type OreId = 'stone' | 'copper' | 'iron' | 'gold' | 'obsidian' | 'ruby';
export const ORE_IDS: readonly OreId[] = ['stone', 'copper', 'iron', 'gold', 'obsidian', 'ruby'];

export interface OreDef {
  id: OreId;
  name: string;
  /** Cash value of one ingot smelted from this ore, before multipliers. */
  ingotValue: number;
  /** Swings' worth of damage a rock of this ore takes before it breaks. */
  rockHp: number;
  /** Pickaxe tier needed to damage the rock at all (1 = starter pickaxe). */
  pickaxeTier: number;
  /** Ore given per broken rock. */
  yield: number;
  /** Display colour for rocks, ore blocks and ingots (hex). */
  color: number;
}

export const ORES: Record<OreId, OreDef> = {
  stone: { id: 'stone', name: 'Stone', ingotValue: 1, rockHp: 3, pickaxeTier: 1, yield: 2, color: 0x8a8a8a },
  copper: { id: 'copper', name: 'Copper', ingotValue: 4, rockHp: 5, pickaxeTier: 1, yield: 2, color: 0xd9793b },
  iron: { id: 'iron', name: 'Iron', ingotValue: 12, rockHp: 8, pickaxeTier: 2, yield: 2, color: 0xc9c2b8 },
  gold: { id: 'gold', name: 'Gold', ingotValue: 40, rockHp: 12, pickaxeTier: 3, yield: 2, color: 0xffc83d },
  // Volcano mine ores (Phase 4)
  obsidian: { id: 'obsidian', name: 'Obsidian', ingotValue: 120, rockHp: 20, pickaxeTier: 3, yield: 2, color: 0x3b2a4f },
  ruby: { id: 'ruby', name: 'Ruby', ingotValue: 300, rockHp: 30, pickaxeTier: 4, yield: 2, color: 0xe0115f },
};

export function isOreId(v: unknown): v is OreId {
  return typeof v === 'string' && (ORE_IDS as readonly string[]).includes(v);
}

/** Mining an ore type by hand this many times discovers it and unlocks its dropper. */
export const DISCOVER_COUNT = 25;

// ---------------------------------------------------------------------------------------------
// Ore rocks on the island surface (between the volcano and the plot ring)
// ---------------------------------------------------------------------------------------------

/** Ore of each rock, by rock index. Gold and iron sit on the inner ring, nearer the volcano. */
const ROCK_PATTERN: readonly OreId[] = [
  'gold', 'stone', 'copper', 'stone', 'iron', 'copper', 'stone', 'stone',
  'iron', 'stone', 'copper', 'stone', 'gold', 'stone', 'copper', 'stone',
  'iron', 'copper', 'stone', 'stone', 'iron', 'stone', 'copper', 'gold',
];
/** Rocks on the island surface: indices 0..SURFACE_ROCK_COUNT-1. */
export const SURFACE_ROCK_COUNT = ROCK_PATTERN.length;
const ROCK_RING_INNER = 17.5;
const ROCK_RING_OUTER = 25;

/** Rocks in the volcano mine (local coords: x across, z from the entrance). Indices follow the surface rocks. */
const MINE_ROCKS: readonly { ore: OreId; x: number; z: number }[] = [
  { ore: 'obsidian', x: -15, z: 12 },
  { ore: 'obsidian', x: 15, z: 10 },
  { ore: 'obsidian', x: -6, z: 31 },
  { ore: 'obsidian', x: 8, z: 34 },
  { ore: 'obsidian', x: -18, z: 33 },
  { ore: 'obsidian', x: 18, z: 30 },
  { ore: 'obsidian', x: -15, z: 50 },
  { ore: 'obsidian', x: 16, z: 48 },
  { ore: 'obsidian', x: -3, z: 72 },
  { ore: 'ruby', x: 1, z: 52 },
  { ore: 'ruby', x: -17, z: 73 },
  { ore: 'ruby', x: 17, z: 75 },
  { ore: 'ruby', x: -11, z: 108 },
  { ore: 'ruby', x: 11, z: 108 },
  { ore: 'ruby', x: 0, z: 114 },
];

export const ROCK_COUNT = SURFACE_ROCK_COUNT + MINE_ROCKS.length;

export interface RockLayout {
  index: number;
  ore: OreId;
  region: RegionId;
  x: number;
  z: number;
}

/** Fixed region, position and ore of rock `index` (0..ROCK_COUNT-1). Surface rocks avoid the plots. */
export function rockLayout(index: number): RockLayout {
  if (index >= SURFACE_ROCK_COUNT) {
    const m = MINE_ROCKS[index - SURFACE_ROCK_COUNT] ?? MINE_ROCKS[0]!;
    return { index, ore: m.ore, region: 'volcano_mine', x: MINE_ORIGIN.x + m.x, z: MINE_ORIGIN.z + m.z };
  }
  const ore = ROCK_PATTERN[index] ?? 'stone';
  // Offset half a step so rocks sit between the plot directions (plots are at k * 360/PLOT_COUNT).
  const a = ((index + 0.5) / SURFACE_ROCK_COUNT) * Math.PI * 2 + Math.PI / PLOT_COUNT / 3;
  const inner = ore === 'gold' || ore === 'iron' || index % 2 === 0;
  const r = inner ? ROCK_RING_INNER : ROCK_RING_OUTER;
  return { index, ore, region: 'volcano', x: Math.cos(a) * r, z: Math.sin(a) * r };
}

export function isRockIndex(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < ROCK_COUNT;
}

/** A broken surface rock grows back after this long; mine rocks take longer. */
export const ROCK_RESPAWN_MS = 30_000;
export const MINE_ROCK_RESPAWN_MS = 45_000;
export function rockRespawnMs(index: number): number {
  return index >= SURFACE_ROCK_COUNT ? MINE_ROCK_RESPAWN_MS : ROCK_RESPAWN_MS;
}
/** Max distance (blocks, horizontal) from a player to a rock's centre to hit it. */
export const MINE_RANGE = 4;
/** Minimum time between two pickaxe swings. */
export const MINE_SWING_MS = 400;

// ---------------------------------------------------------------------------------------------
// Upgrades (bought with hovering buttons on your plot)
// ---------------------------------------------------------------------------------------------

export type UpgradeKind = 'tool' | 'machine';

export interface UpgradeDef {
  id: string;
  name: string;
  /** One line for the info card. */
  description: string;
  /** Short effect line for the info card ("+1 ore/s", "x1.5 value"). */
  effect: string;
  price: number;
  kind: UpgradeKind;
  /** Upgrades that must be owned first. */
  requires: readonly string[];
  /** Ore that must be discovered (mined DISCOVER_COUNT times by hand) first. */
  requiresDiscovered?: OreId;
  /**
   * Where the button floats and the machine stands, in plot-local blocks (x right, z toward the
   * back; the plot front at z = -PLOT_SIZE/2 faces the volcano). Upgrades in one chain share a slot,
   * and only the next one in the chain is shown there.
   */
  slot: string;
  // Effects (only the ones that apply are set):
  pickaxeTier?: number;
  pickaxeDamage?: number;
  backpackCapacity?: number;
  /** Ore the furnace smelts per second. */
  smeltRate?: number;
  /** Dropper: which ore and how many per second. */
  dropperOre?: OreId;
  dropperRate?: number;
  /** Multiplies ingot value (multipliers stack by multiplying). */
  valueMultiplier?: number;
  /** Vault is emptied into cash automatically. */
  autoCollect?: boolean;
  /** Plot becomes a safe zone that other players can't enter (Phase 4). */
  borders?: boolean;
}

export interface SlotDef {
  id: string;
  x: number;
  z: number;
}

/** Plot-local stations and slots. The furnace and vault come free with every plot. */
export const PLOT_SLOTS: Record<string, SlotDef> = {
  furnace: { id: 'furnace', x: -4, z: -1 },
  vault: { id: 'vault', x: 4, z: -1 },
  pickaxe: { id: 'pickaxe', x: -3, z: -6 },
  backpack: { id: 'backpack', x: 3, z: -6 },
  conveyor: { id: 'conveyor', x: -7, z: 2 },
  dropper_stone: { id: 'dropper_stone', x: -6, z: 5 },
  dropper_copper: { id: 'dropper_copper', x: -2, z: 5 },
  dropper_iron: { id: 'dropper_iron', x: 2, z: 5 },
  dropper_gold: { id: 'dropper_gold', x: 6, z: 5 },
  dropper_obsidian: { id: 'dropper_obsidian', x: -4, z: 7.8 },
  dropper_ruby: { id: 'dropper_ruby', x: 0, z: 7.8 },
  /** Phase 4: the plot gate where borders are bought (front edge, facing the volcano). */
  borders: { id: 'borders', x: 0, z: -8 },
  washer: { id: 'washer', x: -7, z: -4 },
  auto_collector: { id: 'auto_collector', x: 7, z: 2 },
  smelter_line: { id: 'smelter_line', x: 0, z: 2 },
  /** Free with every plot (Phase 3): revive dinos from fossil sets, craft pieces with bone dust. */
  fossil_lab: { id: 'fossil_lab', x: 7, z: -6 },
};

/** Base stats with nothing bought. */
export const BASE_PICKAXE_TIER = 1;
export const BASE_PICKAXE_DAMAGE = 1;
export const BASE_BACKPACK_CAPACITY = 10;
export const BASE_SMELT_RATE = 1;

export const UPGRADES: readonly UpgradeDef[] = [
  // Tools
  { id: 'pickaxe_2', name: 'Copper Pickaxe', description: 'Hits harder and can break iron rocks.', effect: '2 damage, mines Iron', price: 25, kind: 'tool', requires: [], slot: 'pickaxe', pickaxeTier: 2, pickaxeDamage: 2 },
  { id: 'pickaxe_3', name: 'Iron Pickaxe', description: 'Strong enough for gold.', effect: '3 damage, mines Gold', price: 250, kind: 'tool', requires: ['pickaxe_2'], slot: 'pickaxe', pickaxeTier: 3, pickaxeDamage: 3 },
  { id: 'pickaxe_4', name: 'Gold Pickaxe', description: 'Shiny, heavy, and hard enough for rubies.', effect: '5 damage, mines Ruby', price: 3000, kind: 'tool', requires: ['pickaxe_3'], slot: 'pickaxe', pickaxeTier: 4, pickaxeDamage: 5 },
  { id: 'pickaxe_5', name: 'Obsidian Pickaxe', description: 'Volcanic glass, sharp as a dragon tooth.', effect: '8 damage', price: 40000, kind: 'tool', requires: ['pickaxe_4'], requiresDiscovered: 'obsidian', slot: 'pickaxe', pickaxeTier: 4, pickaxeDamage: 8 },
  { id: 'backpack_2', name: 'Leather Backpack', description: 'Carry more ore per trip.', effect: '20 ore', price: 30, kind: 'tool', requires: [], slot: 'backpack', backpackCapacity: 20 },
  { id: 'backpack_3', name: 'Miner Backpack', description: 'Even bigger pockets.', effect: '40 ore', price: 300, kind: 'tool', requires: ['backpack_2'], slot: 'backpack', backpackCapacity: 40 },
  { id: 'backpack_4', name: 'Dwarven Pack', description: 'Fits half a mountain.', effect: '80 ore', price: 3000, kind: 'tool', requires: ['backpack_3'], slot: 'backpack', backpackCapacity: 80 },
  { id: 'furnace_2', name: 'Hot Furnace', description: 'Smelts ore twice as fast.', effect: '2 ore/s', price: 60, kind: 'machine', requires: [], slot: 'furnace', smeltRate: 2 },
  { id: 'furnace_3', name: 'Lava Furnace', description: 'Fed by the volcano itself.', effect: '5 ore/s', price: 900, kind: 'machine', requires: ['furnace_2'], slot: 'furnace', smeltRate: 5 },
  { id: 'furnace_4', name: 'Magma Furnace', description: 'Melts anything instantly.', effect: '12 ore/s', price: 15000, kind: 'machine', requires: ['furnace_3'], slot: 'furnace', smeltRate: 12 },
  // Automation
  { id: 'conveyor', name: 'Conveyor Belt', description: 'Carries ore from droppers to your furnace.', effect: 'Needed for droppers', price: 100, kind: 'machine', requires: [], requiresDiscovered: 'stone', slot: 'conveyor' },
  { id: 'dropper_stone', name: 'Stone Dropper', description: 'Digs stone for you, forever.', effect: '+1 stone/s', price: 150, kind: 'machine', requires: ['conveyor'], requiresDiscovered: 'stone', slot: 'dropper_stone', dropperOre: 'stone', dropperRate: 1 },
  { id: 'dropper_copper', name: 'Copper Dropper', description: 'A steady stream of copper.', effect: '+1 copper/s', price: 600, kind: 'machine', requires: ['conveyor'], requiresDiscovered: 'copper', slot: 'dropper_copper', dropperOre: 'copper', dropperRate: 1 },
  { id: 'dropper_iron', name: 'Iron Dropper', description: 'Iron without the sweat.', effect: '+1 iron/s', price: 3000, kind: 'machine', requires: ['conveyor'], requiresDiscovered: 'iron', slot: 'dropper_iron', dropperOre: 'iron', dropperRate: 1 },
  { id: 'dropper_gold', name: 'Gold Dropper', description: 'Now you are rich.', effect: '+1 gold/s', price: 12000, kind: 'machine', requires: ['conveyor'], requiresDiscovered: 'gold', slot: 'dropper_gold', dropperOre: 'gold', dropperRate: 1 },
  { id: 'dropper_obsidian', name: 'Obsidian Dropper', description: 'Mine-grade ore, delivered home.', effect: '+1 obsidian/s', price: 60000, kind: 'machine', requires: ['conveyor'], requiresDiscovered: 'obsidian', slot: 'dropper_obsidian', dropperOre: 'obsidian', dropperRate: 1 },
  { id: 'dropper_ruby', name: 'Ruby Dropper', description: 'Rubies on tap. Very fancy.', effect: '+1 ruby/s', price: 200000, kind: 'machine', requires: ['conveyor'], requiresDiscovered: 'ruby', slot: 'dropper_ruby', dropperOre: 'ruby', dropperRate: 1 },
  { id: 'borders', name: 'Plot Borders', description: 'A glowing fence. Nobody else can enter your plot, fight you there or touch your vault.', effect: 'Plot becomes a safe zone', price: 50000, kind: 'machine', requires: ['dropper_gold'], slot: 'borders', borders: true },
  { id: 'washer', name: 'Ore Washer', description: 'Clean ore makes better ingots.', effect: 'x1.5 ingot value', price: 1500, kind: 'machine', requires: ['dropper_copper'], slot: 'washer', valueMultiplier: 1.5 },
  { id: 'auto_collector', name: 'Auto-Collector', description: 'Empties your vault into cash for you.', effect: 'Collects automatically', price: 5000, kind: 'machine', requires: ['dropper_iron'], slot: 'auto_collector', autoCollect: true },
  { id: 'smelter_line', name: 'Smelter Line', description: 'A proper forge line. Ingots worth double.', effect: 'x2 ingot value', price: 25000, kind: 'machine', requires: ['dropper_gold'], slot: 'smelter_line', valueMultiplier: 2 },
];

export const UPGRADE_BY_ID: ReadonlyMap<string, UpgradeDef> = new Map(UPGRADES.map((u) => [u.id, u]));

export function isUpgradeId(v: unknown): v is string {
  return typeof v === 'string' && UPGRADE_BY_ID.has(v);
}

// ---------------------------------------------------------------------------------------------
// Derived stats (pure)
// ---------------------------------------------------------------------------------------------

type Owned = Iterable<string>;

function ownedDefs(owned: Owned): UpgradeDef[] {
  const out: UpgradeDef[] = [];
  for (const id of owned) {
    const u = UPGRADE_BY_ID.get(id);
    if (u) out.push(u);
  }
  return out;
}

export function pickaxeTier(owned: Owned): number {
  return Math.max(BASE_PICKAXE_TIER, ...ownedDefs(owned).map((u) => u.pickaxeTier ?? 0));
}
export function pickaxeDamage(owned: Owned): number {
  return Math.max(BASE_PICKAXE_DAMAGE, ...ownedDefs(owned).map((u) => u.pickaxeDamage ?? 0));
}
export function backpackCapacity(owned: Owned): number {
  return Math.max(BASE_BACKPACK_CAPACITY, ...ownedDefs(owned).map((u) => u.backpackCapacity ?? 0));
}
export function smeltRate(owned: Owned): number {
  return Math.max(BASE_SMELT_RATE, ...ownedDefs(owned).map((u) => u.smeltRate ?? 0));
}
export function valueMultiplier(owned: Owned): number {
  return ownedDefs(owned).reduce((m, u) => m * (u.valueMultiplier ?? 1), 1);
}
export function hasAutoCollect(owned: Owned): boolean {
  return ownedDefs(owned).some((u) => u.autoCollect === true);
}
export function hasBorders(owned: Owned): boolean {
  return ownedDefs(owned).some((u) => u.borders === true);
}
/** Ore per second produced by each owned dropper. */
export function dropperRates(owned: Owned): Partial<Record<OreId, number>> {
  const rates: Partial<Record<OreId, number>> = {};
  for (const u of ownedDefs(owned)) {
    if (u.dropperOre && u.dropperRate) rates[u.dropperOre] = (rates[u.dropperOre] ?? 0) + u.dropperRate;
  }
  return rates;
}
/**
 * Cash one ingot of `ore` adds to the vault with the given upgrades. `incomeMultiplier` is the
 * owner's dino power bonus (`powerIncomeMultiplier` in dinos.ts), 1 when not given.
 */
export function ingotValue(ore: OreId, owned: Owned, incomeMultiplier = 1): number {
  return ORES[ore].ingotValue * valueMultiplier(owned) * incomeMultiplier;
}
export function isDiscovered(ore: OreId, mined: Partial<Record<OreId, number>>): boolean {
  return (mined[ore] ?? 0) >= DISCOVER_COUNT;
}

export type BuyRefusal = 'unknown' | 'owned' | 'locked' | 'not_discovered' | 'too_poor';

/** Can the player buy `id` right now? Returns null if yes, else why not. */
export function buyRefusal(
  id: string,
  owned: ReadonlySet<string>,
  mined: Partial<Record<OreId, number>>,
  cash: number,
): BuyRefusal | null {
  const u = UPGRADE_BY_ID.get(id);
  if (!u) return 'unknown';
  if (owned.has(id)) return 'owned';
  if (!u.requires.every((r) => owned.has(r))) return 'locked';
  if (u.requiresDiscovered && !isDiscovered(u.requiresDiscovered, mined)) return 'not_discovered';
  if (cash < u.price) return 'too_poor';
  return null;
}

/**
 * Which buttons float on the plot: per slot, the first upgrade in its chain not yet owned whose
 * `requires` are all owned. Discovery-locked ones still show (greyed, "Mine 25 Copper by hand").
 * Sorted by price so the HUD arrow can pick the cheapest affordable one.
 */
export function visibleUpgrades(owned: ReadonlySet<string>): UpgradeDef[] {
  const bySlot = new Map<string, UpgradeDef>();
  for (const u of UPGRADES) {
    if (owned.has(u.id) || bySlot.has(u.slot)) continue;
    if (!u.requires.every((r) => owned.has(r))) continue;
    bySlot.set(u.slot, u);
  }
  return [...bySlot.values()].sort((a, b) => a.price - b.price);
}

// ---------------------------------------------------------------------------------------------
// Plot economy rules
// ---------------------------------------------------------------------------------------------

/** Max ore waiting in the furnace queue (droppers stop adding when it is full). */
export const FURNACE_QUEUE_MAX = 500;
/** How often progress is saved while playing. Also saved on leave. */
export const SAVE_INTERVAL_MS = 30_000;
/** Short cash label: $950, $12.5K, $3M. */
export function formatCash(n: number): string {
  if (n < 1000) return `$${Math.floor(n)}`;
  const units = ['K', 'M', 'B', 'T'];
  let v = n;
  let i = -1;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `$${v >= 100 ? Math.floor(v) : v.toFixed(1).replace(/\.0$/, '')}${units[i]}`;
}

/** What is saved per account (JSON in the database). v1 = Phase 2; v2 adds dinos (Phase 3). */
export interface SaveDataV1 {
  v: 1;
  cash: number;
  owned: string[];
  mined: Partial<Record<OreId, number>>;
  carried: Partial<Record<OreId, number>>;
  vault: number;
  /** Ore waiting in the furnace, by type. */
  furnace: Partial<Record<OreId, number>>;
  /** Plot index last owned; used as the preferred plot when restoring. */
  plot: number;
}

export interface SaveDataV2 extends Omit<SaveDataV1, 'v'> {
  v: 2;
  /** Dino id → copies owned (level = copies, max DINO_MAX_LEVEL). */
  dinos: Record<string, number>;
  /** Dino id → fossil pieces waiting at the Fossil Lab. */
  fossils: Record<string, number>;
  boneDust: number;
  /** Rocks broken by hand since the last fossil piece (bad-luck protection). */
  sinceFossil: number;
  /** UTC day of the last dino shop purchase and the species bought that day. */
  shopDay: string;
  shopBought: string[];
}

export interface SaveDataV3 extends Omit<SaveDataV2, 'v'> {
  v: 3;
  /** Dino ids chosen for the mine squad (at most SQUAD_SIZE, all owned). */
  squad: string[];
}

export type SaveData = SaveDataV3;
