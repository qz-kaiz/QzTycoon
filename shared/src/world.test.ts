import { describe, expect, it } from 'vitest';
import {
  MOBS,
  MOB_SPAWNS,
  PLOT_COUNT,
  PORTALS,
  REGIONS,
  ROCK_COUNT,
  SURFACE_ROCK_COUNT,
  collideRegion,
  isOnPlot,
  isWalkable,
  maxHp,
  mineLayer,
  playerHitDamage,
  plotLayout,
  plotLocalToWorld,
  rockLayout,
  strength,
  theftAllowed,
  cleanSquad,
  squadPower,
  isOnPlot as onPlot,
} from './index';

describe('world layout', () => {
  it('puts every rock, mob spawn and portal on walkable ground in its region', () => {
    for (let i = 0; i < ROCK_COUNT; i++) {
      const r = rockLayout(i);
      expect(isWalkable(r.region, r.x, r.z), `rock ${i}`).toBe(true);
      expect(r.region).toBe(i < SURFACE_ROCK_COUNT ? 'volcano' : 'volcano_mine');
    }
    for (const s of MOB_SPAWNS) {
      expect(isWalkable(s.region, s.x, s.z), s.id).toBe(true);
      for (let i = SURFACE_ROCK_COUNT; i < ROCK_COUNT; i++) {
        const r = rockLayout(i);
        expect(Math.hypot(r.x - s.x, r.z - s.z), `${s.id} vs rock ${i}`).toBeGreaterThan(2.5);
      }
    }
    for (const p of PORTALS) {
      expect(isWalkable(p.to, p.toX, p.toZ), `${p.id} exit`).toBe(true);
      const c = collideRegion(p.region, p.x, p.z);
      expect(Math.hypot(c.x - p.x, c.z - p.z), `${p.id} reachable`).toBeLessThan(3);
    }
    const cave = PORTALS[0]!;
    for (let i = 0; i < SURFACE_ROCK_COUNT; i++) {
      const r = rockLayout(i);
      expect(Math.hypot(r.x - cave.x, r.z - cave.z), `cave vs rock ${i}`).toBeGreaterThan(4);
    }
    for (let p = 0; p < PLOT_COUNT; p++) expect(onPlot(p, cave.x, cave.z)).toBe(false);
    expect(isWalkable('volcano_mine', REGIONS.volcano_mine.spawn.x, REGIONS.volcano_mine.spawn.z)).toBe(true);
  });
  it('collides with mine walls and finds layers', () => {
    const o = REGIONS.volcano_mine.origin;
    const c = collideRegion('volcano_mine', o.x - 100, o.z - 5);
    expect(isWalkable('volcano_mine', c.x, c.z)).toBe(true);
    expect(mineLayer('volcano_mine', o.z + 10)).toBe(1);
    expect(mineLayer('volcano_mine', o.z + 60)).toBe(2);
    expect(mineLayer('volcano_mine', o.z + 100)).toBe(3);
    expect(mineLayer('volcano', 0)).toBe(0);
  });
  it('converts plot-local to world consistently with isOnPlot', () => {
    for (let p = 0; p < PLOT_COUNT; p++) {
      const w = plotLocalToWorld(p, 8, -8);
      expect(isOnPlot(p, w.x, w.z)).toBe(true);
      const c = plotLocalToWorld(p, 0, 0);
      expect(c.x).toBeCloseTo(plotLayout(p).x);
    }
  });
});

describe('combat rules', () => {
  it('scales strength with the square root of squad power', () => {
    expect(strength(0)).toBe(1);
    expect(maxHp(0)).toBe(100);
    expect(strength(9900)).toBeCloseTo(10);
    expect(playerHitDamage(1, 0)).toBe(8);
    expect(MOBS.lava_golem.boss).toBe(true);
  });
  it('applies the theft rule and cleans squads', () => {
    expect(theftAllowed(100, 100, 3)).toBe(true);
    expect(theftAllowed(300, 100, 3)).toBe(false);
    expect(theftAllowed(10, 0, 0)).toBe(false);
    const owned = new Map([['tyrannosaurus', 1], ['triceratops', 2]]);
    expect(cleanSquad(['tyrannosaurus', 'tyrannosaurus', 'nope', 'triceratops', 'stegosaurus'], (id) => owned.has(id))).toEqual(['tyrannosaurus', 'triceratops']);
    expect(squadPower(['tyrannosaurus'], owned)).toBeGreaterThan(0);
  });
});
