import { DINO_BY_ID, PLOT_ROAM_MAX, dinoLevel, dinoPower } from '@qztycoon/shared';
import type { RoamEntry } from './dinos';

/** Every owned dino, strongest first (ties by id so the order is stable). */
export function rankDinos(dinos: Iterable<[string, number]>): RoamEntry[] {
  const out: RoamEntry[] = [];
  for (const [id, copies] of dinos) {
    if (!DINO_BY_ID.has(id)) continue;
    const level = dinoLevel(copies);
    if (level <= 0) continue;
    out.push({ id, copies: level, power: dinoPower(id, level) });
  }
  out.sort((a, b) => b.power - a.power || (a.id < b.id ? -1 : 1));
  return out;
}

/** The strongest `max` roam the plot; the rest rest in the Dino Barn (still strongest first). */
export function splitHerd(ranked: readonly RoamEntry[], max: number = PLOT_ROAM_MAX): { roam: RoamEntry[]; resting: RoamEntry[] } {
  const n = Math.max(0, max);
  return { roam: ranked.slice(0, n), resting: ranked.slice(n) };
}

export interface Swap {
  /** Index into `roam` of the dino that walks into the barn. */
  inIndex: number;
  /** Index into `resting` of the dino that walks out. */
  outIndex: number;
}

/**
 * Pick one roaming dino to go in and one resting dino to come out. The strongest roamers stay out: the dino going in is
 * chosen from the weaker half of the roamers, the one coming out from the strongest few resting. `rand` returns [0, 1).
 * Null when nobody rests or nobody roams.
 */
export function pickSwap(roam: readonly unknown[], resting: readonly unknown[], rand: () => number): Swap | null {
  if (roam.length === 0 || resting.length === 0) return null;
  const half = Math.max(1, Math.floor(roam.length / 2));
  const inIndex = roam.length - 1 - Math.min(half - 1, Math.floor(rand() * half));
  const outIndex = Math.min(resting.length - 1, Math.floor(rand() * Math.min(resting.length, 6)));
  return { inIndex, outIndex };
}

/** Hover card body for the barn. `names` are the resting species, strongest first. */
export function barnCardBody(resting: number, names: readonly string[], roamMax: number = PLOT_ROAM_MAX, mine = true): string {
  if (resting <= 0) return mine ? `All your dinos are out roaming (up to ${roamMax} roam at once). The rest would nap here.` : `All of this dwarf's dinos are out roaming.`;
  const noun = resting === 1 ? 'dino' : 'dinos';
  const head = `${resting} ${noun} resting. ${mine ? 'Your' : 'Their'} strongest ${roamMax} roam outside.`;
  const top = names.slice(0, 3);
  if (top.length === 0) return head;
  const more = resting - top.length;
  return `${head} Napping: ${top.join(', ')}${more > 0 ? ` and ${more} more` : ''}.`;
}

/** Barn title, with the resting count shown in the hover label. */
export function barnLabel(resting: number): string {
  return resting > 0 ? String(resting) : 'BARN';
}

/** Where the Dino Barn stands (plot-local), which way its door faces (rotation about Y; 0 = +Z) and its keep-out radius. */
export const BARN = { x: -7.5, z: -1.0, rotY: Math.PI / 2, r: 1.7, scale: 0.88 } as const;

/** The spot just outside the barn's door, in plot-local space, where dinos walk in and out. */
export function barnDoor(out: { x: number; z: number } = { x: 0, z: 0 }): { x: number; z: number } {
  const d = BARN.r + 0.65;
  out.x = BARN.x + Math.sin(BARN.rotY) * d;
  out.z = BARN.z + Math.cos(BARN.rotY) * d;
  return out;
}
