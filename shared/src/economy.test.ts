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
  ingotValue,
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
  it('formats cash', () => {
    expect(formatCash(950.7)).toBe('$950');
    expect(formatCash(12_500)).toBe('$12.5K');
    expect(formatCash(3_000_000)).toBe('$3M');
  });
});
