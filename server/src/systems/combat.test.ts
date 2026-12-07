import { describe, expect, it } from 'vitest';
import {
  ATTACK_COOLDOWN_MS, BUTTON_RANGE, DINO_MAX_LEVEL, INTRUDER_ALERT_MS, MELEE_RANGE, MINE_ORIGIN, PLAYER_RADIUS, PORTALS, PORTAL_RANGE,
  REGEN_DELAY_MS, REGEN_PER_S, REGIONS, VAULT_THEFT_COOLDOWN_MS, VAULT_THEFT_SHARE, PLOT_SLOTS, dustPrice, plotLayout, plotLocalToWorld,
} from '@qztycoon/shared';
import {
  applyDamage, attackReady, borderBlocks, canHitMob, canHitPlayer, checkPortal, checkVaultSteal, inMeleeRange, plotAt, regenHp, scaleHp,
  squadDamage, stealDino, transferOre,
} from './combat.js';

const mine = REGIONS.volcano_mine.spawn;
const p = (id: string, region: 'volcano' | 'volcano_mine', x: number, z: number, ko = false) => ({ id, region, x, z, ko });
const noBorders = () => false;

describe('who can hit whom', () => {
  it('allows pvp anywhere in the mine', () => {
    expect(canHitPlayer(p('a', 'volcano_mine', mine.x, mine.z), p('b', 'volcano_mine', mine.x + 2, mine.z), noBorders)).toEqual({ ok: true });
  });
  it('refuses off-plot pvp on the surface', () => {
    expect(canHitPlayer(p('a', 'volcano', 20, 0), p('b', 'volcano', 21, 0), noBorders)).toEqual({ ok: false, code: 'attack_no_pvp' });
  });
  it('allows pvp on a plot square only without borders and only if both are on it', () => {
    const l = plotLayout(2);
    const a = p('a', 'volcano', l.x, l.z);
    const b = p('b', 'volcano', l.x + 1, l.z);
    expect(canHitPlayer(a, b, noBorders)).toEqual({ ok: true });
    expect(canHitPlayer(a, b, (i) => i === 2)).toEqual({ ok: false, code: 'attack_no_pvp' });
    expect(canHitPlayer(a, p('c', 'volcano', 20, 0), noBorders)).toEqual({ ok: false, code: 'attack_no_pvp' });
    const other = plotLayout(5);
    expect(canHitPlayer(a, p('d', 'volcano', other.x, other.z), noBorders)).toEqual({ ok: false, code: 'attack_no_pvp' });
  });
  it('refuses across regions, on ko, and on yourself', () => {
    expect(canHitPlayer(p('a', 'volcano', 0, 0), p('b', 'volcano_mine', mine.x, mine.z), noBorders)).toEqual({ ok: false, code: 'ignore' });
    expect(canHitPlayer(p('a', 'volcano_mine', mine.x, mine.z), p('b', 'volcano_mine', mine.x, mine.z, true), noBorders)).toEqual({ ok: false, code: 'ignore' });
    expect(canHitPlayer(p('a', 'volcano_mine', mine.x, mine.z, true), p('b', 'volcano_mine', mine.x, mine.z), noBorders)).toEqual({ ok: false, code: 'ignore' });
    expect(canHitPlayer(p('a', 'volcano_mine', mine.x, mine.z), p('a', 'volcano_mine', mine.x, mine.z), noBorders)).toEqual({ ok: false, code: 'ignore' });
  });
  it('lets anyone in the mob region hit a live mob', () => {
    const mob = { region: 'volcano_mine', alive: true };
    expect(canHitMob(p('a', 'volcano_mine', 0, 0), mob)).toBe(true);
    expect(canHitMob(p('a', 'volcano', 0, 0), mob)).toBe(false);
    expect(canHitMob(p('a', 'volcano_mine', 0, 0), { ...mob, alive: false })).toBe(false);
    expect(canHitMob(p('a', 'volcano_mine', 0, 0, true), mob)).toBe(false);
  });
});

describe('cooldown, range, damage', () => {
  it('enforces the swing cooldown with jitter', () => {
    expect(attackReady(1000, 1000 - ATTACK_COOLDOWN_MS)).toBe(true);
    expect(attackReady(1000, 1000 - ATTACK_COOLDOWN_MS + 40)).toBe(true);
    expect(attackReady(1000, 1000 - ATTACK_COOLDOWN_MS + 200)).toBe(false);
  });
  it('checks melee range with the target radius', () => {
    expect(inMeleeRange(MELEE_RANGE + PLAYER_RADIUS, PLAYER_RADIUS)).toBe(true);
    expect(inMeleeRange(MELEE_RANGE + 2 + 0.6, 2)).toBe(false);
    expect(inMeleeRange(MELEE_RANGE + 2 + 0.4, 2)).toBe(true);
  });
  it('applies damage down to zero once', () => {
    expect(applyDamage(10, 3)).toEqual({ hp: 7, killed: false });
    expect(applyDamage(10, 30)).toEqual({ hp: 0, killed: true });
    expect(applyDamage(0, 5)).toEqual({ hp: 0, killed: false });
  });
  it('regenerates only after the combat delay', () => {
    expect(regenHp(50, 100, 0, REGEN_DELAY_MS - 1, 1)).toBe(50);
    expect(regenHp(50, 100, 0, REGEN_DELAY_MS, 1)).toBeCloseTo(50 + REGEN_PER_S * 100);
    expect(regenHp(99, 100, 0, 1e6, 10)).toBe(100);
  });
  it('scales hp to a new max', () => {
    expect(scaleHp(50, 100, 200)).toBe(100);
    expect(scaleHp(100, 100, 50)).toBe(50);
    expect(scaleHp(0.1, 100, 100)).toBeGreaterThanOrEqual(1);
  });
  it('sums squad dino damage', () => {
    const dinos = new Map([['stegosaurus', 1], ['allosaurus', 1]]);
    const d = squadDamage(['stegosaurus', 'allosaurus'], dinos);
    expect(d).toBeGreaterThan(0);
    expect(squadDamage([], dinos)).toBe(0);
  });
});

describe('knockout loot', () => {
  it('moves ore to the killer up to their room, loses the rest', () => {
    const victim = new Map([['stone', 6], ['gold', 3]]);
    const killer = new Map([['stone', 1]]);
    expect(transferOre(victim, killer, 5)).toBe(9);
    expect(victim.size).toBe(0);
    expect([...killer.values()].reduce((a, b) => a + b, 0)).toBe(6);
  });
  it('loses everything to a mob', () => {
    const victim = new Map([['stone', 6]]);
    expect(transferOre(victim, null, 0)).toBe(6);
    expect(victim.size).toBe(0);
  });
  it('steals a whole species from the squad', () => {
    const vd = new Map([['stegosaurus', 3], ['allosaurus', 1]]);
    const squad = ['stegosaurus', 'allosaurus'];
    const kd = new Map([['stegosaurus', 1]]);
    const t = stealDino(vd, squad, kd, () => 0)!;
    expect(t).toMatchObject({ id: 'stegosaurus', copies: 3, overflow: 0, dust: 0 });
    expect(vd.has('stegosaurus')).toBe(false);
    expect(squad).toEqual(['allosaurus']);
    expect(kd.get('stegosaurus')).toBe(4);
  });
  it('turns copies over the max level into dust', () => {
    const vd = new Map([['stegosaurus', 4]]);
    const kd = new Map([['stegosaurus', DINO_MAX_LEVEL - 1]]);
    const t = stealDino(vd, ['stegosaurus'], kd, () => 0.99)!;
    expect(kd.get('stegosaurus')).toBe(DINO_MAX_LEVEL);
    expect(t.overflow).toBe(3);
    expect(t.dust).toBe(3 * dustPrice('stegosaurus'));
  });
  it('steals nothing from an empty squad', () => {
    expect(stealDino(new Map(), [], new Map(), () => 0)).toBeNull();
  });
});

describe('vault theft', () => {
  const l = plotLayout(3);
  const v = plotLocalToWorld(3, PLOT_SLOTS.vault!.x, PLOT_SLOTS.vault!.z);
  const base = {
    region: 'volcano' as const, ko: false, x: v.x, z: v.z, thiefPlot: 0, plot: 3,
    hasOwner: () => true, owned: () => [] as string[], vault: () => 1000, lastStolenAt: () => 0, now: 1e6,
  };
  it('takes the share', () => {
    expect(checkVaultSteal(base)).toEqual({ ok: true, plot: 3, amount: Math.floor(1000 * VAULT_THEFT_SHARE) });
  });
  it('refuses bad plots, own plot, mine, ko', () => {
    for (const plot of [-1, 99, 1.5, '3', null]) expect(checkVaultSteal({ ...base, plot })).toEqual({ ok: false, code: 'ignore' });
    expect(checkVaultSteal({ ...base, thiefPlot: 3 })).toEqual({ ok: false, code: 'ignore' });
    expect(checkVaultSteal({ ...base, region: 'volcano_mine' })).toEqual({ ok: false, code: 'ignore' });
    expect(checkVaultSteal({ ...base, ko: true })).toEqual({ ok: false, code: 'ignore' });
    expect(checkVaultSteal({ ...base, hasOwner: () => false })).toEqual({ ok: false, code: 'ignore' });
  });
  it('checks range, borders, cooldown and an empty vault', () => {
    expect(checkVaultSteal({ ...base, x: v.x + BUTTON_RANGE + 1 })).toEqual({ ok: false, code: 'vault_steal_too_far' });
    expect(checkVaultSteal({ ...base, owned: () => ['borders'] })).toEqual({ ok: false, code: 'vault_steal_protected' });
    expect(checkVaultSteal({ ...base, lastStolenAt: () => base.now - 1000 })).toEqual({ ok: false, code: 'vault_steal_cooldown' });
    expect(checkVaultSteal({ ...base, lastStolenAt: () => base.now - VAULT_THEFT_COOLDOWN_MS })).toMatchObject({ ok: true });
    expect(checkVaultSteal({ ...base, vault: () => 3 })).toEqual({ ok: false, code: 'vault_empty' });
  });
  it('has a sane intruder alert interval', () => {
    expect(INTRUDER_ALERT_MS).toBeGreaterThan(0);
    expect(l.index).toBe(3);
  });
});

describe('borders', () => {
  it('blocks non-owners from a bordered plot square only', () => {
    const l = plotLayout(4);
    const has = (i: number) => i === 4;
    expect(plotAt(l.x, l.z)).toBe(4);
    expect(borderBlocks(l.x, l.z, 1, has)).toBe(true);
    expect(borderBlocks(l.x, l.z, 4, has)).toBe(false);
    expect(borderBlocks(20, 0, 1, has)).toBe(false);
    expect(borderBlocks(l.spawnX, l.spawnZ, 1, has)).toBe(false);
  });
});

describe('portals', () => {
  const inP = PORTALS.find((x) => x.id === 'volcano_mine_in')!;
  const outP = PORTALS.find((x) => x.id === 'volcano_mine_out')!;
  it('works inside range in the portal region', () => {
    const r = checkPortal(p('a', 'volcano', inP.x + 1, inP.z), inP.id);
    expect(r).toMatchObject({ ok: true });
    expect(checkPortal(p('a', 'volcano_mine', MINE_ORIGIN.x, 2), outP.id)).toMatchObject({ ok: true });
  });
  it('refuses too far, wrong region, unknown ids and ko', () => {
    expect(checkPortal(p('a', 'volcano', inP.x + PORTAL_RANGE + 2, inP.z), inP.id)).toEqual({ ok: false, code: 'portal_too_far' });
    expect(checkPortal(p('a', 'volcano_mine', mine.x, mine.z), inP.id)).toEqual({ ok: false, code: 'ignore' });
    expect(checkPortal(p('a', 'volcano', inP.x, inP.z), 'nope')).toEqual({ ok: false, code: 'ignore' });
    expect(checkPortal(p('a', 'volcano', inP.x, inP.z), 5)).toEqual({ ok: false, code: 'ignore' });
    expect(checkPortal(p('a', 'volcano', inP.x, inP.z, true), inP.id)).toEqual({ ok: false, code: 'ignore' });
  });
});
