/** Distance rules for the level-of-detail switches (frozen dinos and dwarfs, far plots). Pure, so it is easy to test. */

/** Hysteresis band: switching to far at `dist`, back to near at `dist * (1 - LOD_BAND)`, so nothing flickers at the edge. */
export const LOD_BAND = 0.12;

/** Is something at squared distance `d2` far (beyond `dist`)? `wasFar` keeps the previous answer inside the band. */
export function isFar(wasFar: boolean, d2: number, dist: number): boolean {
  if (!lod.enabled) return false;
  const edge = wasFar ? dist * (1 - LOD_BAND) : dist;
  return d2 > edge * edge;
}

/** Shared per-frame state: where the camera is and how far the quality setting lets detail reach. */
/** `enabled` false (dev: ?lod=off) turns every distance switch, the plot bake and the following shadow box off, for before/after measurements. */
export const lod = { x: 0, z: 0, dinoDist: 60, dwarfDist: 70, plotDist: 95, density: 1, enabled: true };

export function setLodCamera(x: number, z: number): void {
  lod.x = x;
  lod.z = z;
}

/** Squared horizontal distance from the camera to (x, z). */
export function lodD2(x: number, z: number): number {
  return (x - lod.x) ** 2 + (z - lod.z) ** 2;
}
