import {
  NAME_MAX,
  NAME_MIN,
  NAME_PATTERN,
  PLOT_COUNT,
  PLOT_RING_RADIUS,
  PLOT_SIZE,
  VOLCANO_RADIUS,
  WORLD_HALF_SIZE,
  WORLD_RADIUS,
} from './constants';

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

/** Clamp a horizontal position into the walkable island circle. */
export function clampToIsland(x: number, z: number): { x: number; z: number } {
  const d = Math.hypot(x, z);
  if (d <= WORLD_RADIUS) return { x, z };
  const k = WORLD_RADIUS / d;
  return { x: x * k, z: z * k };
}

/** True if the point is inside the solid volcano (shrunk by `margin` blocks of tolerance). */
export function isInsideVolcano(x: number, z: number, margin = 0): boolean {
  return Math.hypot(x, z) < VOLCANO_RADIUS - margin;
}

/** Push a point that is inside the volcano out to its edge (client-side collision). */
export function pushOutOfVolcano(x: number, z: number): { x: number; z: number } {
  const d = Math.hypot(x, z);
  if (d >= VOLCANO_RADIUS) return { x, z };
  if (d < 1e-6) return { x: VOLCANO_RADIUS, z: 0 };
  const k = VOLCANO_RADIUS / d;
  return { x: x * k, z: z * k };
}

export interface PlotLayout {
  index: number;
  /** Centre of the plot (y = 0). */
  x: number;
  z: number;
  /** Rotation around Y so the plot's local -Z edge (its front, with the sign) faces the volcano. */
  rotY: number;
  /** Where its owner spawns: just in front of the plot, toward the volcano. */
  spawnX: number;
  spawnZ: number;
}

/** Fixed layout of plot `index` (0..PLOT_COUNT-1). Plot i sits behind spawn slot i. */
export function plotLayout(index: number): PlotLayout {
  const a = (index / PLOT_COUNT) * Math.PI * 2;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const spawnR = PLOT_RING_RADIUS - PLOT_SIZE / 2 - 2;
  return {
    index,
    x: c * PLOT_RING_RADIUS,
    z: s * PLOT_RING_RADIUS,
    rotY: Math.PI / 2 - a,
    spawnX: c * spawnR,
    spawnZ: s * spawnR,
  };
}

/** True if (x, z) is on plot `index` (inside its rotated square). */
export function isOnPlot(index: number, x: number, z: number): boolean {
  const p = plotLayout(index);
  const dx = x - p.x;
  const dz = z - p.z;
  // Rotate into plot space (inverse of rotY).
  const cr = Math.cos(-p.rotY);
  const sr = Math.sin(-p.rotY);
  const lx = dx * cr + dz * sr;
  const lz = -dx * sr + dz * cr;
  return Math.abs(lx) <= PLOT_SIZE / 2 && Math.abs(lz) <= PLOT_SIZE / 2;
}

/** True if `n` is a valid plot index. */
export function isPlotIndex(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < PLOT_COUNT;
}
