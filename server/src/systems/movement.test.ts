import { describe, expect, it } from 'vitest';
import { JUMP_MAX_HEIGHT, REGIONS, VOLCANO_RADIUS, WORLD_RADIUS } from '@qztycoon/shared';
import { MAX_BUDGET, MAX_SPEED, MAX_Y, RateLimiter, applyMove, createMotion, spawnPosition } from './movement.js';

/** Tests walk along x on a line clear of the volcano. */
const Z = 20;
const mk = (now = 0) => createMotion(0, 0, Z, 0, now);

describe('applyMove', () => {
  it('accepts a normal walking move', () => {
    const s = mk(0);
    const r = applyMove(s, { x: 0.4, y: 0, z: Z, rotY: 1 }, 50);
    expect(r.ok).toBe(true);
    expect(s.x).toBeCloseTo(0.4);
    expect(s.rotY).toBeCloseTo(1);
  });

  it('sustains walking speed at 20 Hz', () => {
    const s = mk(0);
    for (let i = 1; i <= 100; i++) {
      const r = applyMove(s, { x: i * 0.4, y: 0, z: Z, rotY: 0 }, i * 50); // 8 b/s
      expect(r.ok).toBe(true);
    }
  });

  it('rejects a teleport and leaves position unchanged', () => {
    const s = mk(0);
    const r = applyMove(s, { x: 40, y: 0, z: Z, rotY: 0 }, 50);
    expect(r).toEqual({ ok: false, reason: 'too_fast' });
    expect(s.x).toBe(0);
  });

  it('does not let idling bank unlimited budget', () => {
    const s = mk(0);
    const r = applyMove(s, { x: MAX_BUDGET + 5, y: 0, z: Z, rotY: 0 }, 60_000);
    expect(r.ok).toBe(false);
  });

  it('rejects flooding with tiny moves faster than max speed', () => {
    const s = mk(0);
    let rejected = 0;
    for (let i = 1; i <= 200; i++) {
      // 1 block every 1 ms = 1000 b/s
      if (!applyMove(s, { x: i, y: 0, z: Z, rotY: 0 }, i).ok) rejected++;
    }
    expect(rejected).toBeGreaterThan(0);
    expect(s.x).toBeLessThan(MAX_BUDGET + MAX_SPEED * 0.3);
  });

  it.each([
    [null],
    [undefined],
    ['x'],
    [{}],
    [{ x: NaN, y: 0, z: Z, rotY: 0 }],
    [{ x: 0, y: Infinity, z: Z, rotY: 0 }],
    [{ x: '1', y: 0, z: Z, rotY: 0 }],
    [{ x: 0, y: 0, z: 0 }],
  ])('rejects invalid payload %j', (payload) => {
    const s = mk(0);
    expect(applyMove(s, payload, 50)).toEqual({ ok: false, reason: 'invalid' });
    expect(s.x).toBe(0);
  });

  it('rejects moves past the island edge and clamps to the ground', () => {
    const s = createMotion(WORLD_RADIUS - 0.1, 0, 0, 0, 0);
    expect(applyMove(s, { x: 1e9, y: 1, z: 0, rotY: 0 }, 50)).toEqual({ ok: false, reason: 'blocked' });
    expect(applyMove(s, { x: WORLD_RADIUS, y: 1, z: 0, rotY: 0 }, 60).ok).toBe(true);
    expect(s.x).toBeCloseTo(WORLD_RADIUS, 5);
    expect(s.y).toBe(1);
    applyMove(s, { x: WORLD_RADIUS, y: -20, z: 0, rotY: 0 }, 100);
    expect(s.y).toBe(0);
  });

  it('keeps players out of the volcano', () => {
    const s = createMotion(VOLCANO_RADIUS + 0.2, 0, 0, 0, 0);
    expect(applyMove(s, { x: VOLCANO_RADIUS, y: 0, z: 0, rotY: 0 }, 50).ok).toBe(true);
    expect(applyMove(s, { x: VOLCANO_RADIUS - 0.4, y: 0, z: 0, rotY: 0 }, 100)).toEqual({ ok: false, reason: 'blocked' });
    expect(s.x).toBeCloseTo(VOLCANO_RADIUS, 5);
  });

  it('validates against the mine region (rect and pillars) and the veto', () => {
    const sp = REGIONS.volcano_mine.spawn;
    const s = createMotion(sp.x, 0, sp.z, 0, 0);
    expect(applyMove(s, { x: sp.x + 1, y: 0, z: sp.z, rotY: 0 }, 1000, 'volcano_mine').ok).toBe(true);
    // The island is walkable only as the island: the same spot is out of bounds there.
    expect(applyMove(s, { x: sp.x + 1.5, y: 0, z: sp.z, rotY: 0 }, 2000, 'volcano')).toEqual({ ok: false, reason: 'blocked' });
    // Out the back of the cavern.
    expect(applyMove(s, { x: sp.x + 1, y: 0, z: -3, rotY: 0 }, 3000, 'volcano_mine')).toEqual({ ok: false, reason: 'blocked' });
    expect(applyMove(s, { x: sp.x + 1.2, y: 0, z: sp.z, rotY: 0 }, 4000, 'volcano_mine', () => true)).toEqual({ ok: false, reason: 'blocked' });
    expect(applyMove(s, { x: sp.x + 1.2, y: 0, z: sp.z, rotY: 0 }, 5000, 'volcano_mine', () => false).ok).toBe(true);
  });

  it('accepts a full jump but rejects flying', () => {
    const s = mk(0);
    expect(applyMove(s, { x: 0, y: JUMP_MAX_HEIGHT, z: Z, rotY: 0 }, 50).ok).toBe(true);
    expect(applyMove(s, { x: 0, y: MAX_Y + 0.5, z: Z, rotY: 0 }, 100)).toEqual({ ok: false, reason: 'too_high' });
    expect(s.y).toBeCloseTo(JUMP_MAX_HEIGHT, 5);
  });
});

describe('RateLimiter', () => {
  it('drops messages beyond the per-window limit and resets', () => {
    const l = new RateLimiter(3);
    expect([0, 1, 2, 3, 4].map((t) => l.allow(t))).toEqual([true, true, true, false, false]);
    expect(l.allow(1000)).toBe(true);
  });
});

describe('spawnPosition', () => {
  it('places slots on the ring at y=0', () => {
    const a = spawnPosition(0, 8, 20);
    const b = spawnPosition(4, 8, 20);
    expect(a).toEqual({ x: 20, y: 0, z: 0 });
    expect(b.x).toBeCloseTo(-20);
    expect(Math.hypot(b.x, b.z)).toBeCloseTo(20);
  });
});

describe('applyMove with a speed multiplier (riding)', () => {
  it('lets a mount go faster than walking, but not faster than its own limit', () => {
    const fast = MAX_SPEED * 1.6;
    const walk = createMotion(0, 0, Z, 0, 0);
    const ride = createMotion(0, 0, Z, 0, 0);
    let walkRejected = 0;
    let rideRejected = 0;
    let tooFast = 0;
    for (let i = 1; i <= 40; i++) {
      const x = ((fast * 0.9) * i) / 20; // 90% of the mounted limit
      if (!applyMove(walk, { x, y: 0, z: Z, rotY: 0 }, i * 50).ok) walkRejected++;
      if (!applyMove(ride, { x, y: 0, z: Z, rotY: 0 }, i * 50, 'volcano', undefined, 1.6).ok) rideRejected++;
    }
    expect(walkRejected).toBeGreaterThan(0);
    expect(rideRejected).toBe(0);
    const cheat = createMotion(0, 0, Z, 0, 0);
    for (let i = 1; i <= 40; i++) {
      if (!applyMove(cheat, { x: (fast * 1.5 * i) / 20, y: 0, z: Z, rotY: 0 }, i * 50, 'volcano', undefined, 1.6).ok) tooFast++;
    }
    expect(tooFast).toBeGreaterThan(0);
  });
});
