import { ISLANDS, UPGRADE_BY_ID, DISCOVER_COUNT } from '@qztycoon/shared';
import { isMineRegion } from './combat';

/**
 * New-player tutorial: a chain of short tips shown as the goal line. Every step is completed from
 * real game state, never a timer, and a returning player's progress is derived from what they own.
 */
export const TUTORIAL_IDS = [
  'claim',
  'mine',
  'furnace',
  'vault',
  'upgrade',
  'dropper',
  'fossil',
  'revive',
  'squad',
  'cave',
  'power',
  'boat',
] as const;
export type TutorialId = (typeof TUTORIAL_IDS)[number];

/** Facts only seen in the moment (they leave no trace in the saved state), remembered for the session. */
export interface TutorialSticky {
  /** Carried ore dropped to zero after being non-zero (a deposit). */
  deposited: boolean;
  /** A vault collect happened. */
  collected: boolean;
  /** Was in a mine region. */
  enteredMine: boolean;
}

export function newSticky(): TutorialSticky {
  return { deposited: false, collected: false, enteredMine: false };
}

export interface TutorialState {
  /** Both the stats and the inventory have arrived from the server. */
  ready: boolean;
  plot: number;
  region: string;
  /** Total ore ever mined by hand (the discovery counters). */
  minedTotal: number;
  /** Mined count of the stone ore (for the dropper hint). */
  minedStone: number;
  carried: number;
  vault: number;
  cash: number;
  owned: ReadonlySet<string>;
  fossilPieces: number;
  dinoCount: number;
  found: number;
  squadSize: number;
  power: number;
  islands: readonly string[];
}

export interface TutorialView {
  /** 0-based index of the current step, or -1 when finished or not ready. */
  step: number;
  id: TutorialId | null;
  text: string;
  done: boolean;
  total: number;
  /** 0..1 for steps with a progress bar (power), else null. */
  frac: number | null;
}

const hasDropper = (owned: ReadonlySet<string>) => [...owned].some((id) => UPGRADE_BY_ID.get(id)?.dropperOre !== undefined);

/** Record the moment-only facts (call whenever the state changes, with the previous carried count). */
export function observe(sticky: TutorialSticky, s: TutorialState, prevCarried: number): void {
  if (prevCarried > 0 && s.carried === 0) sticky.deposited = true;
  if (isMineRegion(s.region)) sticky.enteredMine = true;
}

/** Which steps are done, in order. A step counts when its own evidence is there. */
export function doneSteps(s: TutorialState, sticky: TutorialSticky): boolean[] {
  const ownsAny = s.owned.size > 0;
  const jungle = s.islands.includes('jungle') || s.islands.some((i) => i !== 'volcano');
  return [
    s.plot >= 0 || ownsAny,
    s.minedTotal > 0 || ownsAny,
    sticky.deposited || s.vault > 0 || s.cash > 0 || ownsAny,
    sticky.collected || s.cash > 0 || ownsAny,
    ownsAny,
    hasDropper(s.owned),
    s.fossilPieces > 0 || s.dinoCount > 0 || s.found > 0,
    s.dinoCount > 0,
    s.squadSize > 0,
    sticky.enteredMine || jungle,
    s.power >= ISLANDS.jungle.powerGate || jungle,
    jungle,
  ];
}

const LINES: Record<TutorialId, string> = {
  claim: 'Walk up to a free plot and claim it with its button.',
  mine: 'Mine a rock: click and hold on one, up close.',
  furnace: 'Carry the ore to your furnace and press its button.',
  vault: 'Collect the money from your vault.',
  upgrade: 'Buy your first upgrade: hover a glowing button.',
  dropper: 'Buy a dropper so ore comes in by itself.',
  fossil: 'Keep mining. Rocks sometimes hide fossils.',
  revive: 'Revive a dino at your Fossil Lab.',
  squad: 'Put your dinos in your squad: press K.',
  cave: 'Enter the Volcano Mine: find the cave by the volcano.',
  power: 'Grow your dino power to reach Jungle Isle.',
  boat: 'Take the boat at the dock to Jungle Isle.',
};

/** The tip line for a step; a couple of steps read the state to be more specific. */
export function tipText(id: TutorialId, s: TutorialState): string {
  if (id === 'dropper') {
    if (s.owned.has('conveyor')) return 'Buy a dropper so ore comes in by itself.';
    if (s.minedStone >= DISCOVER_COUNT) return 'Buy the Conveyor Belt, then a Stone Dropper.';
    return `Droppers dig for you. Mine stone ${Math.min(s.minedStone, DISCOVER_COUNT)}/${DISCOVER_COUNT} to unlock them.`;
  }
  if (id === 'power') {
    return `Grow your dino power: ${Math.floor(s.power).toLocaleString('en-US')} / ${ISLANDS.jungle.powerGate.toLocaleString('en-US')}.`;
  }
  return LINES[id];
}

/** The current step: the first one not done yet. Nothing while the first server state is still loading. */
export function resolveTutorial(s: TutorialState, sticky: TutorialSticky, hidden = false): TutorialView {
  const total = TUTORIAL_IDS.length;
  if (!s.ready) return { step: -1, id: null, text: '', done: false, total, frac: null };
  const done = doneSteps(s, sticky);
  const step = done.findIndex((d) => !d);
  if (step < 0) return { step: -1, id: null, text: '', done: true, total, frac: null };
  const id = TUTORIAL_IDS[step]!;
  const frac = id === 'power' ? Math.max(0, Math.min(1, s.power / ISLANDS.jungle.powerGate)) : null;
  return { step: hidden ? -1 : step, id: hidden ? null : id, text: hidden ? '' : tipText(id, s), done: false, total, frac };
}
