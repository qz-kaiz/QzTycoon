import { describe, expect, it } from 'vitest';
import {
  DINO_SHOP_POS,
  ISLANDS,
  ISLAND_CENTERS,
  ISLAND_RADIUS,
  ISLAND_REGIONS,
  ORE_ISLAND,
  WILD_SPAWNS,
  WILD_WANDER_RADIUS,
  travelCheck,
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
      if (i < SURFACE_ROCK_COUNT) expect(r.region).toBe('volcano');
      // A rock's ore belongs to the island of its region.
      expect(ORE_ISLAND[r.ore], `rock ${i} ore`).toBe(REGIONS[r.region].island);
    }
    // Rock indices of Phase 2 to 4 never move (saves and state keep them).
    for (let i = SURFACE_ROCK_COUNT; i < SURFACE_ROCK_COUNT + 15; i++) expect(rockLayout(i).region).toBe('volcano_mine');
    for (const s of MOB_SPAWNS) {
      expect(isWalkable(s.region, s.x, s.z), s.id).toBe(true);
      for (let i = 0; i < ROCK_COUNT; i++) {
        const r = rockLayout(i);
        if (r.region !== s.region) continue;
        expect(Math.hypot(r.x - s.x, r.z - s.z), `${s.id} vs rock ${i}`).toBeGreaterThan(2.5);
      }
    }
    for (const p of PORTALS) {
      expect(isWalkable(p.to, p.toX, p.toZ), `${p.id} exit`).toBe(true);
      const c = collideRegion(p.region, p.x, p.z);
      expect(Math.hypot(c.x - p.x, c.z - p.z), `${p.id} reachable`).toBeLessThan(3);
    }
    const cave = PORTALS.find((p) => p.id === 'volcano_mine_in')!;
    for (let i = 0; i < SURFACE_ROCK_COUNT; i++) {
      const r = rockLayout(i);
      expect(Math.hypot(r.x - cave.x, r.z - cave.z), `cave vs rock ${i}`).toBeGreaterThan(4);
    }
    for (let p = 0; p < PLOT_COUNT; p++) expect(onPlot(p, cave.x, cave.z)).toBe(false);
    expect(isWalkable('volcano_mine', REGIONS.volcano_mine.spawn.x, REGIONS.volcano_mine.spawn.z)).toBe(true);
  });
  it('keeps the outer islands clear around rocks, trees, docks, caves and wild dinos', () => {
    const d = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
    for (const island of ['jungle', 'swamp'] as const) {
      const region = REGIONS[ISLAND_REGIONS[island].surface];
      const c = ISLAND_CENTERS[island];
      const rocks = Array.from({ length: ROCK_COUNT }, (_, i) => rockLayout(i)).filter((r) => r.region === region.id);
      const wild = WILD_SPAWNS.filter((w) => w.region === region.id);
      const cave = PORTALS.find((p) => p.region === region.id)!;
      const { dock, arrive } = ISLANDS[island];
      expect(rocks.length).toBeGreaterThanOrEqual(12);
      expect(wild.length).toBeGreaterThanOrEqual(6);
      expect(cave).toBeDefined();
      expect(isWalkable(region.id, dock.x, dock.z), `${island} dock`).toBe(true);
      expect(isWalkable(region.id, arrive.x, arrive.z), `${island} arrive`).toBe(true);
      expect(region.spawn).toEqual(arrive);
      for (const r of rocks) {
        for (const o of region.obstacles) expect(d(r, o), `${island} rock ${r.index} vs obstacle`).toBeGreaterThan(o.r + 1.8);
        expect(d(r, arrive), `${island} rock ${r.index} vs arrival`).toBeGreaterThan(6);
        expect(d(r, cave), `${island} rock ${r.index} vs cave`).toBeGreaterThan(4.5);
        expect(d(r, c), `${island} rock ${r.index} vs shore`).toBeLessThan(ISLAND_RADIUS - 3);
      }
      for (const w of wild) {
        expect(isWalkable(region.id, w.x, w.z), w.id).toBe(true);
        for (const o of region.obstacles) expect(d(w, o), `${w.id} vs obstacle`).toBeGreaterThan(o.r + 3);
        for (const r of rocks) expect(d(w, r), `${w.id} vs rock ${r.index}`).toBeGreaterThan(4);
        expect(d(w, arrive), `${w.id} vs arrival`).toBeGreaterThan(8);
        expect(d(w, cave), `${w.id} vs cave`).toBeGreaterThan(8);
        expect(d(w, c), `${w.id} vs shore`).toBeLessThan(ISLAND_RADIUS - 3 - WILD_WANDER_RADIUS);
      }
    }
    // Volcano Island: wild dinos stay off plots, the dock and the dino shop; the dock is off plots.
    const volcanoRocks = Array.from({ length: SURFACE_ROCK_COUNT }, (_, i) => rockLayout(i));
    for (const w of WILD_SPAWNS.filter((s) => s.region === 'volcano')) {
      for (let p = 0; p < PLOT_COUNT; p++) expect(onPlot(p, w.x, w.z), `${w.id} on plot ${p}`).toBe(false);
      expect(d(w, ISLANDS.volcano.dock)).toBeGreaterThan(10);
      expect(d(w, DINO_SHOP_POS)).toBeGreaterThan(10);
      for (const r of volcanoRocks) expect(d(w, r)).toBeGreaterThan(5);
    }
    for (let p = 0; p < PLOT_COUNT; p++) {
      expect(onPlot(p, ISLANDS.volcano.dock.x, ISLANDS.volcano.dock.z)).toBe(false);
      expect(onPlot(p, ISLANDS.volcano.arrive.x, ISLANDS.volcano.arrive.z)).toBe(false);
    }
    expect(isWalkable('volcano', ISLANDS.volcano.dock.x, ISLANDS.volcano.dock.z)).toBe(true);
    expect(new Set(WILD_SPAWNS.map((w) => w.id)).size).toBe(WILD_SPAWNS.length);
  });
  it('gates boat travel by dock, power and ticket', () => {
    const vd = ISLANDS.volcano.dock;
    expect(travelCheck('nope', 'volcano', vd.x, vd.z, [], 1e9, 1e12)).toEqual({ ok: false, reason: 'unknown' });
    expect(travelCheck('jungle', 'volcano', 0, 30, [], 1e9, 1e12)).toEqual({ ok: false, reason: 'not_at_dock' });
    expect(travelCheck('jungle', 'volcano_mine', vd.x, vd.z, [], 1e9, 1e12)).toEqual({ ok: false, reason: 'not_at_dock' });
    expect(travelCheck('volcano', 'volcano', vd.x, vd.z, [], 0, 0)).toEqual({ ok: false, reason: 'same_island' });
    expect(travelCheck('jungle', 'volcano', vd.x, vd.z, [], 1499, 1e12)).toEqual({ ok: false, reason: 'need_power' });
    expect(travelCheck('jungle', 'volcano', vd.x, vd.z, [], 1500, 249_999)).toEqual({ ok: false, reason: 'too_poor' });
    expect(travelCheck('jungle', 'volcano', vd.x, vd.z, [], 1500, 250_000)).toEqual({ ok: true, willUnlock: true });
    // Already unlocked: free, even if power dropped since (a stolen dino never strands anyone).
    expect(travelCheck('jungle', 'volcano', vd.x, vd.z, ['jungle'], 0, 0)).toEqual({ ok: true, willUnlock: false });
    const jd = ISLANDS.jungle.dock;
    expect(travelCheck('volcano', 'jungle', jd.x, jd.z, ['jungle'], 0, 0)).toEqual({ ok: true, willUnlock: false });
    expect(travelCheck('swamp', 'jungle', jd.x, jd.z, ['jungle'], 15_000, 25_000_000)).toEqual({ ok: true, willUnlock: true });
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
