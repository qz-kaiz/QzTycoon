import { describe, expect, it } from 'vitest';
import { BOMB_MAX, BOMB_PRICE, BOMB_RANGE, DINOS, MOUNT_BODIES, MOUNT_SPEED_MULT, PLAYER_WALK_SPEED, WEAPONS, canRide } from '@qztycoon/shared';
import type { HitCandidate } from './combat';
import {
  bombButtonView,
  bombReticle,
  bombSlot,
  canThrowBomb,
  clampToRange,
  decideWeaponAttack,
  isWeaponRefusal,
  moveSpeed,
  pickMount,
  rideButtonState,
  seatOffset,
  squadWithoutMount,
  weaponForKey,
  weaponSlots,
} from './weapons';

const me = { x: 40, z: 0, region: 'volcano' as const };
const mob = (dx: number, z: number): HitCandidate => ({ kind: 'mob', id: 'm1', x: 40 + dx, z, radius: 0.5 });

describe('weapon bar', () => {
  it('lights owned slots, marks the equipped one and locks the rest', () => {
    const s = weaponSlots(['pickaxe', 'hammer'], 'hammer');
    expect(s.map((x) => x.state)).toEqual(['owned', 'equipped', 'locked']);
    expect(s[2]!.hint).toBe('Buy at your weapon rack');
    expect(s.map((x) => x.key)).toEqual(['1', '2', '3']);
  });
  it('treats the pickaxe as always owned and unknown ids as the pickaxe', () => {
    expect(weaponSlots([], 'nonsense').map((x) => x.state)).toEqual(['equipped', 'locked', 'locked']);
  });
  it('maps keys to weapons', () => {
    expect(weaponForKey('1')).toBe('pickaxe');
    expect(weaponForKey('3')).toBe('crossbow');
    expect(weaponForKey('4')).toBeNull();
  });
  it('bomb slot states', () => {
    expect(bombSlot(3, true).usable).toBe(true);
    expect(bombSlot(0, true).hint).toMatch(/weapon rack/);
    expect(bombSlot(0, false).hint).toMatch(/War Hammer/);
  });
});

describe('attack decisions', () => {
  it('attacks in range and waits for the weapon cooldown', () => {
    expect(decideWeaponAttack('pickaxe', mob(2, 0), me, 10_000, 0)).toEqual({ action: 'attack', target: 'm1' });
    expect(decideWeaponAttack('hammer', mob(2, 0), me, 500, 0)).toEqual({ action: 'cooldown' });
    expect(decideWeaponAttack('hammer', mob(2, 0), me, WEAPONS.hammer.cooldownMs, 0).action).toBe('attack');
  });
  it('uses each weapon range', () => {
    expect(decideWeaponAttack('pickaxe', mob(8, 0), me, 9999, 0).action).toBe('too_far');
    expect(decideWeaponAttack('crossbow', mob(8, 0), me, 9999, 0).action).toBe('attack');
    expect(decideWeaponAttack('crossbow', mob(WEAPONS.crossbow.range + 3, 0), me, 9999, 0).action).toBe('too_far');
  });
  it('does nothing without a target', () => {
    expect(decideWeaponAttack('pickaxe', null, me, 9999, 0)).toEqual({ action: 'none' });
  });
  it('blocks a crossbow shot through the volcano but not a melee swing', () => {
    // The volcano sits at the origin of Volcano Island: stand on one side, target the other.
    const t = { ...mob(0, 0), x: -12 };
    expect(decideWeaponAttack('crossbow', t, { ...me, x: -3 }, 9999, 0)).toEqual({ action: 'blocked', target: 'm1' });
    expect(decideWeaponAttack('crossbow', mob(-6, 0), me, 9999, 0).action).toBe('attack');
  });
});

describe('lava bombs', () => {
  it('flags the reticle red past the range', () => {
    expect(bombReticle(0, 0, 5, 0).valid).toBe(true);
    expect(bombReticle(0, 0, BOMB_RANGE, 0).valid).toBe(true);
    expect(bombReticle(0, 0, BOMB_RANGE + 0.5, 0).valid).toBe(false);
  });
  it('clamps to the range edge', () => {
    const c = clampToRange(0, 0, 30, 0);
    expect(c.x).toBeCloseTo(BOMB_RANGE);
    expect(clampToRange(0, 0, 3, 4)).toEqual({ x: 3, z: 4 });
  });
  it('checks bombs, range and cooldown before throwing', () => {
    const ok = bombReticle(0, 0, 4, 0);
    expect(canThrowBomb(0, ok, 99999, 0)).toEqual({ ok: false, reason: 'none' });
    expect(canThrowBomb(2, bombReticle(0, 0, 40, 0), 99999, 0)).toEqual({ ok: false, reason: 'too_far' });
    expect(canThrowBomb(2, ok, 100, 0)).toEqual({ ok: false, reason: 'cooldown' });
    expect(canThrowBomb(2, ok, 99999, 0)).toEqual({ ok: true });
  });
  it('bomb button: locked without the hammer, when full or too poor; else ready', () => {
    expect(bombButtonView(false, 0, 1e9).state).toBe('locked');
    expect(bombButtonView(false, 0, 1e9).action).toMatch(/War Hammer/);
    expect(bombButtonView(true, BOMB_MAX, 1e9).action).toMatch(/Full/);
    expect(bombButtonView(true, 0, BOMB_PRICE - 1).action).toMatch(/Need/);
    const ok = bombButtonView(true, 8, BOMB_PRICE * 5);
    expect(ok.state).toBe('ready');
    expect(ok.one).toBe(1);
    expect(ok.many).toBe(2);
  });
});

describe('riding', () => {
  const rideable = DINOS.filter((d) => canRide(d.id));
  const small = DINOS.find((d) => !canRide(d.id))!;
  it('ride button states', () => {
    const id = rideable[0]!.id;
    expect(rideButtonState(small.id, 1, true, true, '')).toBe('none');
    expect(rideButtonState(id, 0, true, true, '')).toBe('none');
    expect(rideButtonState(id, 1, false, true, '')).toBe('hint');
    expect(rideButtonState(id, 1, true, true, '')).toBe('ride');
    expect(rideButtonState(id, 1, true, true, id)).toBe('riding');
    expect(rideButtonState(id, 1, true, false, '')).toBe('blocked');
  });
  it('picks the last mount if still rideable, else the strongest', () => {
    const a = rideable[0]!.id;
    const b = rideable[1]!.id;
    expect(pickMount({ [a]: 1, [b]: 1 }, b)).toBe(b);
    expect(pickMount({ [a]: 1, [b]: 12 }, 'gone')).toBe(b);
    expect(pickMount({ [small.id]: 5 }, '')).toBe('');
    expect(pickMount({}, a)).toBe('');
  });
  it('mounted speed is faster', () => {
    expect(moveSpeed(false)).toBe(PLAYER_WALK_SPEED);
    expect(moveSpeed(true)).toBeCloseTo(PLAYER_WALK_SPEED * MOUNT_SPEED_MULT);
  });
  it('a ridden squad dino is not drawn twice', () => {
    expect(squadWithoutMount(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
    expect(squadWithoutMount(['a', 'b'], '')).toEqual(['a', 'b']);
  });
  it('seats differ per body type and grow with scale', () => {
    const box = { minY: 0, maxY: 4, minZ: -3, maxZ: 3 };
    const seats = MOUNT_BODIES.map((b) => seatOffset(b, box, 1, 1));
    for (const s of seats) {
      expect(s.y).toBeGreaterThan(3);
      expect(s.y).toBeLessThan(6);
      expect(Math.abs(s.z)).toBeLessThan(1);
    }
    expect(new Set(seats.map((s) => `${s.y.toFixed(2)}|${s.z.toFixed(2)}`)).size).toBeGreaterThan(3);
    expect(seatOffset('hunter', box, 1, 2).y).toBeCloseTo(seatOffset('hunter', box, 1, 1).y * 2);
  });
});

describe('notices', () => {
  it('knows the refusal codes', () => {
    expect(isWeaponRefusal('bombs_full')).toBe(true);
    expect(isWeaponRefusal('mount_no_saddles')).toBe(true);
    expect(isWeaponRefusal('mounted')).toBe(false);
    expect(isWeaponRefusal('weapon_equipped')).toBe(false);
  });
});
