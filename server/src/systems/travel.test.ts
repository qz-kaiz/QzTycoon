import { describe, expect, it } from 'vitest';
import { DOCK_RANGE, ISLANDS, ISLAND_REGIONS } from '@qztycoon/shared';
import { DOCK_RANGE_SLACK, planTravel, type Traveler } from './travel.js';

const atVolcanoDock = (over: Partial<Traveler> = {}): Traveler => ({
  region: 'volcano', x: ISLANDS.volcano.dock.x, z: ISLANDS.volcano.dock.z, ko: false, islands: [], power: 2000, cash: 1_000_000, ...over,
});
const atJungleDock = (over: Partial<Traveler> = {}): Traveler => ({
  region: 'jungle', x: ISLANDS.jungle.dock.x, z: ISLANDS.jungle.dock.z, ko: false, islands: ['jungle'], power: 0, cash: 0, ...over,
});

describe('planTravel', () => {
  it('refuses when not at the dock, in a mine, or ko', () => {
    expect(planTravel(atVolcanoDock({ x: 0, z: 30 }), 'jungle')).toMatchObject({ ok: false, code: 'travel_not_at_dock' });
    expect(planTravel(atVolcanoDock({ region: 'volcano_mine' }), 'jungle')).toMatchObject({ ok: false, code: 'travel_not_at_dock' });
    expect(planTravel(atVolcanoDock({ ko: true }), 'jungle')).toEqual({ ok: false, code: 'ignore' });
  });
  it('allows a little slack beyond the dock range, but not much', () => {
    const d = ISLANDS.volcano.dock;
    const ang = Math.atan2(d.z, d.x);
    const at = (r: number) => atVolcanoDock({ x: d.x - Math.cos(ang) * r, z: d.z - Math.sin(ang) * r });
    expect(planTravel(at(DOCK_RANGE + DOCK_RANGE_SLACK - 0.1), 'jungle').ok).toBe(true);
    expect(planTravel(at(DOCK_RANGE + DOCK_RANGE_SLACK + 1), 'jungle').ok).toBe(false);
  });
  it('refuses unknown islands (ignored) and the island you are on', () => {
    expect(planTravel(atVolcanoDock(), 'atlantis')).toEqual({ ok: false, code: 'ignore' });
    expect(planTravel(atVolcanoDock(), 42)).toEqual({ ok: false, code: 'ignore' });
    expect(planTravel(atVolcanoDock(), 'volcano')).toMatchObject({ ok: false, code: 'travel_same_island' });
  });
  it('needs power, then cash, and says how much', () => {
    expect(planTravel(atVolcanoDock({ power: 1234 }), 'jungle')).toEqual({
      ok: false, code: 'travel_need_power', text: 'Jungle Isle needs 1,500 power. You have 1,234.',
    });
    expect(planTravel(atVolcanoDock({ cash: 1000 }), 'jungle')).toEqual({
      ok: false, code: 'travel_too_poor', text: 'A boat ticket to Jungle Isle costs $250K.',
    });
  });
  it('first trip charges the ticket and lands at the island arrival point', () => {
    const plan = planTravel(atVolcanoDock(), 'jungle');
    expect(plan).toEqual({
      ok: true, to: 'jungle', willUnlock: true, ticket: ISLANDS.jungle.ticket, region: ISLAND_REGIONS.jungle.surface,
      x: ISLANDS.jungle.arrive.x, z: ISLANDS.jungle.arrive.z,
    });
  });
  it('an unlocked island is free and needs no power or cash', () => {
    const plan = planTravel(atVolcanoDock({ islands: ['jungle'], power: 0, cash: 0 }), 'jungle');
    expect(plan).toMatchObject({ ok: true, willUnlock: false, ticket: 0 });
  });
  it('sailing from an outer island home needs nothing', () => {
    expect(planTravel(atJungleDock(), 'volcano')).toMatchObject({ ok: true, to: 'volcano', willUnlock: false, region: 'volcano', x: ISLANDS.volcano.arrive.x });
  });
  it('outer islands can sail to each other only once unlocked', () => {
    expect(planTravel(atJungleDock({ power: 20_000, cash: 1e9 }), 'swamp')).toMatchObject({ ok: true, willUnlock: true });
    expect(planTravel(atJungleDock({ power: 100 }), 'swamp')).toMatchObject({ ok: false, code: 'travel_need_power' });
  });
});
