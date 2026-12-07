import { describe, expect, it } from 'vitest';
import {
  BOMB_COOLDOWN_MS, BOMB_MAX, BOMB_PRICE, BOMB_RANGE, DINOS, PLOT_SLOTS, WEAPONS, canRide, plotLocalToWorld,
} from '@qztycoon/shared';
import { attackReady, inWeaponRange } from './combat.js';
import { checkBuyBombs, checkEquip, checkMount, checkThrow, inBlast, validWeapon } from './weapons.js';

describe('equip', () => {
  it('owned yes, not owned no, garbage ignored', () => {
    expect(checkEquip('pickaxe', [])).toEqual({ ok: true, weapon: 'pickaxe' });
    expect(checkEquip('hammer', ['war_hammer'])).toEqual({ ok: true, weapon: 'hammer' });
    expect(checkEquip('hammer', [])).toEqual({ ok: false, code: 'weapon_not_owned' });
    expect(checkEquip('crossbow', ['war_hammer'])).toEqual({ ok: false, code: 'weapon_not_owned' });
    expect(checkEquip('spoon', [])).toEqual({ ok: false, code: 'ignore' });
    expect(checkEquip(5, [])).toEqual({ ok: false, code: 'ignore' });
  });
  it('validWeapon falls back to the pickaxe', () => {
    expect(validWeapon('crossbow', ['war_hammer', 'crossbow'])).toBe('crossbow');
    expect(validWeapon('crossbow', ['war_hammer'])).toBe('pickaxe');
    expect(validWeapon('???', ['war_hammer'])).toBe('pickaxe');
  });
});

describe('weapon cooldown and range', () => {
  it('uses the weapon cooldown with the jitter allowance', () => {
    expect(attackReady(1200 - 50, 0, WEAPONS.hammer.cooldownMs)).toBe(true);
    expect(attackReady(1200 - 60, 0, WEAPONS.hammer.cooldownMs)).toBe(false);
    expect(attackReady(450, 0)).toBe(true);
    expect(attackReady(400, 0)).toBe(false);
  });
  it('reach is range + target radius + slack', () => {
    expect(inWeaponRange('pickaxe', 3 + 0.8 + 0.5, 0.8)).toBe(true);
    expect(inWeaponRange('pickaxe', 3 + 0.8 + 0.6, 0.8)).toBe(false);
    expect(inWeaponRange('crossbow', 15, 0.8)).toBe(true);
    expect(inWeaponRange('crossbow', 18, 0.8)).toBe(false);
    expect(inWeaponRange('hammer', 3.4 + 0.5, 0.5)).toBe(true);
  });
});

describe('buying bombs', () => {
  const rack = plotLocalToWorld(0, PLOT_SLOTS.weapon_rack!.x, PLOT_SLOTS.weapon_rack!.z);
  const base = { count: 3, owned: ['war_hammer'], bombs: 0, cash: BOMB_PRICE * 10, x: rack.x, z: rack.z, plot: 0 };
  it('buys what was asked', () => {
    expect(checkBuyBombs(base)).toEqual({ ok: true, n: 3, cost: 3 * BOMB_PRICE });
  });
  it('is locked without the hammer, needs a plot and the rack nearby', () => {
    expect(checkBuyBombs({ ...base, owned: [] })).toEqual({ ok: false, code: 'bombs_locked' });
    expect(checkBuyBombs({ ...base, plot: -1 })).toEqual({ ok: false, code: 'need_plot' });
    expect(checkBuyBombs({ ...base, x: rack.x + 30 })).toEqual({ ok: false, code: 'station_too_far' });
  });
  it('partial buys, full and too poor', () => {
    expect(checkBuyBombs({ ...base, count: 50, bombs: BOMB_MAX - 2 })).toMatchObject({ ok: true, n: 2 });
    expect(checkBuyBombs({ ...base, count: 50, cash: BOMB_PRICE * 1.5 })).toMatchObject({ ok: true, n: 1 });
    expect(checkBuyBombs({ ...base, bombs: BOMB_MAX })).toEqual({ ok: false, code: 'bombs_full' });
    expect(checkBuyBombs({ ...base, cash: BOMB_PRICE - 1 })).toEqual({ ok: false, code: 'bombs_too_poor' });
  });
  it('ignores bad counts', () => {
    for (const count of [0, -2, NaN, Infinity, '3', null, undefined]) expect(checkBuyBombs({ ...base, count })).toEqual({ ok: false, code: 'ignore' });
  });
});

describe('throwing bombs', () => {
  const base = { x: 5, z: 5, region: 'volcano_mine' as const, px: 0, pz: 0, ko: false, bombs: 2, now: 10_000, lastBombAt: 0 };
  it('lands where asked when in range', () => {
    const r = checkThrow({ ...base, px: 5, pz: 5 - 3 });
    expect(r.ok).toBe(true);
  });
  it('none, too far, cooldown, ko, garbage', () => {
    expect(checkThrow({ ...base, bombs: 0 })).toEqual({ ok: false, code: 'bomb_none' });
    expect(checkThrow({ ...base, x: BOMB_RANGE + 2 })).toEqual({ ok: false, code: 'bomb_too_far' });
    expect(checkThrow({ ...base, lastBombAt: base.now - BOMB_COOLDOWN_MS + 200 })).toEqual({ ok: false, code: 'ignore' });
    expect(checkThrow({ ...base, lastBombAt: base.now - BOMB_COOLDOWN_MS + 50 }).ok).toBe(true);
    expect(checkThrow({ ...base, ko: true })).toEqual({ ok: false, code: 'ignore' });
    expect(checkThrow({ ...base, x: NaN })).toEqual({ ok: false, code: 'ignore' });
    expect(checkThrow({ ...base, z: '1' })).toEqual({ ok: false, code: 'ignore' });
  });
  it('blast radius adds the body radius', () => {
    expect(inBlast(0, 0, 3.5, 0, 0.5)).toBe(true);
    expect(inBlast(0, 0, 3.6, 0, 0.5)).toBe(false);
  });
});

describe('mount rules', () => {
  const big = DINOS.find((d) => canRide(d.id))!.id;
  const small = DINOS.find((d) => !canRide(d.id))!.id;
  it('matrix', () => {
    expect(checkMount('nope', 1, true, true)).toEqual({ ok: false, code: 'ignore' });
    expect(checkMount(7, 1, true, true)).toEqual({ ok: false, code: 'ignore' });
    expect(checkMount(big, 0, true, true)).toEqual({ ok: false, code: 'mount_not_owned' });
    expect(checkMount(small, 1, true, true)).toEqual({ ok: false, code: 'mount_too_small' });
    expect(checkMount(big, 1, false, true)).toEqual({ ok: false, code: 'mount_no_saddles' });
    expect(checkMount(big, 1, true, false)).toEqual({ ok: false, code: 'mount_not_here' });
    expect(checkMount(big, 1, true, true)).toEqual({ ok: true, id: big });
  });
});
