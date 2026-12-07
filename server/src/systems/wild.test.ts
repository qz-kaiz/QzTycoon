import { describe, expect, it } from 'vitest';
import {
  DINO_BY_ID,
  DINO_MAX_LEVEL,
  TAME_MAXED_DUST_PIECES,
  WILD_SPAWNS,
  MOB_SPAWNS,
  MOBS,
  dustForPiece,
  wildDinoDef,
  wildPool,
  type RegionId,
} from '@qztycoon/shared';
import { createMob, createWildMob, damageMob, isWild, knockBackMob, tickMob, type Mob, type MobTarget } from './mobs.js';
import { applyTame, tamerOfMob } from './wild.js';

const jungleSpawn = WILD_SPAWNS.find((s) => s.id === 'wj_1')!;
const volcanoSpawn = WILD_SPAWNS.find((s) => s.id === 'wv_1')!;
const rand = () => 0.5;
const at = (m: Mob, id: string, dx: number, dz: number, ko = false): MobTarget => ({ id, region: m.region as RegionId, x: m.x + dx, z: m.z + dz, ko });

function run(m: Mob, players: MobTarget[], from: number, ms: number, r: () => number = rand) {
  const attacks: { t: number; target: string }[] = [];
  const respawns: number[] = [];
  for (let t = from; t < from + ms; t += 50) {
    for (const e of tickMob(m, players, t, 0.05, r)) {
      if (e.kind === 'attack') attacks.push({ t, target: e.target });
      else respawns.push(t);
    }
  }
  return { attacks, respawns };
}

describe('wild dino creation', () => {
  it('uses a species from the island pool and its own stats', () => {
    for (const s of WILD_SPAWNS) {
      let i = 0;
      const seq = [0.1, 0.3, 0.6, 0.9, 0.2];
      const m = createWildMob(s, () => seq[i++ % seq.length]!);
      expect(isWild(m)).toBe(true);
      expect(DINO_BY_ID.has(m.species)).toBe(true);
      const d = DINO_BY_ID.get(m.species)!;
      expect(wildPool(s.island, d.rarity).map((x) => x.id)).toContain(m.species);
      expect(m.def).toEqual(wildDinoDef(m.species, s.island));
      expect(m.hp).toBe(m.def.hp);
      expect(m.maxHp).toBe(m.def.hp);
      expect(m.region).toBe(s.region);
    }
  });
});

describe('wild dino AI', () => {
  it('is passive: a player standing right next to it is never targeted', () => {
    const m = createWildMob(jungleSpawn, rand);
    const { attacks } = run(m, [at(m, 'p', 0, 0), at(m, 'q', 0.5, 0)], 0, 20_000);
    expect(attacks.length).toBe(0);
    expect(m.target).toBe('');
  });
  it('wanders within its wander radius', () => {
    const m = createWildMob(volcanoSpawn, rand);
    run(m, [], 0, 30_000);
    expect(Math.hypot(m.x - m.homeX, m.z - m.homeZ)).toBeLessThanOrEqual(m.def.wanderRadius + 0.5);
  });
  it('fights back against whoever hit it, and only them', () => {
    const m = createWildMob(volcanoSpawn, rand);
    const hitter = at(m, 'hitter', 1.2, 0);
    const bystander = at(m, 'bystander', -1.2, 0);
    expect(damageMob(m, 1, 'hitter', 0)).toBe(false);
    expect(m.target).toBe('hitter');
    const { attacks } = run(m, [hitter, bystander], 0, 6000);
    expect(attacks.length).toBeGreaterThanOrEqual(2);
    expect(attacks.every((a) => a.target === 'hitter')).toBe(true);
    expect(attacks[1]!.t - attacks[0]!.t).toBeGreaterThanOrEqual(m.def.attackMs - 50);
  });
  it('leash: dragged too far, it walks home, heals and forgets the damage', () => {
    const m = createWildMob(volcanoSpawn, rand);
    damageMob(m, 2, 'runner', 0);
    expect(m.damageBy.get('runner')).toBe(2);
    // The runner keeps moving away so the dino follows it beyond the leash.
    let t = 0;
    for (; t < 40_000 && !m.returning; t += 50) {
      const runner: MobTarget = { id: 'runner', region: m.region as RegionId, x: m.x + 3, z: m.z, ko: false };
      tickMob(m, [runner], t, 0.05, rand);
    }
    expect(m.returning).toBe(true);
    run(m, [], t, 20_000);
    expect(m.returning).toBe(false);
    expect(m.hp).toBe(m.maxHp);
    expect(m.damageBy.size).toBe(0);
  });
  it('heals when its attacker is knocked out or leaves', () => {
    const m = createWildMob(volcanoSpawn, rand);
    damageMob(m, 2, 'a', 0);
    run(m, [at(m, 'a', 1, 0, true)], 0, 30_000);
    expect(m.hp).toBe(m.maxHp);
    expect(m.target).toBe('');
    expect(m.damageBy.size).toBe(0);
  });
  it('tracks damage per player (capped by remaining hp) and kills at 0 hp', () => {
    const m = createWildMob(volcanoSpawn, rand);
    damageMob(m, 5, 'a', 0);
    damageMob(m, 3, 'b', 0);
    damageMob(m, 4, 'a', 0);
    expect(m.damageBy.get('a')).toBe(9);
    expect(m.damageBy.get('b')).toBe(3);
    expect(damageMob(m, 1e9, 'b', 100)).toBe(true);
    expect(m.alive).toBe(false);
    expect(m.damageBy.get('b')).toBe(3 + (m.maxHp - 12));
    expect(m.respawnAt).toBe(100 + m.def.respawnMs);
  });
  it('respawns later with a re-rolled species, a fresh def, full hp and no damage record', () => {
    // First roll lands on a common species; the respawn roll lands on an uncommon one.
    const seq = [0.1, 0.0, 0.9, 0.0];
    let i = 0;
    const m = createWildMob(volcanoSpawn, () => seq[i++ % seq.length]!);
    const first = m.species;
    damageMob(m, 1e9, 'a', 0);
    run(m, [], 0, m.def.respawnMs - 100, () => 0.95);
    expect(m.alive).toBe(false);
    const { respawns } = run(m, [], m.def.respawnMs - 100, 400, () => 0.95);
    expect(respawns.length).toBe(1);
    expect(m.alive).toBe(true);
    expect(m.species).not.toBe(first);
    expect(m.def).toEqual(wildDinoDef(m.species, 'volcano'));
    expect(m.hp).toBe(m.def.hp);
    expect(m.maxHp).toBe(m.def.hp);
    expect(m.damageBy.size).toBe(0);
  });
});

describe('taming', () => {
  it('goes to the top damager; a tie goes to the last hit', () => {
    const m = createWildMob(volcanoSpawn, rand);
    damageMob(m, 5, 'low', 0);
    damageMob(m, 9, 'top', 0);
    expect(tamerOfMob(m, 'low')).toBe('top');
    const n = createWildMob(volcanoSpawn, rand);
    damageMob(n, 5, 'a', 0);
    damageMob(n, 5, 'b', 0);
    expect(tamerOfMob(n, 'b')).toBe('b');
    expect(tamerOfMob(n, 'a')).toBe('a');
  });
  it('a squad hit counts for its owner (damage is credited to the owner id)', () => {
    const m = createWildMob(volcanoSpawn, rand);
    damageMob(m, 4, 'owner', 0); // pickaxe
    damageMob(m, 20, 'owner', 0); // squad hit, credited to the owner
    damageMob(m, 10, 'other', 0);
    expect(tamerOfMob(m, 'other')).toBe('owner');
  });
  it('adds a copy and levels up', () => {
    const p = { dinos: new Map<string, number>(), boneDust: 0 };
    expect(applyTame(p, 'stegosaurus')).toEqual({ kind: 'tamed', species: 'stegosaurus', level: 1 });
    expect(applyTame(p, 'stegosaurus')).toEqual({ kind: 'tamed', species: 'stegosaurus', level: 2 });
    expect(p.dinos.get('stegosaurus')).toBe(2);
    expect(p.boneDust).toBe(0);
  });
  it('gives bone dust instead at max level', () => {
    const p = { dinos: new Map([['stegosaurus', DINO_MAX_LEVEL]]), boneDust: 7 };
    const res = applyTame(p, 'stegosaurus');
    const dust = TAME_MAXED_DUST_PIECES * dustForPiece('stegosaurus');
    expect(dust).toBeGreaterThan(0);
    expect(res).toEqual({ kind: 'maxed', species: 'stegosaurus', dust });
    expect(p.dinos.get('stegosaurus')).toBe(DINO_MAX_LEVEL);
    expect(p.boneDust).toBe(7 + dust);
  });
});

describe('wild dino retarget and turn-around', () => {
  it('switches to the next-highest damager when its target is knocked out or leaves, and only then heals', () => {
    const m = createWildMob(volcanoSpawn, rand);
    damageMob(m, 9, 'top', 0);
    damageMob(m, 5, 'second', 0);
    damageMob(m, 1, 'third', 0);
    expect(m.target).toBe('top');
    const second = at(m, 'second', 1.2, 0);
    const third = at(m, 'third', -1.2, 0);
    // 'top' is knocked out: it turns on 'second'.
    run(m, [at(m, 'top', 3, 0, true), second, third], 0, 3000);
    expect(m.target).toBe('second');
    expect(m.returning).toBe(false);
    // 'second' leaves the room: 'third' is next.
    run(m, [third], 3000, 1000);
    expect(m.target).toBe('third');
    // Nobody left: it heads home.
    tickMob(m, [], 4000, 0.05, rand);
    expect(m.returning).toBe(true);
  });
  it('ignores damagers that are out of its leash or in another region', () => {
    const m = createWildMob(volcanoSpawn, rand);
    damageMob(m, 1, 'gone', 0);
    damageMob(m, 9, 'far', 0);
    damageMob(m, 5, 'other', 0);
    const far: MobTarget = { id: 'far', region: m.region as RegionId, x: m.homeX + m.def.leashRange + 5, z: m.homeZ, ko: false };
    const other: MobTarget = { id: 'other', region: 'volcano_mine', x: m.x, z: m.z, ko: false };
    tickMob(m, [far, other], 0, 0.05, rand);
    expect(m.target).toBe('');
    expect(m.returning).toBe(true);
  });
  it('a hit while it walks home makes it turn and fight again', () => {
    const m = createWildMob(volcanoSpawn, rand);
    damageMob(m, 2, 'a', 0);
    m.x += 5;
    run(m, [], 0, 500);
    expect(m.returning).toBe(true);
    expect(damageMob(m, 1, 'b', 600)).toBe(false);
    expect(m.returning).toBe(false);
    expect(m.target).toBe('b');
    const { attacks } = run(m, [at(m, 'b', 1.2, 0)], 600, 4000);
    expect(attacks.length).toBeGreaterThan(0);
    expect(attacks.every((a) => a.target === 'b')).toBe(true);
  });
});

describe('knockBackMob (War Hammer)', () => {
  it('pushes a slime straight away from the attacker and delays its next attack', () => {
    const spawn = MOB_SPAWNS.find((s) => s.kind === 'magma_slime')!;
    const m = createMob(spawn);
    m.nextAttackAt = 100;
    expect(knockBackMob(m, m.x - 2, m.z, 3, 600, 1000)).toBe(true);
    expect(Math.hypot(m.x - (spawn.x - 2), m.z - spawn.z)).toBeGreaterThan(4);
    expect(m.nextAttackAt).toBe(1600);
  });
  it('never moves or stuns a boss, or a dead mob', () => {
    const spawn = MOB_SPAWNS.find((s) => MOBS[s.kind].boss)!;
    const boss = createMob(spawn);
    expect(knockBackMob(boss, boss.x - 2, boss.z, 3, 600, 1000)).toBe(false);
    expect(boss.x).toBe(spawn.x);
    expect(boss.nextAttackAt).toBe(0);
    const dead = createMob(MOB_SPAWNS.find((s) => s.kind === 'magma_slime')!);
    dead.alive = false;
    expect(knockBackMob(dead, dead.x - 2, dead.z, 3, 600, 1000)).toBe(false);
  });
});
