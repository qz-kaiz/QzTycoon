import { describe, expect, it } from 'vitest';
import { PLOT_SLOTS, UPGRADES } from '@qztycoon/shared';
import { BELT_LENGTH, beltPointAt, beltStartFor } from '../world/machines/belt';
import {
  MAX_INGOTS,
  PILE_LAYERS,
  cheapestAffordable,
  carriedTotal,
  describeCarried,
  discoveryProgress,
  edgeArrow,
  ingotPileCount,
  pileSlot,
  pushOutOfCircles,
  upgradeButtonView,
  type EdgeArrow,
} from './econ';

describe('cheapestAffordable', () => {
  it('picks the cheapest visible upgrade that can be bought', () => {
    expect(cheapestAffordable(new Set(), {}, 10)).toBeNull();
    expect(cheapestAffordable(new Set(), {}, 25)?.id).toBe('pickaxe_2');
    expect(cheapestAffordable(new Set(), {}, 1000)?.id).toBe('pickaxe_2');
  });
  it('skips discovery-locked upgrades even when rich', () => {
    const owned = new Set(['pickaxe_2', 'backpack_2', 'furnace_2', 'conveyor']);
    const pick = cheapestAffordable(owned, {}, 1_000_000);
    expect(pick?.id).not.toMatch(/^dropper_/);
  });
});

describe('backpack helpers', () => {
  it('totals and describes', () => {
    expect(carriedTotal({ copper: 8, stone: 4 })).toBe(12);
    expect(describeCarried({ copper: 8, stone: 4 })).toBe('4 Stone, 8 Copper');
    expect(describeCarried({})).toBe('');
  });
  it('tracks discovery progress only while in progress', () => {
    expect(discoveryProgress({ copper: 14, stone: 25, iron: 0 })).toEqual([{ ore: 'copper', have: 14 }]);
  });
});

describe('ingot pile', () => {
  it('is empty for an empty vault and grows on a log scale up to the cap', () => {
    expect(ingotPileCount(0)).toBe(0);
    expect(ingotPileCount(1)).toBeGreaterThan(0);
    expect(ingotPileCount(100)).toBeGreaterThan(ingotPileCount(10));
    expect(ingotPileCount(1e12)).toBe(MAX_INGOTS);
  });
  it('lays out one distinct slot per ingot', () => {
    const total = PILE_LAYERS.reduce((n, [c, r]) => n + c * r, 0);
    expect(total).toBe(MAX_INGOTS);
    const keys = new Set<string>();
    for (let i = 0; i < MAX_INGOTS; i++) {
      const s = pileSlot(i);
      keys.add(`${s.x},${s.z},${s.layer}`);
    }
    expect(keys.size).toBe(MAX_INGOTS);
  });
});

describe('upgradeButtonView', () => {
  const copperDropper = UPGRADES.find((u) => u.id === 'dropper_copper')!;
  it('explains discovery requirements', () => {
    const v = upgradeButtonView(copperDropper, 'not_discovered', { copper: 14 });
    expect(v.state).toBe('locked');
    expect(v.action).toContain('Mine 25 Copper by hand');
    expect(v.action).toContain('14/25');
  });
  it('is ready when buyable', () => {
    expect(upgradeButtonView(copperDropper, null, {}).state).toBe('ready');
  });
});

describe('pushOutOfCircles', () => {
  it('moves a point inside a solid rock to its edge and ignores broken rocks', () => {
    const out = { x: 0, z: 0 };
    pushOutOfCircles(0.5, 0, [{ x: 0, z: 0, solid: true }], 1, out);
    expect(Math.hypot(out.x, out.z)).toBeCloseTo(1.5);
    pushOutOfCircles(0.5, 0, [{ x: 0, z: 0, solid: false }], 1, out);
    expect(out.x).toBe(0.5);
  });
});

describe('edgeArrow', () => {
  const a: EdgeArrow = { visible: false, x: 0, y: 0, angle: 0 };
  it('hides when the target is on screen', () => {
    expect(edgeArrow(0.2, -0.3, false, 1280, 720, 30, a).visible).toBe(false);
  });
  it('clamps to the right edge and points right', () => {
    edgeArrow(3, 0, false, 1280, 720, 30, a);
    expect(a.visible).toBe(true);
    expect(a.x).toBeCloseTo(1280 - 30);
    expect(a.angle).toBeCloseTo(0);
  });
  it('shows behind-camera targets at the screen edge', () => {
    edgeArrow(0, 0, true, 1280, 720, 30, a);
    expect(a.visible).toBe(true);
  });
});

describe('belt path', () => {
  it('starts at the dropper and ends at the furnace', () => {
    const p = { x: 0, z: 0 };
    beltPointAt(0, p);
    expect(p.z).toBeCloseTo(4.2);
    beltPointAt(BELT_LENGTH + 5, p);
    expect(p.x).toBeCloseTo(-5.5);
    beltPointAt(beltStartFor(PLOT_SLOTS.dropper_copper!.x), p);
    expect(p.x).toBeCloseTo(PLOT_SLOTS.dropper_copper!.x);
    expect(p.z).toBeCloseTo(4.2);
  });
});

import { clearArrowOfBars } from './econ';
describe('clearArrowOfBars', () => {
  it('lifts the arrow above the bottom bar and the corner buttons', () => {
    expect(clearArrowOfBars({ visible: true, x: 600, y: 700, angle: 0 }, 1280, 720).y).toBe(600);
    expect(clearArrowOfBars({ visible: true, x: 1250, y: 560, angle: 0 }, 1280, 720).y).toBe(440);
    expect(clearArrowOfBars({ visible: true, x: 100, y: 300, angle: 0 }, 1280, 720).y).toBe(300);
  });
});
