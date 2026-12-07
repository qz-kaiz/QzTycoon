import { describe, expect, it } from 'vitest';
import { DINOS, PLOT_ROAM_MAX, PLOT_SIZE, squadStyle } from '@qztycoon/shared';
import { BARN, barnCardBody, barnDoor, barnLabel, pickSwap, rankDinos, splitHerd } from './barn';
import { PLOT_AVOID } from './dinos';
import { hitStyle, lungeFrame, styleSpec, type LungeFrame } from './squadStyle';

const many = (n: number): [string, number][] => DINOS.slice(0, n).map((d, i) => [d.id, 1 + (i % 4)]);

describe('barn herd split', () => {
  it('keeps the strongest PLOT_ROAM_MAX roaming and rests the rest, strongest first', () => {
    const ranked = rankDinos(many(35));
    const { roam, resting } = splitHerd(ranked);
    expect(roam).toHaveLength(PLOT_ROAM_MAX);
    expect(resting).toHaveLength(15);
    expect(Math.min(...roam.map((e) => e.power))).toBeGreaterThanOrEqual(Math.max(...resting.map((e) => e.power)));
    for (let i = 1; i < resting.length; i++) expect(resting[i - 1]!.power).toBeGreaterThanOrEqual(resting[i]!.power);
  });
  it('rests nobody when there are at most PLOT_ROAM_MAX dinos', () => {
    expect(splitHerd(rankDinos(many(PLOT_ROAM_MAX))).resting).toEqual([]);
    expect(splitHerd(rankDinos(many(3))).roam).toHaveLength(3);
  });
  it('ignores unknown ids and zero copies', () => {
    expect(rankDinos([['nope', 3], [DINOS[0]!.id, 0]])).toEqual([]);
  });
});

describe('barn swap choice', () => {
  const roam = Array.from({ length: 20 }, (_, i) => i);
  const resting = Array.from({ length: 15 }, (_, i) => i);
  it('is null when nobody rests or roams', () => {
    expect(pickSwap(roam, [], Math.random)).toBeNull();
    expect(pickSwap([], resting, Math.random)).toBeNull();
  });
  it('sends one of the weaker half in and one of the strongest resting out', () => {
    for (let k = 0; k < 200; k++) {
      const s = pickSwap(roam, resting, Math.random)!;
      expect(s.inIndex).toBeGreaterThanOrEqual(10);
      expect(s.inIndex).toBeLessThan(20);
      expect(s.outIndex).toBeGreaterThanOrEqual(0);
      expect(s.outIndex).toBeLessThan(6);
    }
  });
  it('handles tiny lists', () => {
    expect(pickSwap([1], [1], () => 0.99)).toEqual({ inIndex: 0, outIndex: 0 });
  });
});

describe('barn card', () => {
  it('says how many rest and lists a few species', () => {
    const t = barnCardBody(12, ['Apatosaurus', 'Dilophosaurus', 'Ankylosaurus', 'Gallimimus']);
    expect(t).toContain('12 dinos resting. Your strongest 20 roam outside.');
    expect(t).toContain('Apatosaurus, Dilophosaurus, Ankylosaurus and 9 more');
  });
  it('uses the singular and a neutral text when nobody rests', () => {
    expect(barnCardBody(1, ['Rex'])).toContain('1 dino resting.');
    expect(barnCardBody(0, [])).toContain('out roaming');
    expect(barnLabel(0)).toBe('BARN');
    expect(barnLabel(12)).toBe('12');
  });
});

describe('barn placement', () => {
  it('sits inside the plot, off every machine slot, and keeps the roam keep-out circle', () => {
    const half = PLOT_SIZE / 2;
    expect(Math.abs(BARN.x) + BARN.r).toBeLessThanOrEqual(half + 0.3);
    expect(Math.abs(BARN.z) + BARN.r).toBeLessThanOrEqual(half);
    expect(PLOT_AVOID.some((c) => c.x === BARN.x && c.z === BARN.z)).toBe(true);
  });
  it('has a door spot outside its keep-out circle and inside the plot', () => {
    const d = barnDoor();
    expect(Math.hypot(d.x - BARN.x, d.z - BARN.z)).toBeGreaterThan(BARN.r);
    expect(Math.abs(d.x)).toBeLessThan(PLOT_SIZE / 2);
  });
});

describe('squad attack styles', () => {
  it('maps a hit to its dino style, and to the plain lunge when the server names none', () => {
    const raptor = DINOS.find((d) => squadStyle(d.id) === 'quick')!;
    const flyer = DINOS.find((d) => squadStyle(d.id) === 'dive')!;
    const big = DINOS.find((d) => squadStyle(d.id) === 'heavy')!;
    expect(hitStyle(raptor.id)).toBe('quick');
    expect(hitStyle(flyer.id)).toBe('dive');
    expect(hitStyle(big.id)).toBe('heavy');
    expect(hitStyle(undefined)).toBe('steady');
    expect(hitStyle('unknown_dino')).toBe('steady');
  });
  it('quick is faster than steady, heavy slower; only heavy thumps', () => {
    expect(styleSpec('quick').total).toBeLessThan(styleSpec('steady').total);
    expect(styleSpec('heavy').total).toBeGreaterThan(styleSpec('steady').total);
    expect(styleSpec('heavy').thump).toBe(true);
    expect(styleSpec('steady').thump).toBe(false);
  });
  it('every style starts and ends at the follow spot and reaches the target at impact', () => {
    const f: LungeFrame = { reach: 0, y: 0, hop: 0, rear: 0, walk: 0 };
    for (const s of ['heavy', 'steady', 'quick', 'dive'] as const) {
      const spec = styleSpec(s);
      expect(lungeFrame(spec, 0, f).reach).toBeCloseTo(0, 5);
      expect(lungeFrame(spec, 1, f).reach).toBeCloseTo(0, 1);
      expect(lungeFrame(spec, spec.impact, f).reach).toBeGreaterThan(0.95);
    }
  });
  it('a flyer rises well above the ground before it swoops; ground dinos stay down', () => {
    const f: LungeFrame = { reach: 0, y: 0, hop: 0, rear: 0, walk: 0 };
    const dive = styleSpec('dive');
    expect(lungeFrame(dive, dive.windup, f).y).toBeGreaterThan(3);
    expect(lungeFrame(dive, dive.impact, f).y).toBeLessThan(0.1);
    for (const s of ['heavy', 'steady', 'quick'] as const) {
      for (let k = 0; k <= 10; k++) expect(lungeFrame(styleSpec(s), k / 10, f).y).toBe(0);
    }
  });
  it('heavy rears up during its wind-up', () => {
    const f: LungeFrame = { reach: 0, y: 0, hop: 0, rear: 0, walk: 0 };
    const h = styleSpec('heavy');
    expect(lungeFrame(h, h.windup, f).rear).toBeGreaterThan(0.9);
    expect(lungeFrame(h, h.windup, f).reach).toBeLessThan(0.05);
  });
});
