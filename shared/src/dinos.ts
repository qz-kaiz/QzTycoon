/**
 * Dinos v1 (Phase 3): species data, rarity tiers, fossils, bone dust, levels, power and the daily
 * dino shop. Every tunable number for dinos lives here; both sides use these pure helpers.
 * Getting a dino is never a paid gamble: fossils are only earned by mining, the shop sells named
 * species for cash, and bone dust lets a player pick any missing piece.
 */
import { DINO_DATA } from './dinoData';
import type { OreId } from './economy';
import type { IslandId } from './world';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export const RARITIES: readonly Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];

export type BodyType =
  | 'hunter'
  | 'raptor'
  | 'longneck'
  | 'horned'
  | 'armored'
  | 'plated'
  | 'duckbill'
  | 'domehead'
  | 'sailback'
  | 'flyer'
  | 'swimmer'
  | 'croc';


export interface DinoDef {
  id: string;
  name: string;
  meaning: string;
  period: string;
  diet: string;
  rarity: Rarity;
  /** Power at level 1. */
  basePower: number;
  /** Which of the 12 body models it uses. */
  body: BodyType;
  /** Home island (Dino-dex grouping, wild spawns from Phase 5). */
  home: IslandId;
  /** True for pterosaurs, sea reptiles and other prehistoric animals that aren't dinosaurs. */
  notDinosaur: boolean;
  /** Real length in metres (wingspan for flyers). */
  lengthM: number;
  funFact: string;
  /** Main and accent colours (hex). */
  color: number;
  accent: number;
  /** Model scale relative to its body type's base size (0.6 to 2.6). */
  scale: number;
}

export const DINOS: readonly DinoDef[] = DINO_DATA;
export const DINO_BY_ID: ReadonlyMap<string, DinoDef> = new Map(DINOS.map((d) => [d.id, d]));
export const DINO_COUNT = DINOS.length;

export function isDinoId(v: unknown): v is string {
  return typeof v === 'string' && DINO_BY_ID.has(v);
}

export const RARITY_INFO: Record<Rarity, { name: string; color: number; pieces: number; dust: number; dustPrice: number }> = {
  //            display name     label colour  pieces/set  dust/find  dust per crafted piece
  common: { name: 'Common', color: 0x9e9e9e, pieces: 3, dust: 1, dustPrice: 8 },
  uncommon: { name: 'Uncommon', color: 0x5cb85c, pieces: 4, dust: 2, dustPrice: 20 },
  rare: { name: 'Rare', color: 0x3b8beb, pieces: 5, dust: 4, dustPrice: 50 },
  epic: { name: 'Epic', color: 0xa259e6, pieces: 6, dust: 8, dustPrice: 120 },
  legendary: { name: 'Legendary', color: 0xf5a623, pieces: 8, dust: 16, dustPrice: 300 },
  mythic: { name: 'Mythic', color: 0xff4d6d, pieces: 10, dust: 32, dustPrice: 800 },
};

export function piecesNeeded(id: string): number {
  const d = DINO_BY_ID.get(id);
  return d ? RARITY_INFO[d.rarity].pieces : Infinity;
}

// ---------------------------------------------------------------------------------------------
// Levels and power
// ---------------------------------------------------------------------------------------------

/** A dino's level = copies owned, up to this. */
export const DINO_MAX_LEVEL = 10;
/** Each level past 1 adds this share of base power (level 10 = 3.25x). */
export const POWER_PER_LEVEL = 0.25;
/** Level at which a dino looks bigger, and at which it turns shiny. */
export const DINO_BIG_LEVEL = 5;
export const DINO_SHINY_LEVEL = 10;

export function dinoLevel(copies: number): number {
  return Math.max(0, Math.min(DINO_MAX_LEVEL, Math.floor(copies)));
}

export function dinoPower(id: string, copies: number): number {
  const d = DINO_BY_ID.get(id);
  const level = dinoLevel(copies);
  if (!d || level <= 0) return 0;
  return Math.round(d.basePower * (1 + POWER_PER_LEVEL * (level - 1)));
}

/** Total power of a collection (id → copies). */
export function totalPower(dinos: Iterable<[string, number]>): number {
  let p = 0;
  for (const [id, copies] of dinos) p += dinoPower(id, copies);
  return p;
}

/** Income bonus from total power: +1% per 100 power, capped at +50%. Multiplies ingot value. */
export const POWER_INCOME_PER_POINT = 0.0001;
export const POWER_INCOME_CAP = 0.5;
export function powerIncomeMultiplier(power: number): number {
  return 1 + Math.min(POWER_INCOME_CAP, Math.max(0, power) * POWER_INCOME_PER_POINT);
}

// ---------------------------------------------------------------------------------------------
// Fossils (found when breaking ore rocks by hand; droppers never find fossils)
// ---------------------------------------------------------------------------------------------

/** Chance that breaking a rock by hand turns up a fossil piece. */
export const FOSSIL_CHANCE = 0.12;
/** Bad-luck protection: after this many rocks in a row without a piece, the next one has one. */
export const FOSSIL_PITY = 10;

/** Rarity odds of a fossil piece, by the ore of the rock it came from (weights). */
export const FOSSIL_ODDS: Record<OreId, Partial<Record<Rarity, number>>> = {
  stone: { common: 85, uncommon: 15 },
  copper: { common: 65, uncommon: 32, rare: 3 },
  iron: { common: 40, uncommon: 45, rare: 14, epic: 1 },
  gold: { common: 20, uncommon: 48, rare: 28, epic: 4 },
  obsidian: { common: 10, uncommon: 40, rare: 38, epic: 11, legendary: 1 },
  ruby: { uncommon: 25, rare: 45, epic: 25, legendary: 5 },
  emerald: { uncommon: 45, rare: 40, epic: 14, legendary: 1 },
  silver: { uncommon: 30, rare: 45, epic: 22, legendary: 3 },
  mythril: { rare: 45, epic: 40, legendary: 15 },
  amber: { rare: 30, epic: 45, legendary: 25 },
  bogsteel: { rare: 35, epic: 45, legendary: 20 },
  moonstone: { rare: 20, epic: 50, legendary: 30 },
  sunstone: { epic: 42, legendary: 50, mythic: 16 },
  // Crater Depths (Phase 6): every Magma Core rock gives a piece.
  magma_core: { legendary: 85, mythic: 30 },
};

/** Ores whose rocks find fossils more often than FOSSIL_CHANCE (1 = every rock). */
export const FOSSIL_CHANCE_BY_ORE: Partial<Record<OreId, number>> = {
  magma_core: 1,
};

/** Roll a piece from a weighted rarity table (mob loot uses this too). */
export function rollFromOdds(odds: Partial<Record<Rarity, number>>, rand: () => number): string {
  const entries = RARITIES.filter((r) => (odds[r] ?? 0) > 0).map((r) => [r, odds[r]!] as const);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let x = rand() * total;
  let rarity: Rarity = entries[0]![0];
  for (const [r, w] of entries) {
    if (x < w) {
      rarity = r;
      break;
    }
    x -= w;
  }
  const pool = POOLS[rarity];
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))]!.id;
}

/** Species that fossils of `rarity` can belong to. */
export function fossilPool(rarity: Rarity): readonly DinoDef[] {
  return POOLS[rarity];
}
const POOLS: Record<Rarity, DinoDef[]> = {
  common: [],
  uncommon: [],
  rare: [],
  epic: [],
  legendary: [],
  mythic: [],
};
for (const d of DINOS) POOLS[d.rarity].push(d);

/** Chance that breaking a rock of `ore` by hand finds a piece; `luck` multiplies it (Lucky Pick). */
export function fossilChance(ore: OreId, luck = 1): number {
  return Math.min(1, (FOSSIL_CHANCE_BY_ORE[ore] ?? FOSSIL_CHANCE) * luck);
}

/**
 * Roll a fossil for a broken rock. `rand` returns [0, 1). `sinceLast` = rocks broken since the last
 * piece. `luck` multiplies the chance (Phase 6 Lucky Pick: LUCKY_PICK_MULT). Returns the species id,
 * or null for no fossil.
 */
export function rollFossil(ore: OreId, sinceLast: number, rand: () => number, luck = 1): string | null {
  if (sinceLast + 1 < FOSSIL_PITY && rand() >= fossilChance(ore, luck)) return null;
  return rollFromOdds(FOSSIL_ODDS[ore], rand);
}

/** Bone dust a found piece gives (always, on top of the piece). */
export function dustForPiece(id: string): number {
  const d = DINO_BY_ID.get(id);
  return d ? RARITY_INFO[d.rarity].dust : 0;
}
/** Bone dust it costs to craft one piece of `id` at the Fossil Lab. */
export function dustPrice(id: string): number {
  const d = DINO_BY_ID.get(id);
  return d ? RARITY_INFO[d.rarity].dustPrice : Infinity;
}

/** Fossil Lab revive: can `id` be revived now? Max-level dinos can't (their pieces turn to dust). */
export type ReviveRefusal = 'unknown' | 'not_enough_pieces' | 'max_level';
export function reviveRefusal(id: string, pieces: number, copies: number): ReviveRefusal | null {
  if (!isDinoId(id)) return 'unknown';
  if (dinoLevel(copies) >= DINO_MAX_LEVEL) return 'max_level';
  if (pieces < piecesNeeded(id)) return 'not_enough_pieces';
  return null;
}

/**
 * Craft a piece with bone dust. Only species the player has already found (owns, or has at least
 * one piece of) can be crafted, so the Dino-dex still has to be discovered by playing.
 */
export type CraftRefusal = 'unknown' | 'not_found_yet' | 'max_level' | 'too_little_dust';
export function craftRefusal(id: string, pieces: number, copies: number, dust: number): CraftRefusal | null {
  if (!isDinoId(id)) return 'unknown';
  if (pieces <= 0 && copies <= 0) return 'not_found_yet';
  if (dinoLevel(copies) >= DINO_MAX_LEVEL) return 'max_level';
  if (dust < dustPrice(id)) return 'too_little_dust';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Daily dino shop (same 4 species for everyone each UTC day; Common to Epic only)
// ---------------------------------------------------------------------------------------------

export const SHOP_SIZE = 4;
/** Rarity of each shop slot. */
export const SHOP_SLOTS: readonly Rarity[] = ['common', 'uncommon', 'rare', 'epic'];
export const SHOP_PRICES: Partial<Record<Rarity, number>> = {
  common: 400,
  uncommon: 2_500,
  rare: 15_000,
  epic: 120_000,
};

/** UTC day key, e.g. "2026-12-07". */
export function shopDay(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Small deterministic PRNG (mulberry32) so every server and client agrees on the shop. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The shop's species for a UTC day, one per SHOP_SLOTS rarity. */
export function shopFor(day: string): string[] {
  const rand = seededRandom(hashString(`dino-shop:${day}`));
  return SHOP_SLOTS.map((r) => {
    const pool = POOLS[r];
    return pool[Math.floor(rand() * pool.length)]!.id;
  });
}

export function shopPrice(id: string): number {
  const d = DINO_BY_ID.get(id);
  return d ? (SHOP_PRICES[d.rarity] ?? Infinity) : Infinity;
}

/** Each shop species can be bought once per player per day. */
export type ShopRefusal = 'not_in_shop' | 'already_bought' | 'max_level' | 'too_poor';
export function shopRefusal(
  id: string,
  day: string,
  boughtToday: readonly string[],
  copies: number,
  cash: number,
): ShopRefusal | null {
  if (!shopFor(day).includes(id)) return 'not_in_shop';
  if (boughtToday.includes(id)) return 'already_bought';
  if (dinoLevel(copies) >= DINO_MAX_LEVEL) return 'max_level';
  if (cash < shopPrice(id)) return 'too_poor';
  return null;
}


// ---------------------------------------------------------------------------------------------
// Riding (Phase 5): with a Saddle Workshop on your plot you can ride any big Rare-or-better dino
// you own, on island surfaces (never in mines), for extra speed.
// ---------------------------------------------------------------------------------------------

/** Body types big enough to ride. */
export const MOUNT_BODIES: readonly BodyType[] = ['hunter', 'longneck', 'horned', 'armored', 'plated', 'duckbill', 'sailback', 'croc'];
export const MOUNT_MIN_RARITY: Rarity = 'rare';
/** Walking speed multiplier while riding. */
export const MOUNT_SPEED_MULT = 1.6;

/** Is `id` a species you could ride (big body, Rare or better)? */
export function canRide(id: string): boolean {
  const d = DINO_BY_ID.get(id);
  return !!d && MOUNT_BODIES.includes(d.body) && RARITIES.indexOf(d.rarity) >= RARITIES.indexOf(MOUNT_MIN_RARITY);
}

export type MountRefusal = 'unknown' | 'not_owned' | 'too_small' | 'no_saddles' | 'not_here';
/**
 * Can a player ride `id` now? `copies` = copies they own, `saddles` = they own a Saddle Workshop,
 * `onSurface` = they stand on an island surface (not in a mine) and are not knocked out.
 */
export function mountRefusal(id: string, copies: number, saddles: boolean, onSurface: boolean): MountRefusal | null {
  if (!isDinoId(id)) return 'unknown';
  if (copies <= 0) return 'not_owned';
  if (!canRide(id)) return 'too_small';
  if (!saddles) return 'no_saddles';
  if (!onSurface) return 'not_here';
  return null;
}

/** Roaming dinos shown on a plot at once (strongest first); the rest rest in the barn. */
export const PLOT_ROAM_MAX = 20;

/** Where the Dino Shop stall stands (world blocks): on the plot ring, between plots 5 and 6. */
export const DINO_SHOP_POS = {
  x: Math.cos((247.5 * Math.PI) / 180) * 40,
  z: Math.sin((247.5 * Math.PI) / 180) * 40,
} as const;
