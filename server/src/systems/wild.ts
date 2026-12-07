/**
 * Wild dino taming rules (pure): what a beaten wild dino gives its tamer.
 * Creation, AI, damage tracking and respawn live in mobs.ts; the room wires the rest.
 */
import { DINO_MAX_LEVEL, TAME_MAXED_DUST_PIECES, dustForPiece, tamerOf } from '@qztycoon/shared';
import { addTo, type NumMap } from './economy.js';
import type { Mob } from './mobs.js';

export type TameResult =
  | { kind: 'tamed'; species: string; level: number }
  | { kind: 'maxed'; species: string; dust: number };

/** Bone dust given instead of a dino the tamer already has at max level. */
export function maxedDust(species: string): number {
  return TAME_MAXED_DUST_PIECES * dustForPiece(species);
}

/** Gives the tamer +1 copy of `species` (level up), or bone dust when already at DINO_MAX_LEVEL. */
export function applyTame(p: { dinos: NumMap; boneDust: number }, species: string): TameResult {
  const have = p.dinos.get(species) ?? 0;
  if (have >= DINO_MAX_LEVEL) {
    const dust = maxedDust(species);
    p.boneDust += dust;
    return { kind: 'maxed', species, dust };
  }
  addTo(p.dinos, species, 1);
  return { kind: 'tamed', species, level: have + 1 };
}

/** Who tames a beaten wild dino: the top damager, ties to whoever landed the last blow. */
export function tamerOfMob(mob: Pick<Mob, 'damageBy'>, killerId: string): string {
  return tamerOf(mob.damageBy, killerId);
}
