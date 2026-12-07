/**
 * Eruption rules on the server: which phase it is and what a phase change does. Free of Colyseus;
 * the room applies the returned action (chat, rocks, moving players).
 */
import { eruptionAt, type EruptionPhase, type EruptionStatus } from '@qztycoon/shared';

/** The eruption status at room-clock time `nowMs` plus the test offset. */
export function eruptionNow(nowMs: number, offsetMs: number): EruptionStatus {
  return eruptionAt(nowMs + offsetMs);
}

export type EruptionAction = 'warn' | 'open' | 'seal' | null;

/**
 * What happens when the phase goes from `prev` to `next`. Entering `warning` warns, entering `open`
 * opens the crater, and anything that leaves `open` seals it. No change (or a calm start) is null.
 */
export function eruptionAction(prev: EruptionPhase, next: EruptionPhase): EruptionAction {
  if (prev === next) return null;
  if (next === 'warning') return 'warn';
  if (next === 'open') return 'open';
  return prev === 'open' ? 'seal' : null;
}

export const ERUPTION_CHAT = {
  warn: 'The volcano is rumbling! The Crater Depths open in 60 seconds.',
  open: 'ERUPTION! The Crater Depths are open for 3 minutes. Find the glowing crack in the Volcano Mine.',
  seal: 'The Crater Depths have sealed. Next eruption in about 20 minutes.',
} as const;
