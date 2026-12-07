import { describe, expect, it } from 'vitest';
import { HEAR_RANGE, VoiceLimiter, busGains, midiHz, mulberry32, sliderGain, spatial, tierPitch } from './mix';
import { rumbleLevel, trackFor } from './tracks';

describe('volume maths', () => {
  it('uses a squared curve and clamps', () => {
    expect(sliderGain(0)).toBe(0);
    expect(sliderGain(1)).toBe(1);
    expect(sliderGain(0.5)).toBeCloseTo(0.25);
    expect(sliderGain(5)).toBe(1);
    expect(sliderGain(-1)).toBe(0);
    expect(sliderGain(NaN)).toBe(0);
  });
  it('mutes everything', () => {
    expect(busGains(1, 0.4, 0.7, true)).toEqual({ master: 0, music: 0, sfx: 0 });
    expect(busGains(1, 0.4, 0.7, false).music).toBeCloseTo(0.16);
  });
  it('raises the pitch by tier', () => {
    expect(tierPitch(1)).toBe(1);
    expect(tierPitch(2)).toBeGreaterThan(tierPitch(1));
    expect(tierPitch(99)).toBe(tierPitch(8));
    expect(tierPitch(0)).toBe(1);
  });
  it('midi to Hz', () => {
    expect(midiHz(69)).toBeCloseTo(440);
    expect(midiHz(57)).toBeCloseTo(220);
  });
  it('seeded randoms repeat', () => {
    const a = mulberry32(5);
    const b = mulberry32(5);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(mulberry32(6)()).not.toBe(mulberry32(5)());
  });
});

describe('spatial sound', () => {
  const l = { x: 0, z: 0, yaw: 0 };
  it('gets quieter with distance and silent beyond the range', () => {
    const near = spatial(l, 2, 0).gain;
    const mid = spatial(l, 20, 0).gain;
    const far = spatial(l, 39, 0).gain;
    expect(near).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(far);
    expect(spatial(l, HEAR_RANGE, 0).gain).toBe(0);
    expect(spatial(l, 500, 500).gain).toBe(0);
  });
  it('pans left and right from the camera', () => {
    // yaw 0: the camera looks toward -z, so +x is on the right.
    expect(spatial(l, 15, 0).pan).toBeGreaterThan(0.3);
    expect(spatial(l, -15, 0).pan).toBeLessThan(-0.3);
    expect(Math.abs(spatial(l, 0, -15).pan)).toBeLessThan(0.01);
    // Turn the camera a quarter: +x is now ahead or behind, +z on one side.
    const turned = { x: 0, z: 0, yaw: Math.PI / 2 };
    expect(Math.abs(spatial(turned, 15, 0).pan)).toBeLessThan(0.01);
    expect(spatial(turned, 0, 15).pan).toBeLessThan(-0.3);
  });
});

describe('voice limiter', () => {
  it('caps voices and lets louder sounds squeeze in', () => {
    const v = new VoiceLimiter(3);
    expect(v.request('a', 0, 1000, 0, 1)).toBe(true);
    expect(v.request('b', 0, 1000, 0, 1)).toBe(true);
    expect(v.request('c', 0, 1000, 0, 1)).toBe(true);
    expect(v.request('d', 0, 1000, 0, 1)).toBe(false);
    expect(v.request('e', 0, 1000, 0, 5)).toBe(true);
    expect(v.active).toBe(3);
  });
  it('frees voices when they end', () => {
    const v = new VoiceLimiter(1);
    expect(v.request('a', 0, 100, 0)).toBe(true);
    expect(v.request('b', 50, 100, 0)).toBe(false);
    expect(v.request('b', 150, 100, 0)).toBe(true);
  });
  it('rate-limits repeats of one sound only', () => {
    const v = new VoiceLimiter(24);
    expect(v.request('pick', 0, 100, 80)).toBe(true);
    expect(v.request('pick', 40, 100, 80)).toBe(false);
    expect(v.request('rock', 40, 100, 80)).toBe(true);
    expect(v.request('pick', 90, 100, 80)).toBe(true);
  });
  it('stays at the cap under a flood', () => {
    const v = new VoiceLimiter(24);
    let ok = 0;
    for (let i = 0; i < 200; i++) if (v.request(`s${i % 40}`, i, 2000, 0)) ok++;
    expect(ok).toBe(24);
  });
});

describe('music choice', () => {
  it('follows the region', () => {
    expect(trackFor('volcano')).toBe('volcano');
    expect(trackFor('jungle')).toBe('jungle');
    expect(trackFor('swamp')).toBe('swamp');
    expect(trackFor('volcano_mine')).toBe('volcano_mine');
    expect(trackFor('jungle_mine')).toBe('jungle_mine');
    expect(trackFor('swamp_mine')).toBe('swamp_mine');
  });
  it('is tense in the crater and falls back for unknown regions', () => {
    expect(trackFor('crater', 'open')).toBe('crater');
    expect(trackFor('crater')).toBe('crater');
    expect(trackFor('nowhere')).toBe('volcano');
  });
});

describe('rumble', () => {
  it('is off when calm and strongest in the crater', () => {
    expect(rumbleLevel('calm', 'crater')).toBe(0);
    expect(rumbleLevel('open', 'crater')).toBe(1);
    expect(rumbleLevel('open', 'volcano')).toBeGreaterThan(rumbleLevel('open', 'jungle'));
    expect(rumbleLevel('warning', 'volcano')).toBeLessThan(rumbleLevel('open', 'volcano'));
  });
});
