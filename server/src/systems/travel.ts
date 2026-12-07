/**
 * Boat travel rules (pure): wraps shared `travelCheck` with the server's lag slack and turns refusals
 * into notices. The room moves the player and charges the ticket.
 */
import {
  DOCK_RANGE,
  ISLANDS,
  REGIONS,
  ISLAND_REGIONS,
  formatCash,
  travelCheck,
  type IslandId,
  type NoticeCode,
  type RegionId,
} from '@qztycoon/shared';

/** Extra reach allowed for network lag and float32 positions. */
export const DOCK_RANGE_SLACK = 0.75;

export interface Traveler {
  region: RegionId;
  x: number;
  z: number;
  ko: boolean;
  islands: readonly string[];
  power: number;
  cash: number;
}

export type TravelPlan =
  | { ok: true; to: IslandId; willUnlock: boolean; ticket: number; region: RegionId; x: number; z: number }
  | { ok: false; code: NoticeCode | 'ignore'; text?: string };

const REFUSAL_CODE = {
  not_at_dock: 'travel_not_at_dock',
  same_island: 'travel_same_island',
  need_power: 'travel_need_power',
  too_poor: 'travel_too_poor',
} as const;

export function planTravel(t: Traveler, island: unknown): TravelPlan {
  if (t.ko) return { ok: false, code: 'ignore' };
  let { x, z } = t;
  const here = REGIONS[t.region];
  // Within the slack ring counts as standing at the dock.
  const dock = ISLANDS[here.island].dock;
  const d = Math.hypot(x - dock.x, z - dock.z);
  if (here.kind === 'surface' && d > DOCK_RANGE && d <= DOCK_RANGE + DOCK_RANGE_SLACK) {
    x = dock.x;
    z = dock.z;
  }
  const res = travelCheck(island, t.region, x, z, t.islands, t.power, t.cash);
  if (!res.ok) {
    if (res.reason === 'unknown') return { ok: false, code: 'ignore' };
    const code = REFUSAL_CODE[res.reason];
    const to = island as IslandId;
    if (res.reason === 'need_power') {
      return { ok: false, code, text: `${ISLANDS[to].name} needs ${ISLANDS[to].powerGate.toLocaleString('en-US')} power. You have ${Math.floor(t.power).toLocaleString('en-US')}.` };
    }
    if (res.reason === 'too_poor') return { ok: false, code, text: `A boat ticket to ${ISLANDS[to].name} costs ${formatCash(ISLANDS[to].ticket)}.` };
    return { ok: false, code };
  }
  const to = island as IslandId;
  const def = ISLANDS[to];
  return {
    ok: true,
    to,
    willUnlock: res.willUnlock,
    ticket: res.willUnlock ? def.ticket : 0,
    region: ISLAND_REGIONS[to].surface,
    x: def.arrive.x,
    z: def.arrive.z,
  };
}
