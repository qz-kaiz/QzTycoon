import {
  BOMB_COOLDOWN_MS,
  BOMB_MAX,
  BOMB_PRICE,
  BOMB_RANGE,
  MOUNT_SPEED_MULT,
  PLAYER_WALK_SPEED,
  WEAPONS,
  WEAPON_IDS,
  bombsAffordable,
  canRide,
  dinoPower,
  formatCash,
  isWeaponId,
  lineOfSight,
  type BodyType,
  type RegionId,
  type WeaponId,
} from '@qztycoon/shared';
import type { HitCandidate } from './combat';

// ---------------------------------------------------------------------------------------------
// Weapon bar
// ---------------------------------------------------------------------------------------------

export type SlotState = 'equipped' | 'owned' | 'locked';

export interface WeaponSlot {
  id: WeaponId;
  key: string;
  name: string;
  icon: string;
  state: SlotState;
  /** Tooltip / hint line. */
  hint: string;
}

export const WEAPON_ICONS: Record<WeaponId, string> = { pickaxe: '⛏️', hammer: '🔨', crossbow: '🏹' };

/** The three weapon slots (keys 1..3) with their state for the bar. */
export function weaponSlots(owned: readonly string[], equipped: string): WeaponSlot[] {
  const eq: WeaponId = isWeaponId(equipped) ? equipped : 'pickaxe';
  return WEAPON_IDS.map((id, i) => {
    const has = id === 'pickaxe' || owned.includes(id);
    const state: SlotState = !has ? 'locked' : id === eq ? 'equipped' : 'owned';
    return {
      id,
      key: String(i + 1),
      name: WEAPONS[id].name,
      icon: WEAPON_ICONS[id],
      state,
      hint: has ? `${WEAPONS[id].name} (${i + 1})` : 'Buy at your weapon rack',
    };
  });
}

/** Weapon the key `1`..`3` asks for, if you own it (otherwise null and the caller shows the hint). */
export function weaponForKey(key: string): WeaponId | null {
  const i = Number(key) - 1;
  return Number.isInteger(i) && i >= 0 && i < WEAPON_IDS.length ? WEAPON_IDS[i]! : null;
}

export interface BombSlot {
  count: number;
  /** Can start aiming (carrying bombs). */
  usable: boolean;
  hint: string;
}
export function bombSlot(bombs: number, warHammerOwned: boolean): BombSlot {
  if (bombs > 0) return { count: bombs, usable: true, hint: 'Lava bomb (G): aim, then click to throw' };
  if (!warHammerOwned) return { count: 0, usable: false, hint: 'Buy the War Hammer to forge lava bombs' };
  return { count: 0, usable: false, hint: 'Forge lava bombs at your weapon rack' };
}

// ---------------------------------------------------------------------------------------------
// Attacks
// ---------------------------------------------------------------------------------------------

export type WeaponAttack =
  | { action: 'attack'; target: string }
  | { action: 'too_far' }
  | { action: 'blocked'; target: string }
  | { action: 'cooldown' }
  | { action: 'none' };

/**
 * What a press or hold should do with `weapon` against the picked target: swing (send ATTACK),
 * walk closer, show the crossbow's "blocked" marker, or wait for the cooldown.
 */
export function decideWeaponAttack(
  weapon: WeaponId,
  hit: HitCandidate | null,
  me: { x: number; z: number; region: RegionId },
  now: number,
  lastAt: number,
): WeaponAttack {
  if (!hit) return { action: 'none' };
  const def = WEAPONS[weapon];
  if (Math.hypot(hit.x - me.x, hit.z - me.z) > def.range + hit.radius) return { action: 'too_far' };
  if (def.ranged && !lineOfSight(me.region, me.x, me.z, hit.x, hit.z)) return { action: 'blocked', target: hit.id };
  if (now - lastAt < def.cooldownMs) return { action: 'cooldown' };
  return { action: 'attack', target: hit.id };
}

/** How long one swing animation lasts (seconds): the hammer is slow, the crossbow quick. */
export function swingSeconds(weapon: WeaponId): number {
  return weapon === 'hammer' ? 0.75 : weapon === 'crossbow' ? 0.3 : 0.32;
}

// ---------------------------------------------------------------------------------------------
// Lava bombs
// ---------------------------------------------------------------------------------------------

export interface Reticle {
  x: number;
  z: number;
  /** Within BOMB_RANGE of the thrower (red when false). */
  valid: boolean;
  dist: number;
}

/** The aiming spot under the mouse: the point itself plus whether it is in throwing range. */
export function bombReticle(meX: number, meZ: number, targetX: number, targetZ: number, range = BOMB_RANGE): Reticle {
  const dist = Math.hypot(targetX - meX, targetZ - meZ);
  return { x: targetX, z: targetZ, valid: dist <= range, dist };
}

/** The point pulled back to the edge of the throwing range (for the reticle ring when out of range). */
export function clampToRange(meX: number, meZ: number, x: number, z: number, range = BOMB_RANGE): { x: number; z: number } {
  const d = Math.hypot(x - meX, z - meZ);
  if (d <= range || d === 0) return { x, z };
  const k = range / d;
  return { x: meX + (x - meX) * k, z: meZ + (z - meZ) * k };
}

export type BombThrow = { ok: true } | { ok: false; reason: 'none' | 'too_far' | 'cooldown' };
export function canThrowBomb(bombs: number, r: Reticle, now: number, lastAt: number): BombThrow {
  if (bombs <= 0) return { ok: false, reason: 'none' };
  if (!r.valid) return { ok: false, reason: 'too_far' };
  if (now - lastAt < BOMB_COOLDOWN_MS) return { ok: false, reason: 'cooldown' };
  return { ok: true };
}

export interface BombButtonView {
  state: 'ready' | 'locked';
  label: string;
  title: string;
  body: string;
  action: string;
  /** How many one click buys (1) and one shift-click buys. */
  one: number;
  many: number;
}

/** The "Forge lava bomb" hover button at the weapon rack. */
export function bombButtonView(hammerOwned: boolean, carried: number, cash: number): BombButtonView {
  const title = `Forge lava bomb  ${formatCash(BOMB_PRICE)}`;
  const base = `Splash damage where it lands. You carry ${carried} / ${BOMB_MAX}.`;
  const many = bombsAffordable(BOMB_MAX, carried, cash);
  const one = bombsAffordable(1, carried, cash);
  const mk = (state: 'ready' | 'locked', action: string, body = base): BombButtonView => ({ state, label: formatCash(BOMB_PRICE), title, body, action, one, many });
  if (!hammerOwned) return mk('locked', 'Buy the War Hammer first');
  if (carried >= BOMB_MAX) return mk('locked', `Full: you carry ${BOMB_MAX}`);
  if (cash < BOMB_PRICE) return mk('locked', `Need ${formatCash(BOMB_PRICE - cash)} more`);
  return mk('ready', many > 1 ? `Click for 1, Shift-click for ${many}` : 'Click or press E to forge one');
}

// ---------------------------------------------------------------------------------------------
// Riding
// ---------------------------------------------------------------------------------------------

export type RideState = 'none' | 'hint' | 'ride' | 'riding' | 'blocked';

/**
 * State of the "Ride" button of one dino in the Squad panel / Dino-dex: nothing for dinos too small
 * to ride, a hint without a Saddle Workshop, "ride" / "riding", or disabled where you can't (mines).
 */
export function rideButtonState(id: string, copies: number, saddles: boolean, onSurface: boolean, mount: string): RideState {
  if (copies <= 0 || !canRide(id)) return 'none';
  if (!saddles) return 'hint';
  if (mount === id) return 'riding';
  return onSurface ? 'ride' : 'blocked';
}

export const RIDE_HINT = 'Build a Saddle Workshop on your plot to ride';

/** The mount R picks: the last one you chose if still rideable, else your strongest rideable dino. */
export function pickMount(dinos: Record<string, number>, last: string): string {
  if (last && (dinos[last] ?? 0) > 0 && canRide(last)) return last;
  let best = '';
  let bestPower = -1;
  for (const [id, copies] of Object.entries(dinos)) {
    if (copies <= 0 || !canRide(id)) continue;
    const p = dinoPower(id, copies);
    if (p > bestPower || (p === bestPower && id < best)) {
      best = id;
      bestPower = p;
    }
  }
  return best;
}

/** Walking speed (blocks/s) on foot or mounted. */
export function moveSpeed(mounted: boolean): number {
  return PLAYER_WALK_SPEED * (mounted ? MOUNT_SPEED_MULT : 1);
}

/** The squad without the dino you are sitting on (it would otherwise walk beside you too). */
export function squadWithoutMount(squad: readonly string[], mount: string): string[] {
  return mount ? squad.filter((id) => id !== mount) : [...squad];
}

export interface TorsoBox {
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * Where the saddle sits on a dino, relative to the rig's root: height above the ground and offset
 * toward the head. `torso` is the body box in model units, `lift` the rig's body lift (ground fix
 * plus hover), `scale` the world scale of the rig. Each body type seats a little differently: the
 * long-necks have a high, level back; the hunters a sloping one, so the rider sits forward of centre.
 */
export function seatOffset(body: BodyType, torso: TorsoBox, lift: number, scale: number): { y: number; z: number } {
  const tune = SEAT_TUNING[body] ?? DEFAULT_SEAT;
  const len = torso.maxZ - torso.minZ;
  const h = torso.maxY - torso.minY;
  return {
    y: (lift + torso.minY + h * tune.top) * scale,
    z: ((torso.minZ + torso.maxZ) / 2 + len * tune.fwd) * scale,
  };
}
const DEFAULT_SEAT = { top: 0.85, fwd: 0 };
/** `top`: fraction of the torso height where the seat sits; `fwd`: shift along the body (fraction of its length). */
export const SEAT_TUNING: Partial<Record<BodyType, { top: number; fwd: number }>> = {
  hunter: { top: 0.8, fwd: -0.02 },
  longneck: { top: 0.92, fwd: -0.04 },
  horned: { top: 0.9, fwd: -0.02 },
  armored: { top: 0.95, fwd: 0 },
  plated: { top: 0.9, fwd: 0 },
  duckbill: { top: 0.85, fwd: -0.04 },
  sailback: { top: 0.8, fwd: -0.04 },
  croc: { top: 0.95, fwd: 0 },
};

// ---------------------------------------------------------------------------------------------
// Notices
// ---------------------------------------------------------------------------------------------

const WEAPON_REFUSALS = new Set<string>([
  'weapon_not_owned',
  'target_blocked',
  'bomb_none',
  'bomb_too_far',
  'bombs_locked',
  'bombs_full',
  'bombs_too_poor',
  'mount_not_owned',
  'mount_too_small',
  'mount_no_saddles',
  'mount_not_here',
]);
/** Phase 5 wave 2 notice codes that are refusals (shown red). */
export function isWeaponRefusal(code: string): boolean {
  return WEAPON_REFUSALS.has(code);
}
