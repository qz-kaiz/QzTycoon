import { REGIONS, isRegionId, type EruptionPhase } from '@qztycoon/shared';

/** Music tracks. The surface of each island, its mine, and the Crater Depths during an eruption. */
export const TRACK_IDS = ['volcano', 'jungle', 'swamp', 'volcano_mine', 'jungle_mine', 'swamp_mine', 'crater'] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export const TRACK_NAMES: Record<TrackId, string> = {
  volcano: 'Volcano Island',
  jungle: 'Jungle Isle',
  swamp: 'Swamp Isle',
  volcano_mine: 'Volcano Mine',
  jungle_mine: 'Jungle Mine',
  swamp_mine: 'Swamp Mine',
  crater: 'Crater Depths (eruption)',
};

export function isTrackId(v: unknown): v is TrackId {
  return typeof v === 'string' && (TRACK_IDS as readonly string[]).includes(v);
}

/** Which track plays in a region. The Crater only opens during an eruption, but a still-open phase keeps its tense track too. */
export function trackFor(region: string, phase: EruptionPhase = 'calm'): TrackId {
  if (!isRegionId(region)) return 'volcano';
  if (region === 'crater') return 'crater';
  const def = REGIONS[region];
  if (def.kind === 'mine') return `${def.island}_mine` as TrackId;
  void phase;
  return def.island;
}

/**
 * How loud the low rumble is (0..1) while the volcano erupts: strongest in the Crater Depths, felt
 * in the mine and on the volcano's surface, and faint on the other islands.
 */
export function rumbleLevel(phase: EruptionPhase, region: string): number {
  if (phase === 'calm') return 0;
  const heavy = region === 'volcano' || region === 'volcano_mine' || region === 'crater';
  if (phase === 'warning') return heavy ? 0.3 : 0.08;
  if (region === 'crater') return 1;
  return heavy ? 0.6 : 0.15;
}
