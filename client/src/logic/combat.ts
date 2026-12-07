import {
  ATTACK_COOLDOWN_MS,
  MELEE_RANGE,
  SQUAD_SIZE,
  dinoPower,
  isOnPlot,
  PLOT_COUNT,
  REGIONS,
  strength,
  type HitMessage,
  type RegionId,
} from '@qztycoon/shared';

/** What a raycast against combatants found (world position and body radius of the thing hit). */
export interface HitCandidate {
  kind: 'mob' | 'player';
  id: string;
  x: number;
  z: number;
  radius: number;
  /** Height of the pick sphere's centre and its radius (for the camera ray). */
  cy?: number;
  pickR?: number;
}

export type AttackDecision = { action: 'attack'; target: string } | { action: 'too_far' } | { action: 'none' };

/** Turn a pick result into what to do: swing at it, tell the player to step closer, or ignore. */
export function decideAttack(hit: HitCandidate | null, meX: number, meZ: number, range = MELEE_RANGE): AttackDecision {
  if (!hit) return { action: 'none' };
  const d = Math.hypot(hit.x - meX, hit.z - meZ);
  return d <= range + hit.radius ? { action: 'attack', target: hit.id } : { action: 'too_far' };
}

/** True when another swing is allowed. */
export function canSwing(now: number, lastAt: number, cooldown = ATTACK_COOLDOWN_MS): boolean {
  return now - lastAt >= cooldown;
}

/** The nearest candidate to a point (used to keep attacking a target while the mouse is held). */
export function nearestCandidate<T extends { x: number; z: number }>(list: readonly T[], x: number, z: number): T | null {
  let best: T | null = null;
  let bd = Infinity;
  for (const c of list) {
    const d = Math.hypot(c.x - x, c.z - z);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Regions
// ---------------------------------------------------------------------------------------------

/** Is something in `entityRegion` drawn for a viewer in `viewerRegion`? */
export function visibleInRegion(entityRegion: string, viewerRegion: string): boolean {
  return entityRegion === viewerRegion;
}

export function isMineRegion(region: RegionId | string): boolean {
  return region in REGIONS && REGIONS[region as RegionId].kind === 'mine';
}

/** Index of the plot a surface position stands on, or -1. */
export function plotAt(x: number, z: number): number {
  for (let i = 0; i < PLOT_COUNT; i++) if (isOnPlot(i, x, z)) return i;
  return -1;
}

export type PvpStatus = 'pvp' | 'safe';

/**
 * Is the local player in a PvP context? In a mine always. On the surface, only on someone else's
 * plot that has no borders.
 */
export function pvpStatus(
  region: RegionId | string,
  plot: number,
  myPlot: number,
  plotOwned: boolean,
  plotHasBorders: boolean,
): PvpStatus {
  if (isMineRegion(region)) return 'pvp';
  if (plot < 0 || plot === myPlot || !plotOwned) return 'safe';
  return plotHasBorders ? 'safe' : 'pvp';
}

// ---------------------------------------------------------------------------------------------
// Damage numbers
// ---------------------------------------------------------------------------------------------

export type HitSide = 'mine' | 'squad' | 'taken' | 'other';

export function classifyHit(h: Pick<HitMessage, 'attacker' | 'target' | 'kind'>, selfId: string): HitSide {
  if (h.target === selfId) return 'taken';
  if (h.attacker === selfId) return h.kind === 'squad' ? 'squad' : 'mine';
  return 'other';
}

export const DAMAGE_COLORS: Record<HitSide, string> = {
  mine: '#ffffff',
  squad: '#ffa13a',
  taken: '#ff4d5e',
  other: '#d6cfc8',
};

export function damageText(side: HitSide, damage: number): { text: string; color: string } {
  const n = Math.max(0, Math.round(damage));
  return { text: side === 'taken' ? `-${n}` : `${n}`, color: DAMAGE_COLORS[side] };
}

// ---------------------------------------------------------------------------------------------
// Squad panel
// ---------------------------------------------------------------------------------------------

export interface SquadOption {
  id: string;
  copies: number;
  power: number;
}

/** Owned dinos, strongest first (ties by id so the list never jumps around). */
export function squadOptions(dinos: Record<string, number>): SquadOption[] {
  return Object.entries(dinos)
    .filter(([, copies]) => copies > 0)
    .map(([id, copies]) => ({ id, copies, power: dinoPower(id, copies) }))
    .sort((a, b) => b.power - a.power || a.id.localeCompare(b.id));
}

/** Add or remove a dino from the draft squad. Adding to a full squad is refused (returns the same list). */
export function toggleSquad(draft: readonly string[], id: string, size = SQUAD_SIZE): string[] {
  if (draft.includes(id)) return draft.filter((d) => d !== id);
  if (draft.length >= size) return [...draft];
  return [...draft, id];
}

/** Drop ids that are no longer owned and trim to the squad size. */
export function cleanDraft(draft: readonly string[], dinos: Record<string, number>, size = SQUAD_SIZE): string[] {
  const out: string[] = [];
  for (const id of draft) if ((dinos[id] ?? 0) > 0 && !out.includes(id) && out.length < size) out.push(id);
  return out;
}

export function draftPower(draft: readonly string[], dinos: Record<string, number>): number {
  return draft.reduce((p, id) => p + dinoPower(id, dinos[id] ?? 0), 0);
}

export function draftStrength(draft: readonly string[], dinos: Record<string, number>): number {
  return strength(draftPower(draft, dinos));
}

export function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

// ---------------------------------------------------------------------------------------------
// Squad formation (client-side, cosmetic)
// ---------------------------------------------------------------------------------------------

/**
 * Where squad member `i` of `n` stands relative to its owner, in the owner's frame (x right,
 * z forward): a loose arc behind them.
 */
export function formationOffset(i: number, n: number, out: { x: number; z: number }): { x: number; z: number } {
  if (n <= 1) {
    out.x = 1.8;
    out.z = -2.2;
    return out;
  }
  const spread = Math.min(Math.PI * 0.95, 0.65 * n);
  const a = -spread / 2 + (spread * i) / (n - 1); // angle off straight behind
  const r = 3.3 + (i % 2) * 1.2;
  out.x = Math.sin(a) * r;
  out.z = -Math.cos(a) * r;
  return out;
}

/** HP bar colour by remaining fraction. */
export function hpColor(frac: number): number {
  return frac > 0.5 ? 0x7be07b : frac > 0.25 ? 0xffc83d : 0xee4266;
}

/** Alpha 0..1 of the low-HP vignette (starts at 40% HP, full at 0). */
export function lowHpVignette(hp: number, maxHp: number): number {
  if (maxHp <= 0) return 0;
  const f = hp / maxHp;
  return f >= 0.4 ? 0 : Math.min(1, (0.4 - f) / 0.4);
}

// ---------------------------------------------------------------------------------------------
// Plot borders (prediction)
// ---------------------------------------------------------------------------------------------

/**
 * Push a world position out of a square plot (centre cx,cz, rotated by rotY, half-size `half`).
 * Writes into `out` and returns true if the point was inside and had to move.
 */
export function pushOutOfPlotSquare(
  x: number,
  z: number,
  cx: number,
  cz: number,
  rotY: number,
  half: number,
  out: { x: number; z: number },
): boolean {
  out.x = x;
  out.z = z;
  const dx = x - cx;
  const dz = z - cz;
  const c = Math.cos(-rotY);
  const s = Math.sin(-rotY);
  let lx = dx * c + dz * s;
  let lz = -dx * s + dz * c;
  if (Math.abs(lx) >= half || Math.abs(lz) >= half) return false;
  // Exit through the nearest side.
  const toX = half - Math.abs(lx);
  const toZ = half - Math.abs(lz);
  if (toX < toZ) lx = Math.sign(lx || 1) * half;
  else lz = Math.sign(lz || -1) * half;
  const c2 = Math.cos(rotY);
  const s2 = Math.sin(rotY);
  out.x = cx + lx * c2 + lz * s2;
  out.z = cz - lx * s2 + lz * c2;
  return true;
}
