/**
 * Combat v2 (Phase 5): player strength from squad power, weapons (pickaxe, war hammer, crossbow,
 * lava bombs), squad dinos, mine monsters for all three islands, wild dinos you tame by beating
 * them, knockouts and dino theft. Every tunable number lives here; both sides use these helpers.
 */
import type { BodyType, DinoDef, Rarity } from './dinos';
import { DINO_BY_ID, DINOS, RARITIES, dinoPower } from './dinos';
import type { WeaponId } from './economy';
import type { IslandId, RegionId } from './world';
import { ISLAND_REGIONS, MINE_ORIGINS, REGIONS, WILD_WANDER_RADIUS } from './world';

// ---------------------------------------------------------------------------------------------
// Players and squads
// ---------------------------------------------------------------------------------------------

/** Dinos you can bring into a mine. Only these count for mine strength and only these can be stolen. */
export const SQUAD_SIZE = 5;

/** Strength multiplier from squad power: sqrt(1 + power/100). 10x the power ≈ 3.2x as strong. */
export function strength(squadPower: number): number {
  return Math.sqrt(1 + Math.max(0, squadPower) / 100);
}

export const BASE_PLAYER_HP = 100;
export function maxHp(squadPower: number): number {
  return Math.round(BASE_PLAYER_HP * strength(squadPower));
}

/** Damage of one pickaxe hit on a mob or player, before strength. */
export function pickaxeHitDamage(pickaxeDamage: number): number {
  return 6 + 2 * pickaxeDamage;
}
export function playerHitDamage(pickaxeDamage: number, squadPower: number): number {
  return Math.round(pickaxeHitDamage(pickaxeDamage) * strength(squadPower));
}

/** Melee reach (blocks, centre to centre, plus target radius) and swing cooldown. */
export const MELEE_RANGE = 3;
export const ATTACK_COOLDOWN_MS = 500;

// ---------------------------------------------------------------------------------------------
// Weapons (Phase 5). Every weapon's damage is a multiple of your pickaxe hit, so a better pickaxe
// makes every weapon stronger and none of them goes stale. Bought on the plot's weapon rack.
// ---------------------------------------------------------------------------------------------

export interface WeaponDef {
  id: WeaponId;
  name: string;
  /** Damage = pickaxe hit damage × this × strength. */
  damageMult: number;
  /** Minimum time between two attacks with it. */
  cooldownMs: number;
  /** Reach (centre to centre, plus the target's radius). */
  range: number;
  /** Ranged weapons need a clear line (world.lineOfSight) to the target. */
  ranged: boolean;
  /** Mobs and wild dinos hit by it are pushed this far away from the attacker... */
  knockback: number;
  /** ...and can't attack for this long. Players are never pushed. */
  stunMs: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pickaxe: { id: 'pickaxe', name: 'Pickaxe', damageMult: 1, cooldownMs: ATTACK_COOLDOWN_MS, range: MELEE_RANGE, ranged: false, knockback: 0, stunMs: 0 },
  hammer: { id: 'hammer', name: 'War Hammer', damageMult: 3, cooldownMs: 1200, range: 3.4, ranged: false, knockback: 3, stunMs: 600 },
  crossbow: { id: 'crossbow', name: 'Crossbow', damageMult: 1.2, cooldownMs: 900, range: 16, ranged: true, knockback: 0, stunMs: 0 },
};

/** Damage of one attack with `weapon` (pickaxe = playerHitDamage). */
export function weaponHitDamage(weapon: WeaponId, pickaxeDamage: number, squadPower: number): number {
  return Math.round(pickaxeHitDamage(pickaxeDamage) * WEAPONS[weapon].damageMult * strength(squadPower));
}

/**
 * Lava bombs: forged from ingots at the weapon rack (paid in cash, once you own the War Hammer),
 * carried up to BOMB_MAX, thrown at a spot within BOMB_RANGE. Splash damage hits every enemy within
 * BOMB_RADIUS of that spot: mobs and wild dinos always, players only where PvP is allowed.
 */
export const BOMB_PRICE = 25_000;
export const BOMB_MAX = 10;
export const BOMB_RANGE = 14;
export const BOMB_RADIUS = 3;
export const BOMB_COOLDOWN_MS = 1500;
export const BOMB_DAMAGE_MULT = 4;
export function bombDamage(pickaxeDamage: number, squadPower: number): number {
  return Math.round(pickaxeHitDamage(pickaxeDamage) * BOMB_DAMAGE_MULT * strength(squadPower));
}
/** How many bombs a purchase of `count` really buys (capped by space and cash). */
export function bombsAffordable(count: number, carried: number, cash: number): number {
  const want = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  return Math.max(0, Math.min(want, BOMB_MAX - carried, Math.floor(cash / BOMB_PRICE)));
}

/** Squad dinos attack your current target every SQUAD_ATTACK_MS when it is within SQUAD_RANGE. */
export const SQUAD_ATTACK_MS = 1000;
export const SQUAD_RANGE = 8;
/** Damage one squad dino deals per squad attack: 1.5 × sqrt(its power). */
export function squadDinoDamage(id: string, copies: number): number {
  return Math.round(1.5 * Math.sqrt(dinoPower(id, copies)));
}

/**
 * How a body type fights in a squad (design doc: "Big dinos hit hard and slowly, raptors are quick,
 * flyers dive from above"). Each squad dino attacks on its own timer; the damage per hit scales with
 * the interval, so every style deals the same damage per second (squadDinoDamage per SQUAD_ATTACK_MS).
 */
export type SquadStyle = 'heavy' | 'steady' | 'quick' | 'dive';
export const SQUAD_STYLES: readonly SquadStyle[] = ['heavy', 'steady', 'quick', 'dive'];
export const SQUAD_STYLE_BY_BODY: Record<BodyType, SquadStyle> = {
  hunter: 'heavy',
  longneck: 'heavy',
  horned: 'heavy',
  armored: 'heavy',
  plated: 'heavy',
  sailback: 'heavy',
  croc: 'heavy',
  duckbill: 'steady',
  swimmer: 'steady',
  raptor: 'quick',
  domehead: 'quick',
  flyer: 'dive',
};
/** Time between two attacks of one squad dino, by style (ms). */
export const SQUAD_STYLE_MS: Record<SquadStyle, number> = { heavy: 1600, steady: 1000, quick: 600, dive: 1300 };

export function squadStyle(id: string): SquadStyle {
  const def = DINO_BY_ID.get(id);
  return def ? SQUAD_STYLE_BY_BODY[def.body] : 'steady';
}
/** Milliseconds between this squad dino's attacks. */
export function squadAttackMs(id: string): number {
  return SQUAD_STYLE_MS[squadStyle(id)];
}
/** Damage of one hit by this squad dino (same damage per second for every style). */
export function squadHitDamage(id: string, copies: number): number {
  return Math.max(1, Math.round((squadDinoDamage(id, copies) * squadAttackMs(id)) / SQUAD_ATTACK_MS));
}
export function squadPower(squad: readonly string[], dinos: ReadonlyMap<string, number> | Record<string, number>): number {
  const get = (id: string) => (dinos instanceof Map ? (dinos.get(id) ?? 0) : ((dinos as Record<string, number>)[id] ?? 0));
  return squad.reduce((p, id) => p + dinoPower(id, get(id)), 0);
}

/** A valid squad: up to SQUAD_SIZE distinct owned dino ids. Returns the cleaned list. */
export function cleanSquad(raw: unknown, owns: (id: string) => boolean): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id !== 'string' || !DINO_BY_ID.has(id) || !owns(id) || out.includes(id)) continue;
    out.push(id);
    if (out.length >= SQUAD_SIZE) break;
  }
  return out;
}

/** Knocked-out players respawn after this long. */
export const RESPAWN_MS = 3000;
/** Out of combat (no damage taken or dealt) this long → regenerate REGEN_PER_S of max HP per second. */
export const REGEN_DELAY_MS = 5000;
export const REGEN_PER_S = 0.1;

/** No dino is stolen when the winner's squad power is at least this many times the loser's. */
export const THEFT_POWER_RATIO = 3;
/** Should a PvP knockout steal a dino? (Also false when the loser has no squad.) */
export function theftAllowed(killerSquadPower: number, victimSquadPower: number, victimSquadSize: number): boolean {
  if (victimSquadSize <= 0) return false;
  return killerSquadPower < THEFT_POWER_RATIO * victimSquadPower;
}

/** Vault theft on a plot without borders: share taken, and how long that plot is safe afterwards. */
export const VAULT_THEFT_SHARE = 0.2;
export const VAULT_THEFT_COOLDOWN_MS = 10 * 60_000;
/** Plot owner gets an intruder alert at most this often per intruder. */
export const INTRUDER_ALERT_MS = 60_000;

// ---------------------------------------------------------------------------------------------
// Mobs
// ---------------------------------------------------------------------------------------------

/** Mine monsters: [small, fast, boss] per island. */
export type MonsterKind =
  | 'magma_slime'
  | 'cave_bat'
  | 'lava_golem'
  | 'crystal_beetle'
  | 'vine_creeper'
  | 'amber_golem'
  | 'bog_lurker'
  | 'will_o_wisp'
  | 'mud_titan';
/** 'wild_dino' = a wild dino on an island surface; its stats come from wildDinoDef(species, island). */
export type MobKind = MonsterKind | 'wild_dino';

export interface MobDef {
  kind: MobKind;
  name: string;
  hp: number;
  damage: number;
  attackMs: number;
  /** Blocks per second while chasing. */
  speed: number;
  /** Starts chasing a player within this range (0 = never starts a fight). */
  aggroRange: number;
  /** Gives up and walks home beyond this distance from its spawn point. */
  leashRange: number;
  /** Reach of its attack (centre to centre). */
  reach: number;
  /** Body radius (for hit range and collision). */
  radius: number;
  respawnMs: number;
  boss: boolean;
  /** Cash for the player who lands the killing blow (split among parties in Phase 6). */
  cash: number;
  /** Chance of a fossil piece on a kill, and its rarity odds. */
  fossilChance: number;
  fossilOdds: Partial<Record<Rarity, number>>;
  /** Passive mobs (wild dinos) only ever fight back against whoever hit them. */
  passive: boolean;
  /** How far it strolls from its spawn point while idle. */
  wanderRadius: number;
}

const MONSTER = { passive: false, wanderRadius: 2.5 } as const;

/**
 * Monster strength scales with each island's power gate: next to the Volcano mine, Jungle monsters
 * have about 5x the HP and 4x the damage, Swamp monsters about 15x and 12x. Cash scales 10x / 100x.
 */
export const MOBS: Record<MobKind, MobDef> = {
  // Volcano mine
  magma_slime: {
    kind: 'magma_slime', name: 'Magma Slime', hp: 60, damage: 8, attackMs: 1200, speed: 3, aggroRange: 7,
    leashRange: 14, reach: 1.8, radius: 0.8, respawnMs: 20_000, boss: false, cash: 15,
    fossilChance: 0.06, fossilOdds: { common: 30, uncommon: 45, rare: 22, epic: 3 }, ...MONSTER,
  },
  cave_bat: {
    kind: 'cave_bat', name: 'Cave Bat', hp: 40, damage: 6, attackMs: 800, speed: 6, aggroRange: 9,
    leashRange: 16, reach: 1.6, radius: 0.6, respawnMs: 20_000, boss: false, cash: 25,
    fossilChance: 0.08, fossilOdds: { uncommon: 40, rare: 45, epic: 15 }, ...MONSTER,
  },
  lava_golem: {
    kind: 'lava_golem', name: 'Lava Golem', hp: 4000, damage: 45, attackMs: 2000, speed: 2.2, aggroRange: 12,
    leashRange: 20, reach: 3.2, radius: 2, respawnMs: 5 * 60_000, boss: true, cash: 2000,
    fossilChance: 1, fossilOdds: { epic: 70, legendary: 30 }, ...MONSTER,
  },
  // Jungle mine (Amber Mine)
  crystal_beetle: {
    kind: 'crystal_beetle', name: 'Crystal Beetle', hp: 300, damage: 32, attackMs: 1200, speed: 3.2, aggroRange: 7,
    leashRange: 14, reach: 1.9, radius: 0.9, respawnMs: 25_000, boss: false, cash: 150,
    fossilChance: 0.08, fossilOdds: { uncommon: 30, rare: 50, epic: 20 }, ...MONSTER,
  },
  vine_creeper: {
    kind: 'vine_creeper', name: 'Vine Creeper', hp: 220, damage: 26, attackMs: 900, speed: 5, aggroRange: 9,
    leashRange: 16, reach: 2.4, radius: 0.7, respawnMs: 25_000, boss: false, cash: 250,
    fossilChance: 0.1, fossilOdds: { rare: 55, epic: 35, legendary: 10 }, ...MONSTER,
  },
  amber_golem: {
    kind: 'amber_golem', name: 'Amber Golem', hp: 20_000, damage: 180, attackMs: 2000, speed: 2.2, aggroRange: 12,
    leashRange: 20, reach: 3.4, radius: 2.2, respawnMs: 5 * 60_000, boss: true, cash: 20_000,
    fossilChance: 1, fossilOdds: { epic: 40, legendary: 55, mythic: 10 }, ...MONSTER,
  },
  // Swamp mine (Sunken Mine)
  bog_lurker: {
    kind: 'bog_lurker', name: 'Bog Lurker', hp: 900, damage: 96, attackMs: 1300, speed: 3, aggroRange: 7,
    leashRange: 14, reach: 2, radius: 1, respawnMs: 30_000, boss: false, cash: 1500,
    fossilChance: 0.1, fossilOdds: { rare: 30, epic: 50, legendary: 20 }, ...MONSTER,
  },
  will_o_wisp: {
    kind: 'will_o_wisp', name: "Will-o'-Wisp", hp: 600, damage: 72, attackMs: 800, speed: 6.5, aggroRange: 10,
    leashRange: 18, reach: 1.8, radius: 0.6, respawnMs: 30_000, boss: false, cash: 2500,
    fossilChance: 0.12, fossilOdds: { epic: 55, legendary: 40, mythic: 10 }, ...MONSTER,
  },
  mud_titan: {
    kind: 'mud_titan', name: 'Mud Titan', hp: 60_000, damage: 540, attackMs: 2200, speed: 2, aggroRange: 12,
    leashRange: 20, reach: 3.6, radius: 2.4, respawnMs: 6 * 60_000, boss: true, cash: 200_000,
    fossilChance: 1, fossilOdds: { legendary: 80, mythic: 40 }, ...MONSTER,
  },
  // Template only: a real wild dino uses wildDinoDef(species, island).
  wild_dino: {
    kind: 'wild_dino', name: 'Wild Dino', hp: 120, damage: 5, attackMs: 1500, speed: 4, aggroRange: 0,
    leashRange: 12, reach: 1.8, radius: 0.8, respawnMs: 8 * 60_000, boss: false, cash: 0,
    fossilChance: 0, fossilOdds: {}, passive: true, wanderRadius: WILD_WANDER_RADIUS,
  },
};

export function isMobKind(v: unknown): v is MobKind {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(MOBS, v);
}

export interface MobSpawn {
  /** Stable id, also the mob's MapSchema key. */
  id: string;
  kind: MobKind;
  region: RegionId;
  x: number;
  z: number;
}

/** Every mine shares one layout of monster spots (local coords: x across, z from the entrance). */
const MINE_MOB_SPOTS: readonly { role: 'small' | 'fast' | 'boss'; n: number; x: number; z: number }[] = [
  // Layer 1: small monsters
  { role: 'small', n: 1, x: -8, z: 14 },
  { role: 'small', n: 2, x: 7, z: 18 },
  { role: 'small', n: 3, x: 0, z: 27 },
  { role: 'small', n: 4, x: -14, z: 25 },
  { role: 'small', n: 5, x: 13, z: 35 },
  // Layer 2: fast monsters and small ones
  { role: 'fast', n: 1, x: -10, z: 47 },
  { role: 'fast', n: 2, x: 9, z: 55 },
  { role: 'fast', n: 3, x: 1, z: 66 },
  { role: 'small', n: 6, x: -13, z: 62 },
  { role: 'small', n: 7, x: 12, z: 70 },
  // Boss chamber
  { role: 'boss', n: 0, x: 0, z: 100 },
];

/** Monsters of each island's mine, with the short names used in spawn ids (vm_slime_1, jm_golem...). */
export const MINE_MONSTERS: Record<IslandId, { prefix: string; small: [MonsterKind, string]; fast: [MonsterKind, string]; boss: [MonsterKind, string] }> = {
  volcano: { prefix: 'vm', small: ['magma_slime', 'slime'], fast: ['cave_bat', 'bat'], boss: ['lava_golem', 'golem'] },
  jungle: { prefix: 'jm', small: ['crystal_beetle', 'beetle'], fast: ['vine_creeper', 'creeper'], boss: ['amber_golem', 'golem'] },
  swamp: { prefix: 'sm', small: ['bog_lurker', 'lurker'], fast: ['will_o_wisp', 'wisp'], boss: ['mud_titan', 'titan'] },
};

function mineSpawns(island: IslandId): MobSpawn[] {
  const o = MINE_ORIGINS[island];
  const set = MINE_MONSTERS[island];
  const region = ISLAND_REGIONS[island].mine;
  return MINE_MOB_SPOTS.map((s) => {
    const [kind, short] = set[s.role];
    const id = s.role === 'boss' ? `${set.prefix}_${short}` : `${set.prefix}_${short}_${s.n}`;
    return { id, kind, region, x: o.x + s.x, z: o.z + s.z };
  });
}

/** One mob lives at each spawn point and comes back respawnMs after it is killed. */
export const MOB_SPAWNS: readonly MobSpawn[] = [...mineSpawns('volcano'), ...mineSpawns('jungle'), ...mineSpawns('swamp')];

// ---------------------------------------------------------------------------------------------
// Wild dinos (Phase 5): one lives at each WILD_SPAWNS point. They never start a fight; hit one and
// it fights back. Beat it and it is yours (it goes to whoever dealt it the most damage). A new
// random species from that island's pool appears at the spot WILD_RESPAWN_MS later.
// ---------------------------------------------------------------------------------------------

/** Rarity odds (weights) of the wild dinos on each island. */
export const WILD_TIER_ODDS: Record<IslandId, Partial<Record<Rarity, number>>> = {
  volcano: { common: 70, uncommon: 30 },
  jungle: { uncommon: 45, rare: 40, epic: 15 },
  swamp: { rare: 45, epic: 40, legendary: 15 },
};
/** A tamed wild dino's spot refills after this long. */
export const WILD_RESPAWN_MS: Record<IslandId, number> = {
  volcano: 8 * 60_000,
  jungle: 10 * 60_000,
  swamp: 12 * 60_000,
};
/** Wild dino HP and damage multipliers per island (stronger islands, tougher dinos). */
export const WILD_ISLAND_SCALE: Record<IslandId, { hp: number; damage: number }> = {
  volcano: { hp: 1, damage: 1 },
  jungle: { hp: 4.5, damage: 1.4 },
  swamp: { hp: 8.5, damage: 2.2 },
};
/** Body radius of each model at scale 1 (hit range and collision of wild dinos). */
const BODY_RADIUS: Record<BodyType, number> = {
  hunter: 0.9, raptor: 0.55, longneck: 1.1, horned: 1, armored: 1, plated: 1, duckbill: 0.9,
  domehead: 0.65, sailback: 1, flyer: 0.7, swimmer: 0.9, croc: 0.9,
};
const BODY_SPEED: Record<BodyType, number> = {
  hunter: 4.5, raptor: 6, longneck: 3, horned: 4, armored: 3, plated: 3.5, duckbill: 4,
  domehead: 5, sailback: 4, flyer: 6, swimmer: 4, croc: 4,
};
/** Already at max level when you tame it: you get this many fossil pieces' worth of bone dust. */
export const TAME_MAXED_DUST_PIECES = 3;

/** Stats of the wild `species` living on `island`. */
export function wildDinoDef(species: string, island: IslandId): MobDef {
  const d: DinoDef | undefined = DINO_BY_ID.get(species);
  const p = d ? d.basePower : 10;
  const scale = WILD_ISLAND_SCALE[island];
  const radius = Math.max(0.5, Math.min(2.4, (d ? BODY_RADIUS[d.body] : 0.8) * Math.sqrt(d ? d.scale : 1)));
  return {
    ...MOBS.wild_dino,
    name: `Wild ${d ? d.name : 'Dino'}`,
    hp: Math.round((40 + 25 * Math.sqrt(p)) * scale.hp),
    damage: Math.round((3 + 0.6 * Math.sqrt(p)) * scale.damage),
    speed: d ? BODY_SPEED[d.body] : 4,
    radius,
    reach: radius + 1,
    respawnMs: WILD_RESPAWN_MS[island],
  };
}

/** Species that can appear wild on `island` at `rarity`: that island's own species (all islands' if it has none). */
export function wildPool(island: IslandId, rarity: Rarity): readonly DinoDef[] {
  return WILD_POOLS[island][rarity];
}
const WILD_POOLS = {} as Record<IslandId, Record<Rarity, DinoDef[]>>;
for (const island of ['volcano', 'jungle', 'swamp'] as const) {
  const byRarity = {} as Record<Rarity, DinoDef[]>;
  for (const r of RARITIES) {
    const home = DINOS.filter((d) => d.rarity === r && d.home === island);
    byRarity[r] = home.length > 0 ? home : DINOS.filter((d) => d.rarity === r);
  }
  WILD_POOLS[island] = byRarity;
}

/** Pick the species for a wild spot on `island`. `rand` returns [0, 1). */
export function rollWildSpecies(island: IslandId, rand: () => number): string {
  const odds = WILD_TIER_ODDS[island];
  const entries = RARITIES.filter((r) => (odds[r] ?? 0) > 0);
  const total = entries.reduce((s, r) => s + (odds[r] ?? 0), 0);
  let x = rand() * total;
  let rarity: Rarity = entries[0]!;
  for (const r of entries) {
    const w = odds[r] ?? 0;
    if (x < w) {
      rarity = r;
      break;
    }
    x -= w;
  }
  const pool = wildPool(island, rarity);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))]!.id;
}

/** Who tames a beaten wild dino: the top damager; a tie goes to the one who landed the last hit. */
export function tamerOf(damageBy: ReadonlyMap<string, number>, lastHitBy: string): string {
  let best = lastHitBy;
  let bestDamage = damageBy.get(lastHitBy) ?? 0;
  for (const [id, dmg] of damageBy) {
    if (dmg > bestDamage) {
      best = id;
      bestDamage = dmg;
    }
  }
  return best;
}

/** The island a region belongs to (wild dinos use their island's scale). */
export function islandOfRegion(region: RegionId): IslandId {
  return REGIONS[region].island;
}
