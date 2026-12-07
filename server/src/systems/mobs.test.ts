import { describe, expect, it } from 'vitest';
import { MOBS, MOB_SPAWNS, PLAYER_RADIUS } from '@qztycoon/shared';
import { createMob, damageMob, tickMob, type MobTarget } from './mobs.js';

const spawn = MOB_SPAWNS.find((s) => s.id === 'vm_slime_3')!;
const def = MOBS.magma_slime;
const rand = () => 0.5;
const player = (id: string, dx: number, dz: number, ko = false): MobTarget => ({ id, region: 'volcano_mine', x: spawn.x + dx, z: spawn.z + dz, ko });

/** Runs the mob for `ms` in 50ms steps. Returns attack events. */
function run(m: ReturnType<typeof createMob>, players: MobTarget[], from: number, ms: number) {
  const attacks: { t: number; target: string; damage: number }[] = [];
  for (let t = from; t < from + ms; t += 50) {
    for (const e of tickMob(m, players, t, 0.05, rand)) if (e.kind === 'attack') attacks.push({ t, target: e.target, damage: e.damage });
  }
  return attacks;
}

describe('mob AI', () => {
  it('ignores far players and wanders near home', () => {
    const m = createMob(spawn);
    run(m, [player('a', def.aggroRange + 3, 0)], 0, 20_000);
    expect(m.target).toBe('');
    expect(Math.hypot(m.x - m.homeX, m.z - m.homeZ)).toBeLessThanOrEqual(3);
  });
  it('aggros the nearest valid player, chases and attacks on its interval', () => {
    const m = createMob(spawn);
    const near = player('near', 5, 0);
    const far = player('far', -6.5, 0);
    const ko = player('ko', 1, 0, true);
    const hits = run(m, [far, near, ko], 1000, 5000);
    expect(m.target).toBe('near');
    expect(hits.length).toBeGreaterThanOrEqual(3);
    expect(hits.every((h) => h.target === 'near' && h.damage === def.damage)).toBe(true);
    for (let i = 1; i < hits.length; i++) expect(hits[i]!.t - hits[i - 1]!.t).toBeGreaterThanOrEqual(def.attackMs - 50);
    expect(Math.hypot(m.x - near.x, m.z - near.z)).toBeLessThanOrEqual(def.reach + PLAYER_RADIUS);
  });
  it('ignores players in another region', () => {
    const m = createMob(spawn);
    const other: MobTarget = { ...player('x', 2, 0), region: 'volcano' };
    expect(run(m, [other], 0, 2000)).toEqual([]);
    expect(m.target).toBe('');
  });
  it('drops a knocked-out target', () => {
    const m = createMob(spawn);
    const a = player('a', 3, 0);
    run(m, [a], 0, 500);
    expect(m.target).toBe('a');
    a.ko = true;
    run(m, [a], 500, 200);
    expect(m.target).toBe('');
  });
  it('leashes home and heals to full', () => {
    const m = createMob(spawn);
    const runner = player('r', 4, 0);
    run(m, [runner], 0, 300);
    damageMob(m, 30, 'r', 300);
    // The player runs far away along +x; the mob follows until the leash, then gives up.
    let t = 400;
    for (; t < 30_000 && !m.returning; t += 50) {
      runner.x = Math.max(runner.x, m.x + 4);
      tickMob(m, [runner], t, 0.05, rand);
    }
    expect(m.returning).toBe(true);
    expect(m.target).toBe('');
    runner.x = spawn.x + 100;
    for (; t < 60_000 && m.returning; t += 50) tickMob(m, [runner], t, 0.05, rand);
    expect(m.returning).toBe(false);
    expect(m.hp).toBe(def.hp);
    expect(Math.hypot(m.x - m.homeX, m.z - m.homeZ)).toBeLessThan(0.5);
  });
  it('dies, stays dead until respawnMs, then returns with full hp at its spawn', () => {
    const m = createMob(spawn);
    m.x += 3;
    expect(damageMob(m, def.hp, 'a', 1000)).toBe(true);
    expect(m.alive).toBe(false);
    expect(damageMob(m, 5, 'a', 1001)).toBe(false);
    expect(tickMob(m, [player('a', 1, 0)], 1000 + def.respawnMs - 1, 0.05, rand)).toEqual([]);
    expect(m.alive).toBe(false);
    expect(tickMob(m, [], 1000 + def.respawnMs, 0.05, rand)).toEqual([{ kind: 'respawned', mob: m.id }]);
    expect(m).toMatchObject({ alive: true, hp: def.hp, x: spawn.x, z: spawn.z });
  });
  it('a hit makes an idle mob chase its attacker', () => {
    const m = createMob(spawn);
    damageMob(m, 5, 'sniper', 0);
    expect(m.target).toBe('sniper');
  });
  it('stays out of walls', () => {
    const m = createMob(MOB_SPAWNS.find((s) => s.id === 'vm_slime_1')!);
    const p2: MobTarget = { id: 'a', region: 'volcano_mine', x: m.x + 4, z: m.z - 20, ko: false };
    for (let t = 0; t < 4000; t += 50) tickMob(m, [p2], t, 0.05, rand);
    expect(m.z).toBeGreaterThanOrEqual(0);
  });
});
