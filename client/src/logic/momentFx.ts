import type { Rarity } from '@qztycoon/shared';
import { scaledCount } from './settings';

/** Pure numbers behind the "moment" effects, so they are easy to tune and test. */

export interface RevivePlan {
  /** Cubes of confetti in the rarity colour, before the effects density is applied. */
  confetti: number;
  /** Extra white-gold sparkle cubes. */
  sparkles: number;
  /** Shock rings (a bigger one for each extra). */
  rings: number;
  /** Radius of the first ring in blocks. */
  ringRadius: number;
  /** Seconds the confetti keeps coming (a second wave follows for Legendary and Mythic). */
  waves: number;
  /** Fullscreen DOM confetti too. */
  screenConfetti: number;
  /** Seconds the skeleton outline holds before it snaps. */
  hold: number;
}

const PLANS: Record<Rarity, RevivePlan> = {
  common: { confetti: 18, sparkles: 6, rings: 1, ringRadius: 2.4, waves: 1, screenConfetti: 0, hold: 0.3 },
  uncommon: { confetti: 24, sparkles: 8, rings: 1, ringRadius: 2.6, waves: 1, screenConfetti: 0, hold: 0.3 },
  rare: { confetti: 34, sparkles: 12, rings: 2, ringRadius: 3, waves: 1, screenConfetti: 0, hold: 0.35 },
  epic: { confetti: 48, sparkles: 16, rings: 2, ringRadius: 3.4, waves: 2, screenConfetti: 0, hold: 0.4 },
  legendary: { confetti: 80, sparkles: 28, rings: 3, ringRadius: 4.2, waves: 3, screenConfetti: 60, hold: 0.55 },
  mythic: { confetti: 120, sparkles: 44, rings: 4, ringRadius: 5.2, waves: 4, screenConfetti: 110, hold: 0.7 },
};

export function revivePlan(rarity: Rarity): RevivePlan {
  return PLANS[rarity];
}

/** Total time from "bones arrive" to "the dino pops out": longer for the grander ones. */
export function reviveDelay(rarity: Rarity): number {
  return 0.95 + PLANS[rarity].hold;
}

/** Damage numbers and hit sparks grow with the damage (relative to a "typical" hit of 10). */
export function damageScale(damage: number): number {
  const d = Math.max(0, damage);
  return Math.max(0.75, Math.min(1.9, 0.75 + Math.log10(1 + d / 6) * 0.78));
}

export function sparkCount(damage: number, density: number): number {
  const base = 4 + Math.min(12, Math.round(Math.log10(1 + Math.max(0, damage)) * 5));
  return scaledCount(base, density);
}

/**
 * The orange screen-edge glow. `msLeft` is the time to the crater opening (warning) or 0 while open or calm.
 * It pulses faster as the countdown runs down.
 */
export function warningGlow(phase: 'calm' | 'warning' | 'open', msLeft: number, totalMs: number, timeS: number): number {
  if (phase === 'calm') return 0;
  if (phase === 'open') return 0.22;
  const left = Math.max(0, Math.min(1, totalMs > 0 ? msLeft / totalMs : 0));
  const urgency = 1 - left;
  const hz = 0.7 + urgency * 2.6;
  const pulse = 0.5 + 0.5 * Math.sin(timeS * hz * Math.PI * 2);
  return Math.min(1, 0.18 + urgency * 0.3 + pulse * (0.25 + urgency * 0.3));
}

/** How red the sky gets (0 = untouched, 1 = full tint). */
export function skyTintLevel(phase: 'calm' | 'warning' | 'open', msLeft: number, totalMs: number): number {
  if (phase === 'calm') return 0;
  if (phase === 'open') return 0.8;
  const left = Math.max(0, Math.min(1, totalMs > 0 ? msLeft / totalMs : 0));
  return 0.25 + (1 - left) * 0.5;
}

/** Ash flakes falling (0..1) from the eruption level. */
export function ashLevel(phase: 'calm' | 'warning' | 'open', msLeft: number, totalMs: number): number {
  if (phase === 'calm') return 0;
  if (phase === 'open') return 1;
  const left = Math.max(0, Math.min(1, totalMs > 0 ? msLeft / totalMs : 0));
  return 0.25 + (1 - left) * 0.5;
}

/** Camera shake (blocks) for the one-off impulses: the warning starting and the crater opening. */
export function shakeImpulse(kind: 'warning' | 'open', reduce: boolean): { amp: number; seconds: number } {
  if (reduce) return { amp: 0, seconds: 0 };
  return kind === 'warning' ? { amp: 0.16, seconds: 0.7 } : { amp: 0.3, seconds: 1.0 };
}

/** The constant eruption rumble, silenced by "Reduce camera shake". */
export function rumbleScale(reduce: boolean): number {
  return reduce ? 0 : 1;
}

/** Footstep dust: how often (seconds) a running dwarf kicks a puff, 0 = not at all. */
export function dustInterval(speed: number, airborne: boolean, density: number): number {
  if (airborne || speed < 3.2 || density <= 0.01) return 0;
  return 0.3 / Math.max(0.4, Math.min(1.5, speed / 5));
}

/** Soft glow under rare-or-better dinos on plots; 0 = none. */
export function rarityGlow(rarity: Rarity): number {
  switch (rarity) {
    case 'rare':
      return 0.25;
    case 'epic':
      return 0.38;
    case 'legendary':
      return 0.55;
    case 'mythic':
      return 0.75;
    default:
      return 0;
  }
}

/**
 * "First ore of a new dropper": remember droppers bought this session; `take(id)` is true once, the first time
 * that dropper drops a block. Droppers already owned when the plot loaded never fire.
 */
export class FirstDropTracker {
  private readonly fresh = new Set<string>();
  /** A dropper was just bought. */
  bought(id: string): void {
    this.fresh.add(id);
  }
  /** The dropper `id` dropped a block: true the first time after `bought(id)`. */
  take(id: string): boolean {
    return this.fresh.delete(id);
  }
  /** The plot was reset (reforge, a different owner). */
  clear(): void {
    this.fresh.clear();
  }
  get pending(): number {
    return this.fresh.size;
  }
}
