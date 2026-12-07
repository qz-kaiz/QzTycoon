/**
 * Weapons, lava bombs and riding rules, free of Colyseus and of the clock. The room wires these to
 * messages and state.
 */
import {
  BOMB_COOLDOWN_MS,
  BOMB_MAX,
  BOMB_PRICE,
  BOMB_RADIUS,
  BOMB_RANGE,
  BUTTON_RANGE,
  PLAYER_RADIUS,
  PLOT_SLOTS,
  collideRegion,
  bombsAffordable,
  isWeaponId,
  mountRefusal,
  ownedWeapons,
  plotLocalToWorld,
  type NoticeCode,
  type RegionId,
  type WeaponId,
} from '@qztycoon/shared';
import { ATTACK_JITTER_MS, ATTACK_RANGE_SLACK } from './combat.js';

/** The weapon a player may actually hold: `weapon` if their upgrades still give it, else the pickaxe. */
export function validWeapon(weapon: string, owned: Iterable<string>): WeaponId {
  return isWeaponId(weapon) && ownedWeapons([...owned]).includes(weapon) ? weapon : 'pickaxe';
}

export type EquipResult = { ok: true; weapon: WeaponId } | { ok: false; code: NoticeCode | 'ignore' };

export function checkEquip(raw: unknown, owned: Iterable<string>): EquipResult {
  if (typeof raw !== 'string' || !isWeaponId(raw)) return { ok: false, code: 'ignore' };
  if (!ownedWeapons([...owned]).includes(raw)) return { ok: false, code: 'weapon_not_owned' };
  return { ok: true, weapon: raw };
}

export interface BombBuyInput {
  /** Raw count from the client. */
  count: unknown;
  owned: readonly string[];
  bombs: number;
  cash: number;
  /** Player position and the plot index (or -1). */
  x: number;
  z: number;
  plot: number;
}

export type BombBuyResult = { ok: true; n: number; cost: number } | { ok: false; code: NoticeCode | 'ignore' };

export function checkBuyBombs(i: BombBuyInput): BombBuyResult {
  if (typeof i.count !== 'number' || !Number.isFinite(i.count) || i.count < 1) return { ok: false, code: 'ignore' };
  if (i.plot < 0) return { ok: false, code: 'need_plot' };
  const slot = PLOT_SLOTS.weapon_rack!;
  const w = plotLocalToWorld(i.plot, slot.x, slot.z);
  if (Math.hypot(i.x - w.x, i.z - w.z) > BUTTON_RANGE) return { ok: false, code: 'station_too_far' };
  if (!ownedWeapons(i.owned).includes('hammer')) return { ok: false, code: 'bombs_locked' };
  const n = bombsAffordable(i.count, i.bombs, i.cash);
  if (n <= 0) return { ok: false, code: i.bombs >= BOMB_MAX ? 'bombs_full' : 'bombs_too_poor' };
  return { ok: true, n, cost: n * BOMB_PRICE };
}

export interface ThrowInput {
  x: unknown;
  z: unknown;
  region: RegionId;
  px: number;
  pz: number;
  ko: boolean;
  bombs: number;
  now: number;
  lastBombAt: number;
}

export type ThrowResult = { ok: true; x: number; z: number } | { ok: false; code: NoticeCode | 'ignore' };

export function checkThrow(i: ThrowInput): ThrowResult {
  if (i.ko || typeof i.x !== 'number' || typeof i.z !== 'number' || !Number.isFinite(i.x) || !Number.isFinite(i.z)) {
    return { ok: false, code: 'ignore' };
  }
  if (i.bombs <= 0) return { ok: false, code: 'bomb_none' };
  if (i.now - i.lastBombAt < BOMB_COOLDOWN_MS - ATTACK_JITTER_MS) return { ok: false, code: 'ignore' };
  if (Math.hypot(i.x - i.px, i.z - i.pz) > BOMB_RANGE + ATTACK_RANGE_SLACK) return { ok: false, code: 'bomb_too_far' };
  const land = collideRegion(i.region, i.x, i.z);
  return { ok: true, x: land.x, z: land.z };
}

/** Is a body of `radius` at (x, z) caught by a bomb that landed at (bx, bz)? */
export function inBlast(bx: number, bz: number, x: number, z: number, radius: number): boolean {
  return Math.hypot(x - bx, z - bz) <= BOMB_RADIUS + radius;
}
export const PLAYER_BLAST_RADIUS = PLAYER_RADIUS;

export type MountResult = { ok: true; id: string } | { ok: false; code: NoticeCode | 'ignore' };

const MOUNT_CODES: Record<NonNullable<ReturnType<typeof mountRefusal>>, NoticeCode | 'ignore'> = {
  unknown: 'ignore',
  not_owned: 'mount_not_owned',
  too_small: 'mount_too_small',
  no_saddles: 'mount_no_saddles',
  not_here: 'mount_not_here',
};

/** `id === ''` is handled by the caller (get off). */
export function checkMount(id: unknown, copies: number, saddles: boolean, onSurface: boolean): MountResult {
  if (typeof id !== 'string' || id.length > 64) return { ok: false, code: 'ignore' };
  const refusal = mountRefusal(id, copies, saddles, onSurface);
  return refusal ? { ok: false, code: MOUNT_CODES[refusal] } : { ok: true, id };
}
