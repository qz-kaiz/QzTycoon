/**
 * Eruptions (Phase 6). The volcano erupts on a fixed wall-clock schedule, so every room, server
 * restart and client agrees: each ERUPTION_INTERVAL_MS cycle is calm, then a 60-second rumble warning,
 * then the Crater Depths stay open for 3 minutes, and the crater seals as the next cycle begins.
 * During the open phase lava bombs rain on Volcano Island. The rain is a deterministic show: every
 * client computes the same drops from the cycle number, and a drop only pushes the local player.
 */
import { VOLCANO_RADIUS, WORLD_RADIUS } from './constants';
import { seededRandom } from './dinos';

export const ERUPTION_INTERVAL_MS = 20 * 60_000;
export const ERUPTION_WARNING_MS = 60_000;
export const ERUPTION_OPEN_MS = 3 * 60_000;

export type EruptionPhase = 'calm' | 'warning' | 'open';
export const ERUPTION_PHASES: readonly EruptionPhase[] = ['calm', 'warning', 'open'];
export function isEruptionPhase(v: unknown): v is EruptionPhase {
  return typeof v === 'string' && (ERUPTION_PHASES as readonly string[]).includes(v);
}

/** Time into a cycle (ms) when each phase begins. */
const PHASE_START: Record<EruptionPhase, number> = {
  calm: 0,
  warning: ERUPTION_INTERVAL_MS - ERUPTION_OPEN_MS - ERUPTION_WARNING_MS,
  open: ERUPTION_INTERVAL_MS - ERUPTION_OPEN_MS,
};
const PHASE_END: Record<EruptionPhase, number> = {
  calm: PHASE_START.warning,
  warning: PHASE_START.open,
  open: ERUPTION_INTERVAL_MS,
};

export interface EruptionStatus {
  phase: EruptionPhase;
  /** Cycle number (seeds the lava rain). */
  cycle: number;
  /** Ms since this phase began. */
  elapsedMs: number;
  /** Ms until this phase ends. */
  endsInMs: number;
}

/** The eruption phase at wall-clock time `nowMs` (epoch ms, plus any test offset). */
export function eruptionAt(nowMs: number): EruptionStatus {
  const cycle = Math.floor(nowMs / ERUPTION_INTERVAL_MS);
  const t = nowMs - cycle * ERUPTION_INTERVAL_MS;
  const phase: EruptionPhase = t < PHASE_START.warning ? 'calm' : t < PHASE_START.open ? 'warning' : 'open';
  return { phase, cycle, elapsedMs: t - PHASE_START[phase], endsInMs: PHASE_END[phase] - t };
}

/**
 * The offset to add to `nowMs` so that `phase` begins exactly now (tests and the playtest server
 * use it to jump to a warning or an open crater).
 */
export function eruptionOffsetFor(phase: EruptionPhase, nowMs: number): number {
  const cycle = Math.floor(nowMs / ERUPTION_INTERVAL_MS);
  return cycle * ERUPTION_INTERVAL_MS + PHASE_START[phase] - nowMs;
}

// ---------------------------------------------------------------------------------------------
// Lava rain on Volcano Island while the crater is open (cosmetic + a small push)
// ---------------------------------------------------------------------------------------------

/** Lava bombs landing per second over the island. */
export const LAVA_RAIN_PER_S = 3;
export const LAVA_RAIN_COUNT = Math.floor((ERUPTION_OPEN_MS / 1000) * LAVA_RAIN_PER_S);
/** Flight time from the crater to the ground (start the arc this long before landAt). */
export const LAVA_RAIN_FALL_MS = 1500;
/** A landing drop pushes the local player if they stand within this radius... */
export const LAVA_RAIN_RADIUS = 2.5;
/** ...this far away from it, as a slide over LAVA_RAIN_PUSH_MS with walking paused (stays under the server speed limit). */
export const LAVA_RAIN_PUSH = 2.5;
export const LAVA_RAIN_PUSH_MS = 450;

export interface LavaDrop {
  i: number;
  /** Landing point (Volcano Island world coords). */
  x: number;
  z: number;
  /** Ms after the crater opened when it lands. */
  landAt: number;
}

function dropSeed(cycle: number, i: number): number {
  return (Math.imul(cycle ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 1, 0xc2b2ae35)) >>> 0;
}

/** Drop `i` (0..LAVA_RAIN_COUNT-1) of eruption `cycle`. Lands more often near the volcano. */
export function lavaRainDrop(cycle: number, i: number): LavaDrop {
  const rand = seededRandom(dropSeed(cycle, i));
  const a = rand() * Math.PI * 2;
  const u = rand();
  const inner = VOLCANO_RADIUS + 2;
  const r = inner + (WORLD_RADIUS - 2 - inner) * u * u;
  const landAt = ((i + rand()) / LAVA_RAIN_PER_S) * 1000;
  return { i, x: Math.cos(a) * r, z: Math.sin(a) * r, landAt };
}

/** Drops of eruption `cycle` landing in [fromMs, toMs) after the crater opened. */
export function lavaDropsBetween(cycle: number, fromMs: number, toMs: number): LavaDrop[] {
  const out: LavaDrop[] = [];
  if (toMs <= fromMs) return out;
  const first = Math.max(0, Math.floor((fromMs / 1000) * LAVA_RAIN_PER_S) - 1);
  const last = Math.min(LAVA_RAIN_COUNT - 1, Math.ceil((toMs / 1000) * LAVA_RAIN_PER_S));
  for (let i = first; i <= last; i++) {
    const d = lavaRainDrop(cycle, i);
    if (d.landAt >= fromMs && d.landAt < toMs) out.push(d);
  }
  return out;
}

/** Where a drop landing at (dx, dz) pushes a player standing at (px, pz), or null if out of reach. */
export function lavaPush(px: number, pz: number, dx: number, dz: number): { x: number; z: number } | null {
  const ox = px - dx;
  const oz = pz - dz;
  const d = Math.hypot(ox, oz);
  if (d > LAVA_RAIN_RADIUS) return null;
  if (d < 1e-6) return { x: px + LAVA_RAIN_PUSH, z: pz };
  return { x: px + (ox / d) * LAVA_RAIN_PUSH, z: pz + (oz / d) * LAVA_RAIN_PUSH };
}
