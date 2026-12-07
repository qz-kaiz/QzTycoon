import { describe, expect, it } from 'vitest';
import { ISLANDS, REGION_IDS, REGIONS, buyRefusal, rockLayout, ROCK_COUNT, visibleUpgrades, wildDinoDef, DINOS } from '@qztycoon/shared';
import { cheapestAffordable } from './econ';
import {
  arrivalYaw,
  groupVisibility,
  inViewerRegion,
  nextGoal,
  placeChip,
  tamedBanner,
  transitionFor,
  travelCards,
  wildLabel,
} from './world';

describe('groupVisibility', () => {
  it('shows exactly one place per region', () => {
    for (const r of REGION_IDS) {
      const v = groupVisibility(r);
      expect((v.surface ? 1 : 0) + (v.mine ? 1 : 0) + (v.crater ? 1 : 0)).toBe(1);
      expect(v.mine !== null || v.crater).toBe(REGIONS[r].kind === 'mine');
    }
  });
  it('only Volcano Island has plots and the dino shop', () => {
    expect(groupVisibility('volcano')).toEqual({ surface: 'volcano', mine: null, crater: false, plots: true, shop: true });
    expect(groupVisibility('jungle')).toEqual({ surface: 'jungle', mine: null, crater: false, plots: false, shop: false });
    expect(groupVisibility('swamp_mine')).toEqual({ surface: null, mine: 'swamp', crater: false, plots: false, shop: false });
    expect(groupVisibility('jungle_mine').mine).toBe('jungle');
    expect(groupVisibility('volcano_mine').plots).toBe(false);
    expect(groupVisibility('crater')).toEqual({ surface: null, mine: null, crater: true, plots: false, shop: false });
  });
});

describe('region filters', () => {
  it('rocks and mobs are only for the viewer\'s region', () => {
    let seen = 0;
    for (let i = 0; i < ROCK_COUNT; i++) if (inViewerRegion(rockLayout(i).region, 'jungle')) seen++;
    expect(seen).toBe(15);
    expect(inViewerRegion('jungle_mine', 'jungle')).toBe(false);
    expect(inViewerRegion('swamp', 'swamp')).toBe(true);
  });
});

describe('transitionFor', () => {
  it('picks the effect from via', () => {
    expect(transitionFor('boat').kind).toBe('boat');
    expect(transitionFor('boat').holdMs).toBeGreaterThan(500);
    expect(transitionFor('portal').kind).toBe('blink');
    expect(transitionFor(undefined).kind).toBe('blink');
    expect(transitionFor('respawn').kind).toBe('quick');
    expect(transitionFor('respawn').holdMs).toBeLessThan(transitionFor('boat').holdMs);
  });
});

describe('travelCards', () => {
  const dock = ISLANDS.volcano.dock;
  const cards = (power: number, cash: number, unlocked: string[] = [], x = dock.x, z = dock.z) => Object.fromEntries(travelCards('volcano', x, z, unlocked, power, cash).map((c) => [c.id, c]));
  it('marks the current island', () => {
    const c = cards(0, 0);
    expect(c.volcano!.state).toBe('here');
    expect(c.volcano!.enabled).toBe(false);
  });
  it('needs power first', () => {
    const c = cards(100, 1e9);
    expect(c.jungle!.state).toBe('need_power');
    expect(c.jungle!.enabled).toBe(false);
    expect(c.jungle!.powerFrac).toBeCloseTo(100 / ISLANDS.jungle.powerGate);
  });
  it('then cash', () => {
    const c = cards(ISLANDS.jungle.powerGate, 10);
    expect(c.jungle!.state).toBe('too_poor');
    expect(c.jungle!.canAfford).toBe(false);
  });
  it('buy and sail when both are met, plain sail once unlocked', () => {
    const c = cards(ISLANDS.jungle.powerGate, ISLANDS.jungle.ticket);
    expect(c.jungle!.state).toBe('buy_sail');
    expect(c.jungle!.enabled).toBe(true);
    expect(c.jungle!.label).toContain('Buy ticket');
    const u = cards(0, 0, ['jungle']);
    expect(u.jungle!.state).toBe('sail');
    expect(u.jungle!.enabled).toBe(true);
    expect(u.swamp!.state).toBe('need_power');
  });
  it('is disabled away from the dock', () => {
    const c = cards(1e9, 1e12, ['jungle'], 0, 0);
    expect(c.jungle!.state).toBe('not_at_dock');
    expect(c.jungle!.enabled).toBe(false);
  });
});

describe('HUD helpers', () => {
  it('names the place', () => {
    expect(placeChip('volcano')).toEqual({ title: 'Volcano Island', sub: null, mine: false });
    expect(placeChip('jungle_mine')).toEqual({ title: 'Jungle Isle', sub: 'Amber Mine', mine: true });
    expect(placeChip('swamp').title).toBe('Swamp Isle');
  });
  it('shows the next locked island', () => {
    expect(nextGoal([], 1234)?.text).toBe(`Next: Jungle Isle · 1,234 / ${ISLANDS.jungle.powerGate.toLocaleString('en-US')} power`);
    expect(nextGoal(['jungle'], 0)?.text).toContain('Swamp Isle');
    expect(nextGoal(['jungle', 'swamp'], 0)).toBeNull();
    expect(nextGoal([], ISLANDS.jungle.powerGate)?.frac).toBe(1);
  });
});

describe('wild dinos', () => {
  it('labels with rarity colour', () => {
    const d = DINOS[0]!;
    const l = wildLabel(d.id);
    expect(l.text).toBe(`Wild ${d.name}`);
    expect(l.rarity.length).toBeGreaterThan(0);
    expect(wildLabel('nope').text).toBe('Wild Dino');
    expect(wildDinoDef(d.id, 'jungle').name).toBe(l.text);
  });
  it('writes the tamed banner', () => {
    expect(tamedBanner('Velociraptor', 1, undefined)).toBe('You tamed a wild Velociraptor!');
    expect(tamedBanner('Velociraptor', 2, 0)).toBe('You tamed a wild Velociraptor! Level 2');
    expect(tamedBanner('Velociraptor', 10, 450)).toBe('You tamed a wild Velociraptor! Level 10 · +450 bone dust');
  });
});

describe('island-gated upgrades', () => {
  it('hides island upgrades until the island is unlocked', () => {
    const owned = new Set(['conveyor', 'washer']);
    const ids = (islands: string[]) => visibleUpgrades(owned, islands).map((u) => u.id);
    expect(ids([])).not.toContain('enchanter');
    expect(ids([])).not.toContain('dropper_emerald');
    expect(ids(['jungle'])).toContain('enchanter');
    expect(ids(['jungle'])).toContain('dropper_emerald');
    expect(ids(['jungle'])).not.toContain('dropper_bogsteel');
    expect(ids(['jungle', 'swamp'])).toContain('dropper_bogsteel');
  });
  it('refuses with island_locked and the HUD arrow follows the same rule', () => {
    const owned = new Set<string>();
    expect(buyRefusal('saddle_workshop', owned, {}, 1e12, [])).toBe('island_locked');
    expect(buyRefusal('saddle_workshop', owned, {}, 1e12, ['jungle'])).toBeNull();
    // Only rich enough for island things: without the island there is nothing to point at beyond base upgrades.
    const rich = cheapestAffordable(new Set(['pickaxe_2', 'backpack_2', 'furnace_2']), {}, 600_000, ['jungle']);
    expect(rich).not.toBeNull();
  });
});

describe('arrivalYaw', () => {
  it('faces the island after a boat landing and away from it after a cave', () => {
    const d = ISLANDS.jungle.arrive;
    const toward = arrivalYaw('jungle', d.x, d.z, 'boat');
    const away = arrivalYaw('jungle', d.x, d.z, 'portal');
    expect(Math.abs(Math.abs(toward - away) - Math.PI)).toBeLessThan(1e-9);
  });
  it('is 0 inside mines', () => {
    expect(arrivalYaw('swamp_mine', 3000, 400, 'portal')).toBe(0);
  });
});
