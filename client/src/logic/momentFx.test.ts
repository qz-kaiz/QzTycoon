import { describe, expect, it } from 'vitest';
import { RARITIES } from '@qztycoon/shared';
import { ashLevel, damageScale, dustInterval, rarityGlow, reviveDelay, revivePlan, shakeImpulse, skyTintLevel, sparkCount, warningGlow } from './momentFx';

describe('momentFx', () => {
  it('revive gets bigger and longer with rarity', () => {
    for (let i = 1; i < RARITIES.length; i++) {
      const a = revivePlan(RARITIES[i - 1]!);
      const b = revivePlan(RARITIES[i]!);
      expect(b.confetti).toBeGreaterThan(a.confetti);
      expect(b.rings).toBeGreaterThanOrEqual(a.rings);
      expect(reviveDelay(RARITIES[i]!)).toBeGreaterThanOrEqual(reviveDelay(RARITIES[i - 1]!));
    }
    expect(revivePlan('legendary').screenConfetti).toBeGreaterThan(0);
    expect(revivePlan('rare').screenConfetti).toBe(0);
  });
  it('damage sizing grows and is clamped', () => {
    expect(damageScale(1)).toBeLessThan(damageScale(20));
    expect(damageScale(20)).toBeLessThan(damageScale(500));
    expect(damageScale(1e9)).toBeLessThanOrEqual(1.9);
    expect(damageScale(0)).toBeGreaterThanOrEqual(0.75);
    expect(sparkCount(50, 1)).toBeGreaterThan(sparkCount(2, 1));
    expect(sparkCount(50, 0.35)).toBeLessThan(sparkCount(50, 1));
    expect(sparkCount(1, 0.01)).toBeGreaterThanOrEqual(1);
  });
  it('warning glow pulses, speeds up and stays in range', () => {
    expect(warningGlow('calm', 0, 1000, 3)).toBe(0);
    let max = 0;
    for (let t = 0; t < 4; t += 0.05) {
      const g = warningGlow('warning', 30_000, 60_000, t);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(1);
      max = Math.max(max, g);
    }
    expect(max).toBeGreaterThan(0.4);
    // The calmer start averages lower than the final seconds.
    const avg = (left: number) => {
      let s = 0;
      for (let t = 0; t < 4; t += 0.05) s += warningGlow('warning', left, 60_000, t);
      return s / 80;
    };
    expect(avg(2_000)).toBeGreaterThan(avg(58_000));
  });
  it('sky tint and ash follow the phase', () => {
    expect(skyTintLevel('calm', 0, 1)).toBe(0);
    expect(skyTintLevel('warning', 50_000, 60_000)).toBeLessThan(skyTintLevel('warning', 5_000, 60_000));
    expect(skyTintLevel('open', 0, 1)).toBeGreaterThan(skyTintLevel('warning', 30_000, 60_000));
    expect(ashLevel('calm', 0, 1)).toBe(0);
    expect(ashLevel('open', 0, 1)).toBe(1);
  });
  it('reduce camera shake removes the impulses', () => {
    expect(shakeImpulse('open', false).amp).toBeGreaterThan(shakeImpulse('warning', false).amp);
    expect(shakeImpulse('open', true)).toEqual({ amp: 0, seconds: 0 });
  });
  it('footstep dust only while running on the ground', () => {
    expect(dustInterval(0, false, 1)).toBe(0);
    expect(dustInterval(6, true, 1)).toBe(0);
    expect(dustInterval(6, false, 0)).toBe(0);
    expect(dustInterval(6, false, 1)).toBeGreaterThan(0);
  });
  it('only rare and better glow', () => {
    expect(rarityGlow('common')).toBe(0);
    expect(rarityGlow('uncommon')).toBe(0);
    expect(rarityGlow('rare')).toBeGreaterThan(0);
    expect(rarityGlow('mythic')).toBeGreaterThan(rarityGlow('legendary'));
  });
});

import { FirstDropTracker } from './momentFx';
describe('FirstDropTracker', () => {
  it('fires once per freshly bought dropper', () => {
    const t = new FirstDropTracker();
    expect(t.take('dropper_copper')).toBe(false);
    t.bought('dropper_copper');
    expect(t.take('dropper_copper')).toBe(true);
    expect(t.take('dropper_copper')).toBe(false);
  });
  it('clears on reset', () => {
    const t = new FirstDropTracker();
    t.bought('a');
    t.clear();
    expect(t.pending).toBe(0);
  });
});
