/**
 * Pure movement validation (no Colyseus imports) so it can move to shared/src/logic.ts later.
 *
 * Speed is enforced with a distance budget (token bucket): the budget refills at
 * PLAYER_WALK_SPEED * SPEED_TOLERANCE blocks per second up to a small cap, and every accepted move
 * spends the horizontal distance it covers. This tolerates network jitter and bursts, but a client
 * cannot beat the speed limit by sending many tiny messages or by idling then teleporting.
 */
import {
  isFiniteNumber,
  isWalkable,
  type RegionId,
  JUMP_HEIGHT_TOLERANCE,
  JUMP_MAX_HEIGHT,
  PLAYER_WALK_SPEED,
  SPEED_TOLERANCE,
  type MoveMessage,
} from '@qztycoon/shared';

/** The island is flat for now, so a player can be at most one jump above the ground. */
export const MAX_Y = JUMP_MAX_HEIGHT + JUMP_HEIGHT_TOLERANCE;
export const MIN_Y = 0;
/** Max speed the server accepts (blocks/second). */
export const MAX_SPEED = PLAYER_WALK_SPEED * SPEED_TOLERANCE;
/** Largest distance budget that can be banked (seconds of max-speed travel). */
export const BUDGET_SECONDS = 0.5;
export const MAX_BUDGET = MAX_SPEED * BUDGET_SECONDS;
/** Ignore elapsed time beyond this when refilling (seconds). */
const MAX_REFILL_SECONDS = BUDGET_SECONDS;
/** Distance slack for float32 rounding of positions. */
const EPSILON = 0.05;

export interface MotionState {
  x: number;
  y: number;
  z: number;
  rotY: number;
  /** Remaining horizontal distance the player may cover right now (blocks). */
  budget: number;
  /** Timestamp (ms) the budget was last refilled. */
  lastMoveAt: number;
}

export type MoveResult =
  | { ok: true; x: number; y: number; z: number; rotY: number }
  | { ok: false; reason: 'invalid' | 'too_fast' | 'too_high' | 'blocked' };

export function createMotion(x: number, y: number, z: number, rotY: number, now: number): MotionState {
  return { x, y, z, rotY, budget: MAX_BUDGET, lastMoveAt: now };
}

/** Parse an untrusted payload into a sanitized MoveMessage, or null. */
export function parseMove(raw: unknown): MoveMessage | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const m = raw as Record<string, unknown>;
  const { x, y, z, rotY } = m;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(z) || !isFiniteNumber(rotY)) {
    return null;
  }
  return { x, y, z, rotY };
}

/** Wrap an angle into [-PI, PI]. */
export function normalizeAngle(a: number): number {
  const twoPi = Math.PI * 2;
  let r = a % twoPi;
  if (r > Math.PI) r -= twoPi;
  else if (r < -Math.PI) r += twoPi;
  return r;
}

/**
 * Validate a move against the player's motion state. On success the state is updated in place
 * (position, rotation, budget). On failure the state is left untouched except for the budget refill.
 */
export function applyMove(
  state: MotionState,
  raw: unknown,
  now: number,
  region: RegionId = 'volcano',
  /** Extra position veto (plot borders). */
  vetoed?: (x: number, z: number) => boolean,
  /** Speed multiplier (riding a dino: MOUNT_SPEED_MULT). */
  speedMult = 1,
): MoveResult {
  const dtSec = Math.min(Math.max(now - state.lastMoveAt, 0) / 1000, MAX_REFILL_SECONDS);
  state.budget = Math.min(MAX_BUDGET * speedMult, state.budget + dtSec * MAX_SPEED * speedMult);
  state.lastMoveAt = now;

  const move = parseMove(raw);
  if (!move) return { ok: false, reason: 'invalid' };

  const { x, z } = move;
  if (move.y > MAX_Y) return { ok: false, reason: 'too_high' };
  // Walls, pillars, the volcano and the region edge (small tolerance so resting on an edge is fine).
  if (!isWalkable(region, x, z, 0.05)) return { ok: false, reason: 'blocked' };
  if (vetoed?.(x, z)) return { ok: false, reason: 'blocked' };
  const y = Math.max(MIN_Y, move.y);
  const dist = Math.hypot(x - state.x, z - state.z);
  if (dist > state.budget + EPSILON) return { ok: false, reason: 'too_fast' };

  state.budget = Math.max(0, state.budget - dist);
  state.x = x;
  state.y = y;
  state.z = z;
  state.rotY = normalizeAngle(move.rotY);
  return { ok: true, x, y, z, rotY: state.rotY };
}

/** Fixed-window per-client message limiter (pure; time injected). */
export class RateLimiter {
  private windowStart = 0;
  private count = 0;
  constructor(
    private readonly maxPerWindow: number,
    private readonly windowMs = 1000,
  ) {}

  /** Returns true if the message is allowed. */
  allow(now: number): boolean {
    if (now - this.windowStart >= this.windowMs) {
      this.windowStart = now;
      this.count = 0;
    }
    this.count += 1;
    return this.count <= this.maxPerWindow;
  }
}

/** Evenly spaced spawn slot on a ring of `radius` around the origin; y = 0. */
export function spawnPosition(slot: number, slots: number, radius: number) {
  const angle = (slot / slots) * Math.PI * 2;
  return { x: Math.cos(angle) * radius, y: 0, z: Math.sin(angle) * radius };
}
