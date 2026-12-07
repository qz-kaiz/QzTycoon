import { describe, expect, it } from 'vitest';
import {
  DISCOVER_COUNT,
  ORE_IDS,
  PLOT_SLOTS,
  ROCK_COUNT,
  UPGRADES,
  UPGRADE_BY_ID,
  backpackCapacity,
  buyRefusal,
  dropperRates,
  formatCash,
  hasSaddles,
  ingotValue,
  ownedWeapons,
  pickaxeDamage,
  pickaxeTier,
  rockLayout,
  smeltRate,
  visibleUpgrades,
} from './economy';
import { VOLCANO_RADIUS, isOnPlot, PLOT_COUNT } from './index';

describe('economy data', () => {
  it('has consistent upgrades', () => {
    for (const u of UPGRADES) {
      expect(PLOT_SLOTS[u.slot], u.id).toBeDefined();
      for (const r of u.requires) expect(UPGRADE_BY_ID.has(r), `${u.id} requires ${r}`).toBe(true);
      expect(u.price).toBeGreaterThan(0);
    }
    expect(new Set(UPGRADES.map((u) => u.id)).size).toBe(UPGRADES.length);
  });
  it('places rocks off plots and outside the volcano', () => {
    for (let i = 0; i < ROCK_COUNT; i++) {
      const r = rockLayout(i);
      expect(Math.hypot(r.x, r.z)).toBeGreaterThan(VOLCANO_RADIUS + 2);
      for (let p = 0; p < PLOT_COUNT; p++) expect(isOnPlot(p, r.x, r.z)).toBe(false);
    }
    const ores = new Set(Array.from({ length: ROCK_COUNT }, (_, i) => rockLayout(i).ore));
    for (const o of ORE_IDS) expect(ores.has(o)).toBe(true);
  });
});

describe('economy rules', () => {
  it('derives stats from owned upgrades', () => {
    expect(pickaxeTier([])).toBe(1);
    expect(pickaxeDamage(['pickaxe_2', 'pickaxe_3'])).toBe(3);
    expect(backpackCapacity(['backpack_2'])).toBe(20);
    expect(smeltRate(['furnace_2'])).toBe(2);
    expect(ingotValue('gold', ['washer', 'smelter_line'])).toBe(120);
    expect(dropperRates(['dropper_stone', 'dropper_gold'])).toEqual({ stone: 1, gold: 1 });
  });
  it('refuses purchases for the right reason', () => {
    const none = new Set<string>();
    expect(buyRefusal('nope', none, {}, 1e9)).toBe('unknown');
    expect(buyRefusal('pickaxe_3', none, {}, 1e9)).toBe('locked');
    expect(buyRefusal('conveyor', none, {}, 1e9)).toBe('not_discovered');
    expect(buyRefusal('conveyor', none, { stone: DISCOVER_COUNT }, 10)).toBe('too_poor');
    expect(buyRefusal('conveyor', none, { stone: DISCOVER_COUNT }, 100)).toBeNull();
    expect(buyRefusal('pickaxe_2', new Set(['pickaxe_2']), {}, 1e9)).toBe('owned');
  });
  it('shows one button per slot, cheapest first', () => {
    const v = visibleUpgrades(new Set());
    expect(v.map((u) => u.id)).toEqual(['pickaxe_2', 'backpack_2', 'furnace_2', 'conveyor']);
    const later = visibleUpgrades(new Set(['pickaxe_2', 'conveyor']));
    expect(later.some((u) => u.id === 'pickaxe_3')).toBe(true);
    expect(later.some((u) => u.id === 'dropper_stone')).toBe(true);
  });
  it('keeps island upgrades hidden and locked until the island is unlocked', () => {
    const none = new Set<string>();
    expect(visibleUpgrades(none).some((u) => u.requiresIsland === 'jungle')).toBe(false);
    const jungle = visibleUpgrades(none, ['jungle']).map((u) => u.id);
    expect(jungle).toEqual(expect.arrayContaining(['borders', 'saddle_workshop', 'war_hammer']));
    expect(buyRefusal('borders', none, {}, 1e9)).toBe('island_locked');
    expect(buyRefusal('borders', none, {}, 1e9, ['jungle'])).toBeNull();
    expect(buyRefusal('enchanter', new Set(['washer']), {}, 1e9, ['jungle'])).toBeNull();
    expect(buyRefusal('furnace_5', new Set(['furnace_4']), {}, 1e12, ['jungle'])).toBe('island_locked');
    expect(buyRefusal('furnace_5', new Set(['furnace_4']), {}, 1e12, ['jungle', 'swamp'])).toBeNull();
    // Droppers for outer-island ores need that ore discovered by hand, like every dropper.
    const conveyor = new Set(['conveyor']);
    expect(buyRefusal('dropper_emerald', conveyor, { emerald: DISCOVER_COUNT }, 1e12)).toBe('island_locked');
    expect(buyRefusal('dropper_emerald', conveyor, {}, 1e12, ['jungle'])).toBe('not_discovered');
    expect(buyRefusal('dropper_emerald', conveyor, { emerald: DISCOVER_COUNT }, 1e12, ['jungle'])).toBeNull();
    expect(visibleUpgrades(new Set(['pickaxe_2', 'pickaxe_3', 'pickaxe_4', 'pickaxe_5'])).some((u) => u.slot === 'pickaxe')).toBe(false);
    expect(ownedWeapons([])).toEqual(['pickaxe']);
    expect(ownedWeapons(['war_hammer', 'crossbow'])).toEqual(['pickaxe', 'hammer', 'crossbow']);
    expect(hasSaddles(['saddle_workshop'])).toBe(true);
  });
  it('spaces plot machines apart and keeps them on the plot', () => {
    const slots = Object.entries(PLOT_SLOTS);
    for (const [id, s] of slots) {
      expect(Math.abs(s.x), id).toBeLessThanOrEqual(8.5);
      expect(Math.abs(s.z), id).toBeLessThanOrEqual(8.5);
      for (const [other, t] of slots) {
        if (other <= id) continue;
        expect(Math.hypot(s.x - t.x, s.z - t.z), `${id} vs ${other}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it('formats cash', () => {
    expect(formatCash(950.7)).toBe('$950');
    expect(formatCash(12_500)).toBe('$12.5K');
    expect(formatCash(3_000_000)).toBe('$3M');
  });
});
