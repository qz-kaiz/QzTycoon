import { describe, expect, it } from 'vitest';
import { DINOS, PLOT_ROAM_MAX, PLOT_SIZE, dinoPower } from '@qztycoon/shared';
import { PLOT_AVOID, ROAM_MARGIN, angleDiff, dexProgress, filterDex, fossilToast, gainBanner, groupDex, labRows, pickRoamTarget, topDinos } from './dinos';

it('searches only discovered names and meanings without altering island progress', () => {
  const [a, b] = [DINOS[0]!, DINOS[1]!];
  const all = groupDex({}, { [a.id]: 1 }, 'all', [b.id]);
  const search = (s: string) => filterDex(all, 'all', false, s).flatMap(g => g.entries.map(e => e.def.id));
  expect(search(`  ${a.name.toUpperCase()} `)).toContain(a.id);
  expect(search(b.meaning)).toContain(b.id);
  expect(search(DINOS[2]!.name)).not.toContain(DINOS[2]!.id);
  expect(filterDex(all, a.rarity, true, 'no match').map(g => g.found)).toEqual(all.map(g => g.found));
  expect(search('')).toHaveLength(DINOS.length);
});

function lcg(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

describe('topDinos', () => {
  it('sorts by power, caps at PLOT_ROAM_MAX and ignores unknown or zero-copy ids', () => {
    const entries: [string, number][] = DINOS.slice(0, 40).map((d) => [d.id, 1]);
    entries.push(['nope', 3], [DINOS[40]!.id, 0]);
    const top = topDinos(entries);
    expect(top).toHaveLength(PLOT_ROAM_MAX);
    for (let i = 1; i < top.length; i++) expect(top[i - 1]!.power).toBeGreaterThanOrEqual(top[i]!.power);
    expect(top.find((t) => t.id === 'nope')).toBeUndefined();
  });
  it('uses level to rank (more copies = more power) and clamps level', () => {
    const [a, b] = [DINOS[100]!, DINOS[101]!];
    const top = topDinos([[a.id, 99], [b.id, 1]], 2);
    expect(top.find((t) => t.id === a.id)!.copies).toBe(10);
    expect(top[0]!.power).toBe(Math.max(dinoPower(a.id, 10), dinoPower(b.id, 1)));
  });
  it('is stable for equal power', () => {
    const t1 = topDinos(DINOS.slice(0, 30).map((d) => [d.id, 1] as [string, number]), 5);
    const t2 = topDinos(DINOS.slice(0, 30).reverse().map((d) => [d.id, 1] as [string, number]), 5);
    expect(t1.map((x) => x.id)).toEqual(t2.map((x) => x.id));
  });
});

describe('pickRoamTarget', () => {
  it('stays inside the plot square and off the machines', () => {
    const rand = lcg(7);
    const lim = PLOT_SIZE / 2 - ROAM_MARGIN;
    let clearCount = 0;
    for (let i = 0; i < 500; i++) {
      const p = pickRoamTarget(rand);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(lim + 1e-9);
      expect(Math.abs(p.z)).toBeLessThanOrEqual(lim + 1e-9);
      if (PLOT_AVOID.every((c) => Math.hypot(p.x - c.x, p.z - c.z) >= c.r)) clearCount++;
    }
    expect(clearCount).toBeGreaterThan(450);
  });
  it('still returns an in-bounds point when everything is blocked', () => {
    const p = pickRoamTarget(lcg(3), 9, 1, [{ x: 0, z: 0, r: 100 }]);
    expect(Math.abs(p.x)).toBeLessThanOrEqual(8);
    expect(Math.abs(p.z)).toBeLessThanOrEqual(8);
  });
});

describe('angleDiff', () => {
  it('wraps to the shortest turn', () => {
    expect(angleDiff(0, Math.PI * 1.5)).toBeCloseTo(-Math.PI / 2);
    expect(angleDiff(3, -3)).toBeCloseTo(2 * Math.PI - 6);
  });
});

describe('dex', () => {
  it('groups every species by home island and counts found ones', () => {
    const groups = groupDex({ [DINOS[0]!.id]: 2 }, { [DINOS[1]!.id]: 1 });
    expect(groups.map((g) => g.island)).toEqual(['volcano', 'jungle', 'swamp']);
    expect(groups.reduce((s, g) => s + g.entries.length, 0)).toBe(DINOS.length);
    expect(dexProgress({ [DINOS[0]!.id]: 2 }, { [DINOS[1]!.id]: 1 })).toEqual({ found: 2, total: DINOS.length });
    const e = groups.flatMap((g) => g.entries);
    expect(e.find((x) => x.def.id === DINOS[0]!.id)!.found).toBe(true);
    expect(e.filter((x) => x.found)).toHaveLength(2);
  });
  it('filters by rarity but still counts all found', () => {
    const d = DINOS.find((x) => x.rarity === 'mythic')!;
    const groups = groupDex(new Map([[d.id, 1]]), new Map(), 'common');
    expect(groups.flatMap((g) => g.entries).every((x) => x.def.rarity === 'common')).toBe(true);
    expect(groups.reduce((s, g) => s + g.found, 0)).toBe(1);
  });
});

describe('labRows', () => {
  it('lists found species, full sets first, with block reasons', () => {
    const common = DINOS.find((d) => d.rarity === 'common')!;
    const rare = DINOS.find((d) => d.rarity === 'rare')!;
    const rows = labRows({}, { [common.id]: 3, [rare.id]: 1 }, 0);
    expect(rows).toHaveLength(2);
    expect(rows[0]!.def.id).toBe(common.id);
    expect(rows[0]!.canRevive).toBe(true);
    expect(rows[1]!.reviveBlock).toBe('Need full set');
    expect(rows[1]!.craftBlock).toBe('Not enough dust');
    expect(labRows({}, { [rare.id]: 1 }, 10_000)[0]!.canCraft).toBe(true);
  });
});

describe('texts', () => {
  it('formats banner and toast', () => {
    const rex = DINOS.find((d) => d.id === 'tyrannosaurus')!;
    expect(gainBanner(rex.id, 1, 'Mythic')).toMatch(/^New dino! Tyrannosaurus · Mythic · \+[\d,]+ power$/);
    expect(gainBanner(rex.id, 3, 'Mythic')).toMatch(/^Level 3! Tyrannosaurus · \+[\d,]+ power$/);
    expect(fossilToast('Stegosaurus', 3, 8, 16)).toBe('Fossil: Stegosaurus piece 3/8 (+16 dust)');
    expect(fossilToast('Stegosaurus', 0, 8, 16)).toContain('turned to dust');
  });

  it('keeps a species found once it was ever owned, even with no copies or pieces', () => {
    const plain = groupDex({}, {}).flatMap((g) => g.entries);
    expect(plain.every((e) => !e.found)).toBe(true);
    const id = plain[0]!.def.id;
    const kept = groupDex({}, {}, 'all', [id]).flatMap((g) => g.entries);
    expect(kept.find((e) => e.def.id === id)?.found).toBe(true);
    expect(kept.filter((e) => e.found)).toHaveLength(1);
    expect(dexProgress({}, {}, [id]).found).toBe(1);
  });
});
