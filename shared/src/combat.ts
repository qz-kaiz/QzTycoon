/**
 * Combat v1 (Phase 4): player strength from squad power, pickaxe combat, squad dinos, mobs,
 * knockouts and dino theft. Every tunable number lives here; both sides use these helpers.
 */
import type { Rarity } from './dinos';
import { DINO_BY_ID, dinoPower } from './dinos';
import type { RegionId } from './world';
import { MINE_ORIGIN } from './world';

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

/** Squad dinos attack your current target every SQUAD_ATTACK_MS when it is within SQUAD_RANGE. */
export const SQUAD_ATTACK_MS = 1000;
export const SQUAD_RANGE = 8;
/** Damage one squad dino deals per squad attack: 1.5 × sqrt(its power). */
export function squadDinoDamage(id: string, copies: number): number {
  return Math.round(1.5 * Math.sqrt(dinoPower(id, copies)));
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

export type MobKind = 'magma_slime' | 'cave_bat' | 'lava_golem';

export interface MobDef {
  kind: MobKind;
  name: string;
  hp: number;
  damage: number;
  attackMs: number;
  /** Blocks per second while chasing. */
  speed: number;
  /** Starts chasing a player within this range. */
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
}

export const MOBS: Record<MobKind, MobDef> = {
  magma_slime: {
    kind: 'magma_slime', name: 'Magma Slime', hp: 60, damage: 8, attackMs: 1200, speed: 3, aggroRange: 7,
    leashRange: 14, reach: 1.8, radius: 0.8, respawnMs: 20_000, boss: false, cash: 15,
    fossilChance: 0.06, fossilOdds: { common: 30, uncommon: 45, rare: 22, epic: 3 },
  },
  cave_bat: {
    kind: 'cave_bat', name: 'Cave Bat', hp: 40, damage: 6, attackMs: 800, speed: 6, aggroRange: 9,
    leashRange: 16, reach: 1.6, radius: 0.6, respawnMs: 20_000, boss: false, cash: 25,
    fossilChance: 0.08, fossilOdds: { uncommon: 40, rare: 45, epic: 15 },
  },
  lava_golem: {
    kind: 'lava_golem', name: 'Lava Golem', hp: 4000, damage: 45, attackMs: 2000, speed: 2.2, aggroRange: 12,
    leashRange: 20, reach: 3.2, radius: 2, respawnMs: 5 * 60_000, boss: true, cash: 2000,
    fossilChance: 1, fossilOdds: { epic: 70, legendary: 30 },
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

const m = (id: string, kind: MobKind, x: number, z: number): MobSpawn => ({
  id, kind, region: 'volcano_mine', x: MINE_ORIGIN.x + x, z: MINE_ORIGIN.z + z,
});

/** One mob lives at each spawn point and comes back respawnMs after it is killed. */
export const MOB_SPAWNS: readonly MobSpawn[] = [
  // Layer 1: slimes
  m('vm_slime_1', 'magma_slime', -8, 14),
  m('vm_slime_2', 'magma_slime', 7, 18),
  m('vm_slime_3', 'magma_slime', 0, 27),
  m('vm_slime_4', 'magma_slime', -14, 25),
  m('vm_slime_5', 'magma_slime', 13, 35),
  // Layer 2: bats and slimes
  m('vm_bat_1', 'cave_bat', -10, 47),
  m('vm_bat_2', 'cave_bat', 9, 55),
  m('vm_bat_3', 'cave_bat', 1, 66),
  m('vm_slime_6', 'magma_slime', -13, 62),
  m('vm_slime_7', 'magma_slime', 12, 70),
  // Boss chamber
  m('vm_golem', 'lava_golem', 0, 100),
];
