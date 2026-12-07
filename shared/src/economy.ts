/**
 * Economy v1 (Phase 2): ores, ore rocks, upgrades and the pure rules both sides use.
 * Every tunable number for the money loop lives here. Server and client both import these
 * helpers so prices, multipliers and unlock rules can never disagree.
 */
import { PLOT_COUNT } from './constants';
import { CRATER_ORIGIN, ISLAND_CENTERS, MINE_ORIGINS, REGIONS, type IslandId, type RegionId } from './world';

export const ECONOMY_VERSION = 1;

// ---------------------------------------------------------------------------------------------
// Ores
// ---------------------------------------------------------------------------------------------

export type OreId =
  | 'stone' | 'copper' | 'iron' | 'gold' | 'obsidian' | 'ruby'
  | 'emerald' | 'silver' | 'mythril' | 'amber' | 'bogsteel' | 'moonstone' | 'sunstone' | 'magma_core';
export const ORE_IDS: readonly OreId[] = [
  'stone', 'copper', 'iron', 'gold', 'obsidian', 'ruby',
  'emerald', 'silver', 'mythril', 'amber', 'bogsteel', 'moonstone', 'sunstone', 'magma_core',
];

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
  // Jungle Isle (Phase 5)
  emerald: { id: 'emerald', name: 'Emerald', ingotValue: 800, rockHp: 40, pickaxeTier: 4, yield: 2, color: 0x2ecc71 },
  silver: { id: 'silver', name: 'Silver', ingotValue: 2000, rockHp: 55, pickaxeTier: 4, yield: 2, color: 0xdfe6ee },
  mythril: { id: 'mythril', name: 'Mythril', ingotValue: 6000, rockHp: 80, pickaxeTier: 5, yield: 2, color: 0x7fd4ff },
  amber: { id: 'amber', name: 'Amber', ingotValue: 15000, rockHp: 100, pickaxeTier: 5, yield: 2, color: 0xffa62b },
  // Swamp Isle (Phase 5)
  bogsteel: { id: 'bogsteel', name: 'Bogsteel', ingotValue: 40000, rockHp: 140, pickaxeTier: 5, yield: 2, color: 0x5d6b4f },
  moonstone: { id: 'moonstone', name: 'Moonstone', ingotValue: 100000, rockHp: 180, pickaxeTier: 5, yield: 2, color: 0xb9c7ff },
  sunstone: { id: 'sunstone', name: 'Sunstone', ingotValue: 300000, rockHp: 250, pickaxeTier: 6, yield: 2, color: 0xffe066 },
  // Crater Depths, only during eruptions (Phase 6). No dropper: it can't be automated.
  magma_core: { id: 'magma_core', name: 'Magma Core', ingotValue: 1_000_000, rockHp: 300, pickaxeTier: 5, yield: 1, color: 0xff3d00 },
};

/** Which island each ore is found on (for the HUD and the Dino-dex style grouping). */
export const ORE_ISLAND: Record<OreId, IslandId> = {
  stone: 'volcano', copper: 'volcano', iron: 'volcano', gold: 'volcano', obsidian: 'volcano', ruby: 'volcano',
  emerald: 'jungle', silver: 'jungle', mythril: 'jungle', amber: 'jungle',
  bogsteel: 'swamp', moonstone: 'swamp', sunstone: 'swamp',
  magma_core: 'volcano',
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

/** Rocks in a mine (local coords: x across, z from the entrance). Every mine uses these spots. */
const MINE_ROCK_SPOTS: readonly { deep: boolean; x: number; z: number }[] = [
  { deep: false, x: -15, z: 12 },
  { deep: false, x: 15, z: 10 },
  { deep: false, x: -6, z: 31 },
  { deep: false, x: 8, z: 34 },
  { deep: false, x: -18, z: 33 },
  { deep: false, x: 18, z: 30 },
  { deep: false, x: -15, z: 50 },
  { deep: false, x: 16, z: 48 },
  { deep: false, x: -3, z: 72 },
  { deep: true, x: 1, z: 52 },
  { deep: true, x: -17, z: 73 },
  { deep: true, x: 17, z: 75 },
  { deep: true, x: -11, z: 108 },
  { deep: true, x: 11, z: 108 },
  { deep: true, x: 0, z: 114 },
];

/** Ores of each mine: [shallow spots, deep spots]. */
const MINE_ORES: Record<IslandId, readonly [OreId, OreId]> = {
  volcano: ['obsidian', 'ruby'],
  jungle: ['mythril', 'amber'],
  swamp: ['sunstone', 'sunstone'],
};

/** Surface rocks of the outer islands: [common ore, rarer ore]. */
const OUTER_SURFACE_ORES: Record<'jungle' | 'swamp', readonly [OreId, OreId]> = {
  jungle: ['emerald', 'silver'],
  swamp: ['bogsteel', 'moonstone'],
};
/**
 * Outer-island rock spots, relative to the island centre (degrees, radius). An inner ring of 8
 * common rocks around the landmark, and an outer ring of 7 (no rock at 180 degrees, where the dock
 * is) with the rarer ore on every other spot.
 */
const OUTER_ROCK_SPOTS: readonly { deg: number; r: number; rare: boolean }[] = [
  ...[22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((deg) => ({ deg, r: 15, rare: false })),
  ...[0, 45, 90, 135, 225, 270, 315].map((deg) => ({ deg, r: deg % 90 === 0 ? 37 : 39, rare: deg % 90 !== 0 })),
];

export interface RockLayout {
  index: number;
  ore: OreId;
  region: RegionId;
  x: number;
  z: number;
}

function buildRocks(): RockLayout[] {
  const out: RockLayout[] = [];
  const push = (ore: OreId, region: RegionId, x: number, z: number) => out.push({ index: out.length, ore, region, x, z });
  // Volcano Island surface (indices 0..23, unchanged since Phase 2).
  for (let index = 0; index < SURFACE_ROCK_COUNT; index++) {
    const ore = ROCK_PATTERN[index] ?? 'stone';
    // Offset half a step so rocks sit between the plot directions (plots are at k * 360/PLOT_COUNT).
    const a = ((index + 0.5) / SURFACE_ROCK_COUNT) * Math.PI * 2 + Math.PI / PLOT_COUNT / 3;
    const inner = ore === 'gold' || ore === 'iron' || index % 2 === 0;
    const r = inner ? ROCK_RING_INNER : ROCK_RING_OUTER;
    push(ore, 'volcano', Math.cos(a) * r, Math.sin(a) * r);
  }
  const mine = (island: IslandId, region: RegionId) => {
    const o = MINE_ORIGINS[island];
    const [shallow, deep] = MINE_ORES[island];
    for (const m of MINE_ROCK_SPOTS) push(m.deep ? deep : shallow, region, o.x + m.x, o.z + m.z);
  };
  const outer = (island: 'jungle' | 'swamp') => {
    const c = ISLAND_CENTERS[island];
    const [common, rare] = OUTER_SURFACE_ORES[island];
    for (const spot of OUTER_ROCK_SPOTS) {
      const a = (spot.deg * Math.PI) / 180;
      push(spot.rare ? rare : common, island, c.x + Math.cos(a) * spot.r, c.z + Math.sin(a) * spot.r);
    }
  };
  mine('volcano', 'volcano_mine'); // 24..38 (Phase 4 order)
  outer('jungle');
  mine('jungle', 'jungle_mine');
  outer('swamp');
  mine('swamp', 'swamp_mine');
  // Crater Depths (Phase 6): a ring of Magma Core rocks around the magma pillar.
  for (let k = 0; k < CRATER_ROCK_COUNT; k++) {
    const a = ((k * 360) / CRATER_ROCK_COUNT) * (Math.PI / 180);
    push('magma_core', 'crater', CRATER_ORIGIN.x + Math.cos(a) * 19, CRATER_ORIGIN.z + Math.sin(a) * 19);
  }
  return out;
}

/** Magma Core rocks in the Crater Depths (the last CRATER_ROCK_COUNT rock indices). */
export const CRATER_ROCK_COUNT = 10;

const ROCKS: readonly RockLayout[] = buildRocks();
export const ROCK_COUNT = ROCKS.length;

/** Fixed region, position and ore of rock `index` (0..ROCK_COUNT-1). */
export function rockLayout(index: number): RockLayout {
  return ROCKS[index] ?? ROCKS[0]!;
}

export function isRockIndex(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < ROCK_COUNT;
}

/** A broken surface rock grows back after this long; mine rocks take longer. */
export const ROCK_RESPAWN_MS = 30_000;
export const MINE_ROCK_RESPAWN_MS = 45_000;
/** Crater rocks regrow faster (the crater is only open 3 minutes); they all reset when it opens. */
export const CRATER_ROCK_RESPAWN_MS = 40_000;
export function rockRespawnMs(index: number): number {
  const r = ROCKS[index];
  if (!r) return ROCK_RESPAWN_MS;
  if (r.region === 'crater') return CRATER_ROCK_RESPAWN_MS;
  return REGIONS[r.region].kind === 'mine' ? MINE_ROCK_RESPAWN_MS : ROCK_RESPAWN_MS;
}
/** True for the Magma Core rocks of the Crater Depths. */
export function isCraterRock(index: number): boolean {
  return ROCKS[index]?.region === 'crater';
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
  /** Island that must be unlocked (boat ticket bought) first (Phase 5). */
  requiresIsland?: IslandId;
  /** Weapon this upgrade unlocks (Phase 5). */
  weapon?: WeaponId;
  /** Lets you ride big dinos (Phase 5). */
  saddles?: boolean;
  /** The Grand Forge: unlocks Reforge (Phase 6). */
  reforge?: boolean;
}

/** Weapons (Phase 5). The pickaxe is always owned; the others are bought at the weapon rack. */
export type WeaponId = 'pickaxe' | 'hammer' | 'crossbow';
export const WEAPON_IDS: readonly WeaponId[] = ['pickaxe', 'hammer', 'crossbow'];
export function isWeaponId(v: unknown): v is WeaponId {
  return typeof v === 'string' && (WEAPON_IDS as readonly string[]).includes(v);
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
  /** Phase 5: dropper towers (one floor per ore, bought in order), enchanter, saddles, weapon rack. */
  tower_jungle: { id: 'tower_jungle', x: 4, z: 7.8 },
  tower_swamp: { id: 'tower_swamp', x: -7.6, z: 7.8 },
  enchanter: { id: 'enchanter', x: -7.5, z: -7.5 },
  saddle_workshop: { id: 'saddle_workshop', x: 7.5, z: -2.2 },
  weapon_rack: { id: 'weapon_rack', x: 7.6, z: 7.8 },
  washer: { id: 'washer', x: -7, z: -4 },
  auto_collector: { id: 'auto_collector', x: 7, z: 2 },
  smelter_line: { id: 'smelter_line', x: 0, z: 2 },
  /** Free with every plot (Phase 3): revive dinos from fossil sets, craft pieces with bone dust. */
  fossil_lab: { id: 'fossil_lab', x: 7, z: -6 },
  /** Phase 6: the Grand Forge showpiece (its button turns into Reforge once built). */
  grand_forge: { id: 'grand_forge', x: 0, z: -2.6 },
  /** Phase 6: Ember-only machines (bought with Embers, kept through Reforge; see endgame.ts). */
  ember_anvil: { id: 'ember_anvil', x: 3.6, z: 2.2 },
  ember_bellows: { id: 'ember_bellows', x: -3.6, z: 2.2 },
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
  { id: 'pickaxe_6', name: 'Emerald Pickaxe', description: 'Cuts through mythril and amber.', effect: '12 damage, mines Mythril and Amber', price: 1_500_000, kind: 'tool', requires: ['pickaxe_5'], requiresIsland: 'jungle', requiresDiscovered: 'emerald', slot: 'pickaxe', pickaxeTier: 5, pickaxeDamage: 12 },
  { id: 'pickaxe_7', name: 'Moonstone Pickaxe', description: 'Glows faintly. Even sunstone gives way.', effect: '18 damage, mines Sunstone', price: 150_000_000, kind: 'tool', requires: ['pickaxe_6'], requiresIsland: 'swamp', requiresDiscovered: 'moonstone', slot: 'pickaxe', pickaxeTier: 6, pickaxeDamage: 18 },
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
  { id: 'borders', name: 'Plot Borders', description: 'A glowing fence. Nobody else can enter your plot, fight you there or touch your vault.', effect: 'Plot becomes a safe zone', price: 50000, kind: 'machine', requires: [], requiresIsland: 'jungle', slot: 'borders', borders: true },
  { id: 'furnace_5', name: 'Sunforge', description: 'A furnace hot enough for every ore you own.', effect: '30 ore/s', price: 50_000_000, kind: 'machine', requires: ['furnace_4'], requiresIsland: 'swamp', slot: 'furnace', smeltRate: 30 },
  // Jungle dropper tower (floors in order)
  { id: 'dropper_emerald', name: 'Emerald Dropper', description: 'First floor of the Jungle tower.', effect: '+1 emerald/s', price: 2_000_000, kind: 'machine', requires: ['conveyor'], requiresIsland: 'jungle', requiresDiscovered: 'emerald', slot: 'tower_jungle', dropperOre: 'emerald', dropperRate: 1 },
  { id: 'dropper_silver', name: 'Silver Dropper', description: 'Second floor of the Jungle tower.', effect: '+1 silver/s', price: 5_000_000, kind: 'machine', requires: ['dropper_emerald'], requiresIsland: 'jungle', requiresDiscovered: 'silver', slot: 'tower_jungle', dropperOre: 'silver', dropperRate: 1 },
  { id: 'dropper_mythril', name: 'Mythril Dropper', description: 'Third floor of the Jungle tower.', effect: '+1 mythril/s', price: 15_000_000, kind: 'machine', requires: ['dropper_silver'], requiresIsland: 'jungle', requiresDiscovered: 'mythril', slot: 'tower_jungle', dropperOre: 'mythril', dropperRate: 1 },
  { id: 'dropper_amber', name: 'Amber Dropper', description: 'Top floor of the Jungle tower.', effect: '+1 amber/s', price: 40_000_000, kind: 'machine', requires: ['dropper_mythril'], requiresIsland: 'jungle', requiresDiscovered: 'amber', slot: 'tower_jungle', dropperOre: 'amber', dropperRate: 1 },
  // Swamp dropper tower
  { id: 'dropper_bogsteel', name: 'Bogsteel Dropper', description: 'First floor of the Swamp tower.', effect: '+1 bogsteel/s', price: 2_000_000_000, kind: 'machine', requires: ['conveyor'], requiresIsland: 'swamp', requiresDiscovered: 'bogsteel', slot: 'tower_swamp', dropperOre: 'bogsteel', dropperRate: 1 },
  { id: 'dropper_moonstone', name: 'Moonstone Dropper', description: 'Second floor of the Swamp tower.', effect: '+1 moonstone/s', price: 5_000_000_000, kind: 'machine', requires: ['dropper_bogsteel'], requiresIsland: 'swamp', requiresDiscovered: 'moonstone', slot: 'tower_swamp', dropperOre: 'moonstone', dropperRate: 1 },
  { id: 'dropper_sunstone', name: 'Sunstone Dropper', description: 'Top floor of the Swamp tower.', effect: '+1 sunstone/s', price: 15_000_000_000, kind: 'machine', requires: ['dropper_moonstone'], requiresIsland: 'swamp', requiresDiscovered: 'sunstone', slot: 'tower_swamp', dropperOre: 'sunstone', dropperRate: 1 },
  // Jungle unlocks
  { id: 'enchanter', name: 'Enchanter', description: 'Runes glow, ingots sparkle.', effect: 'x3 ingot value', price: 2_000_000, kind: 'machine', requires: ['washer'], requiresIsland: 'jungle', slot: 'enchanter', valueMultiplier: 3 },
  { id: 'saddle_workshop', name: 'Saddle Workshop', description: 'Saddles for your big dinos. Ride them around the islands.', effect: 'Ride Rare-or-better big dinos', price: 500_000, kind: 'machine', requires: [], requiresIsland: 'jungle', slot: 'saddle_workshop', saddles: true },
  { id: 'war_hammer', name: 'War Hammer', description: 'Slow, heavy, and sends monsters flying.', effect: 'Weapon: big hits, knockback', price: 150_000, kind: 'tool', requires: [], requiresIsland: 'jungle', slot: 'weapon_rack', weapon: 'hammer' },
  { id: 'crossbow', name: 'Crossbow', description: 'Hit things from far away.', effect: 'Weapon: ranged', price: 400_000, kind: 'tool', requires: ['war_hammer'], requiresIsland: 'jungle', slot: 'weapon_rack', weapon: 'crossbow' },
  { id: 'washer', name: 'Ore Washer', description: 'Clean ore makes better ingots.', effect: 'x1.5 ingot value', price: 1500, kind: 'machine', requires: ['dropper_copper'], slot: 'washer', valueMultiplier: 1.5 },
  { id: 'auto_collector', name: 'Auto-Collector', description: 'Empties your vault into cash for you.', effect: 'Collects automatically', price: 5000, kind: 'machine', requires: ['dropper_iron'], slot: 'auto_collector', autoCollect: true },
  { id: 'smelter_line', name: 'Smelter Line', description: 'A proper forge line. Ingots worth double.', effect: 'x2 ingot value', price: 25000, kind: 'machine', requires: ['dropper_gold'], slot: 'smelter_line', valueMultiplier: 2 },
  // Phase 6: the final showpiece. Needs every ore automated back home.
  { id: 'grand_forge', name: 'Grand Forge', description: 'The greatest forge a dwarf ever built. Lets you Reforge for Embers.', effect: 'x2 ingot value, unlocks Reforge', price: 50_000_000_000, kind: 'machine', requires: ['furnace_5', 'dropper_amber', 'dropper_sunstone'], requiresIsland: 'swamp', slot: 'grand_forge', valueMultiplier: 2, reforge: true },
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
export function hasSaddles(owned: Owned): boolean {
  return ownedDefs(owned).some((u) => u.saddles === true);
}
export function hasGrandForge(owned: Owned): boolean {
  return ownedDefs(owned).some((u) => u.reforge === true);
}
/**
 * Net worth (Richest leaderboard, Embers from a Reforge): cash + uncollected vault + what every
 * owned upgrade cost. Island tickets and dinos are not counted.
 */
export function netWorth(cash: number, vault: number, owned: Owned): number {
  return Math.max(0, cash) + Math.max(0, vault) + ownedDefs(owned).reduce((s, u) => s + u.price, 0);
}
/** Weapons available with these upgrades (the pickaxe always). */
export function ownedWeapons(owned: Owned): WeaponId[] {
  const out: WeaponId[] = ['pickaxe'];
  for (const u of ownedDefs(owned)) if (u.weapon && !out.includes(u.weapon)) out.push(u.weapon);
  return out;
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

export type BuyRefusal = 'unknown' | 'owned' | 'locked' | 'island_locked' | 'not_discovered' | 'too_poor';

/** Is `island` open for this player? The Volcano (and "no island") always is. */
export function islandUnlocked(island: IslandId | undefined, islands: readonly string[]): boolean {
  return !island || island === 'volcano' || islands.includes(island);
}

/**
 * Can the player buy `id` right now? Returns null if yes, else why not. `islands` = islands the
 * player has unlocked (boat tickets bought); Volcano Island is always unlocked.
 */
export function buyRefusal(
  id: string,
  owned: ReadonlySet<string>,
  mined: Partial<Record<OreId, number>>,
  cash: number,
  islands: readonly string[] = [],
): BuyRefusal | null {
  const u = UPGRADE_BY_ID.get(id);
  if (!u) return 'unknown';
  if (owned.has(id)) return 'owned';
  if (!u.requires.every((r) => owned.has(r))) return 'locked';
  if (!islandUnlocked(u.requiresIsland, islands)) return 'island_locked';
  if (u.requiresDiscovered && !isDiscovered(u.requiresDiscovered, mined)) return 'not_discovered';
  if (cash < u.price) return 'too_poor';
  return null;
}

/**
 * Which buttons float on the plot: per slot, the first upgrade in its chain not yet owned whose
 * `requires` are all owned. Discovery-locked ones still show (greyed, "Mine 25 Copper by hand").
 * Sorted by price so the HUD arrow can pick the cheapest affordable one.
 */
export function visibleUpgrades(owned: ReadonlySet<string>, islands: readonly string[] = []): UpgradeDef[] {
  const bySlot = new Map<string, UpgradeDef>();
  for (const u of UPGRADES) {
    if (owned.has(u.id) || bySlot.has(u.slot)) continue;
    if (!u.requires.every((r) => owned.has(r))) continue;
    // Upgrades tied to an island stay hidden until that island is unlocked.
    if (!islandUnlocked(u.requiresIsland, islands)) continue;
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

export interface SaveDataV4 extends Omit<SaveDataV3, 'v'> {
  v: 4;
  /** Islands unlocked with a boat ticket ('jungle', 'swamp'). */
  islands: string[];
  /** Equipped weapon. */
  weapon: WeaponId;
  /** Lava bombs carried. */
  bombs: number;
}

/** Phase 6: endgame, Dino-dex rewards, offline earnings and leaderboard stats. */
export interface SaveDataV5 extends Omit<SaveDataV4, 'v'> {
  v: 5;
  /** When this save was written (epoch ms). Offline earnings count from here. */
  savedAt: number;
  /** Species ever owned (revived, bought, tamed or won). Never shrinks, even when a dino is stolen. */
  found: string[];
  /** Unspent Embers. */
  embers: number;
  /** Embers ever earned (sets the income bonus; spending never lowers it). */
  embersEarned: number;
  /** Ember shop items bought (EmberItemId). Kept through Reforge. */
  emberItems: string[];
  /** Reforges done. */
  reforges: number;
  /** Hat worn (HatId), '' for the plain cap. */
  hat: string;
  /** Leaderboard stats: total power (kept in sync with dinos), lifetime cash earned, best net worth. */
  power: number;
  earned: number;
  bestNetWorth: number;
  /** Stats when the current leaderboard week began (weekly boards count gains since then). */
  week: { id: string; power: number; species: number; earned: number };
}

export type SaveData = SaveDataV5;
