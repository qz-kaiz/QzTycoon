import { NAME_MAX, NAME_MIN, NAME_PATTERN, WORLD_HALF_SIZE } from './constants';

/** Clamp a horizontal coordinate to the island bounds. */
export function clampToWorld(v: number): number {
  return Math.max(-WORLD_HALF_SIZE, Math.min(WORLD_HALF_SIZE, v));
}

/** True if a display name satisfies the shared name rules. */
export function isValidName(name: string): boolean {
  return name.length >= NAME_MIN && name.length <= NAME_MAX && NAME_PATTERN.test(name);
}

/** Validate an untrusted value as a finite number. */
export function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}
