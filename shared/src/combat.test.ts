import { describe, expect, it } from 'vitest';
import {
  BOMB_MAX,
  BOMB_PRICE,
  DINO_BY_ID,
  ISLAND_REGIONS,
  MINE_MONSTERS,
  MOBS,
  MOB_SPAWNS,
  MOUNT_SPEED_MULT,
  RARITIES,
  REGIONS,
  WEAPONS,
  WILD_RESPAWN_MS,
  WILD_TIER_ODDS,
  bombDamage,
  bombsAffordable,
  canRide,
  lineOfSight,
  mountRefusal,
  playerHitDamage,
  rollWildSpecies,
  seededRandom,
  tamerOf,
  weaponHitDamage,
  wildDinoDef,
  wildPool,
  type IslandId,
  type MobKind,
} from './index';

const ISLANDS: readonly IslandId[] = ['volcano', 'jungle', 'swamp'];

describe('mine monsters', () => {
  it('keeps the Phase 4 volcano spawn ids and gives every mine the same layout', () => {
    const ids = MOB_SPAWNS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['vm_slime_1', 'vm_slime_7', 'vm_bat_1', 'vm_bat_3', 'vm_golem']) expect(ids).toContain(id);
    for (const island of ISLANDS) {
      const spawns = MOB_SPAWNS.filter((s) => s.region === ISLAND_REGIONS[island].mine);
      expect(spawns).toHaveLength(11);
      const kinds = new Set(spawns.map((s) => s.kind));
      const set = MINE_MONSTERS[island];
      expect([...kinds].sort()).toEqual([set.small[0], set.fast[0], set.boss[0]].sort());
      expect(spawns.filter((s) => MOBS[s.kind].boss)).toHaveLength(1);
    }
    expect(ids).toContain('jm_golem');
    expect(ids).toContain('sm_titan');
  });
  it('scales monsters with each island', () => {
    const small = (i: IslandId) => MOBS[MINE_MONSTERS[i].small[0]];
    const boss = (i: IslandId) => MOBS[MINE_MONSTERS[i].boss[0]];
    expect(small('jungle').hp).toBeGreaterThanOrEqual(4 * small('volcano').hp);
    expect(small('swamp').hp).toBeGreaterThanOrEqual(12 * small('volcano').hp);
    expect(small('swamp').damage).toBeGreaterThan(small('jungle').damage);
    expect(boss('swamp').cash).toBeGreaterThan(boss('jungle').cash);
    expect(boss('jungle').cash).toBeGreaterThan(boss('volcano').cash);
    for (const kind of Object.keys(MOBS) as MobKind[]) {
      const m = MOBS[kind];
      expect(m.passive).toBe(kind === 'wild_dino');
      if (!m.passive) expect(m.aggroRange).toBeGreaterThan(0);
    }
  });
});

describe('wild dinos', () => {
  it('has species for every rarity an island can roll, from the right tiers', () => {
    for (const island of ISLANDS) {
      const odds = WILD_TIER_ODDS[island];
      for (const r of RARITIES) if ((odds[r] ?? 0) > 0) expect(wildPool(island, r).length, `${island} ${r}`).toBeGreaterThan(0);
      const rand = seededRandom(island.length * 7919);
      for (let i = 0; i < 300; i++) {
        const id = rollWildSpecies(island, rand);
        const d = DINO_BY_ID.get(id);
        expect(d, id).toBeDefined();
        expect(odds[d!.rarity] ?? 0, `${island} rolled ${d!.rarity}`).toBeGreaterThan(0);
      }
    }
    expect(wildPool('volcano', 'common').every((d) => d.home === 'volcano')).toBe(true);
  });
  it('makes wild dinos passive and tougher on harder islands', () => {
    const anyRare = wildPool('jungle', 'rare')[0]!.id;
    const jungle = wildDinoDef(anyRare, 'jungle');
    const swamp = wildDinoDef(anyRare, 'swamp');
    expect(jungle.passive).toBe(true);
    expect(jungle.aggroRange).toBe(0);
    expect(jungle.cash).toBe(0);
    expect(jungle.fossilChance).toBe(0);
    expect(swamp.hp).toBeGreaterThan(jungle.hp);
    expect(swamp.damage).toBeGreaterThan(jungle.damage);
    expect(jungle.respawnMs).toBe(WILD_RESPAWN_MS.jungle);
    const common = wildDinoDef(wildPool('volcano', 'common')[0]!.id, 'volcano');
    const uncommon = wildDinoDef(wildPool('volcano', 'uncommon')[0]!.id, 'volcano');
    expect(uncommon.hp).toBeGreaterThan(common.hp);
    expect(common.name.startsWith('Wild ')).toBe(true);
    // A new player (no squad, starter pickaxe) can beat a Volcano Common in well under a minute.
    expect(common.hp / (playerHitDamage(1, 0) * 2)).toBeLessThan(20);
  });
  it('lets the Phase 5 gate happen: some wild Epics in the Jungle are rideable', () => {
    expect(wildPool('jungle', 'epic').filter((d) => canRide(d.id)).length).toBeGreaterThanOrEqual(3);
    expect(wildPool('swamp', 'legendary').some((d) => canRide(d.id))).toBe(true);
  });
  it('gives the dino to the top damager, ties to the last hit', () => {
    expect(tamerOf(new Map([['a', 50], ['b', 80]]), 'a')).toBe('b');
    expect(tamerOf(new Map([['a', 80], ['b', 80]]), 'a')).toBe('a');
    expect(tamerOf(new Map([['a', 80], ['b', 80]]), 'b')).toBe('b');
    expect(tamerOf(new Map(), 'c')).toBe('c');
  });
});

describe('weapons and bombs', () => {
  it('scales every weapon from the pickaxe hit', () => {
    expect(weaponHitDamage('pickaxe', 5, 400)).toBe(playerHitDamage(5, 400));
    expect(weaponHitDamage('hammer', 5, 0)).toBe(Math.round(playerHitDamage(5, 0) * WEAPONS.hammer.damageMult));
    expect(WEAPONS.crossbow.range).toBeGreaterThan(WEAPONS.pickaxe.range * 3);
    expect(WEAPONS.crossbow.ranged).toBe(true);
    expect(WEAPONS.hammer.knockback).toBeGreaterThan(0);
    // DPS: the hammer trades speed for punch, the crossbow trades damage for reach.
    const dps = (w: keyof typeof WEAPONS) => (WEAPONS[w].damageMult * 1000) / WEAPONS[w].cooldownMs;
    expect(dps('hammer')).toBeGreaterThan(dps('pickaxe'));
    expect(dps('crossbow')).toBeLessThan(dps('pickaxe'));
    expect(bombDamage(5, 0)).toBeGreaterThan(weaponHitDamage('hammer', 5, 0));
  });
  it('caps bomb purchases by space and cash', () => {
    expect(bombsAffordable(3, 0, BOMB_PRICE * 10)).toBe(3);
    expect(bombsAffordable(3, BOMB_MAX - 1, BOMB_PRICE * 10)).toBe(1);
    expect(bombsAffordable(3, 0, BOMB_PRICE * 2.5)).toBe(2);
    expect(bombsAffordable(-4, 0, 1e9)).toBe(0);
    expect(bombsAffordable(Number.NaN, 0, 1e9)).toBe(0);
  });
  it('blocks shots through the volcano and mine pillars', () => {
    expect(lineOfSight('volcano', -30, 0, 30, 0)).toBe(false);
    expect(lineOfSight('volcano', 20, -10, 20, 10)).toBe(true);
    const pillar = REGIONS.volcano_mine.obstacles.find((o) => o.r >= 2.5)!;
    expect(lineOfSight('volcano_mine', pillar.x - 6, pillar.z, pillar.x + 6, pillar.z)).toBe(false);
    expect(lineOfSight('volcano_mine', pillar.x - 6, pillar.z + 5, pillar.x + 6, pillar.z + 5)).toBe(true);
  });
});

describe('riding', () => {
  it('needs a big Rare-or-better dino you own, saddles and an island surface', () => {
    const raptor = [...DINO_BY_ID.values()].find((d) => d.body === 'raptor')!.id;
    const big = [...DINO_BY_ID.values()].find((d) => canRide(d.id))!.id;
    const smallBig = [...DINO_BY_ID.values()].find((d) => d.body === 'longneck' && d.rarity === 'common')?.id;
    expect(canRide(raptor)).toBe(false);
    if (smallBig) expect(canRide(smallBig)).toBe(false);
    expect(mountRefusal('nope', 1, true, true)).toBe('unknown');
    expect(mountRefusal(big, 0, true, true)).toBe('not_owned');
    expect(mountRefusal(raptor, 1, true, true)).toBe('too_small');
    expect(mountRefusal(big, 1, false, true)).toBe('no_saddles');
    expect(mountRefusal(big, 1, true, false)).toBe('not_here');
    expect(mountRefusal(big, 1, true, true)).toBeNull();
    expect(MOUNT_SPEED_MULT).toBeGreaterThan(1);
  });
});

describe('squad attack styles', () => {
  it('gives every body type a style and keeps damage per second the same', async () => {
    const { DINOS } = await import('./dinos');
    const { SQUAD_STYLE_BY_BODY, SQUAD_ATTACK_MS, squadStyle, squadAttackMs, squadHitDamage, squadDinoDamage } = await import('./combat');
    const bodies = new Set(DINOS.map((d) => d.body));
    for (const b of bodies) expect(SQUAD_STYLE_BY_BODY[b]).toBeDefined();
    const byBody = (b: string) => DINOS.find((d) => d.body === b)!.id;
    expect(squadStyle(byBody('hunter'))).toBe('heavy');
    expect(squadStyle(byBody('raptor'))).toBe('quick');
    expect(squadStyle(byBody('flyer'))).toBe('dive');
    expect(squadAttackMs(byBody('hunter'))).toBeGreaterThan(squadAttackMs(byBody('raptor')));
    for (const d of DINOS) {
      for (const copies of [1, 5, 10]) {
        const perSecondBefore = squadDinoDamage(d.id, copies) * (1000 / SQUAD_ATTACK_MS);
        const perSecondNow = squadHitDamage(d.id, copies) * (1000 / squadAttackMs(d.id));
        // Rounding to whole damage points: within one point per hit.
        expect(Math.abs(perSecondNow - perSecondBefore)).toBeLessThanOrEqual(1000 / squadAttackMs(d.id) + 1e-9);
      }
    }
    expect(squadStyle('not_a_dino')).toBe('steady');
  });
});
