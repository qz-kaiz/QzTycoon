import { describe, expect, it, vi } from 'vitest';
import { MemoryStore } from '../auth/store.js';
import { SaveQueue, hasPlotData, sanitizeSave, type SaveStore } from './saveStore.js';
import { BOMB_MAX, DINOS, DINO_MAX_LEVEL, SQUAD_SIZE, type SaveData } from '@qztycoon/shared';

const good: SaveData = { v: 4, islands: ['jungle'], weapon: 'hammer', bombs: 3, squad: ['stegosaurus'], cash: 12.5, owned: ['conveyor'], mined: { stone: 30 }, carried: { copper: 2 }, vault: 3, furnace: { stone: 4 }, plot: 2, dinos: { stegosaurus: 2 }, fossils: { allosaurus: 3 }, boneDust: 9, sinceFossil: 4, shopDay: '2026-12-07', shopBought: ['stegosaurus'] };

describe('sanitizeSave', () => {
  it('round-trips valid data', () => {
    expect(sanitizeSave(JSON.parse(JSON.stringify(good)), '2026-12-07')).toEqual(good);
  });
  it('drops garbage and clamps numbers', () => {
    const s = sanitizeSave({
      cash: -5,
      owned: ['conveyor', 'conveyor', 'made_up', 7, null],
      mined: { stone: 'lots', diamond: 99, copper: 3.9 },
      carried: { gold: NaN, iron: Infinity, stone: 4 },
      vault: 'x',
      furnace: { stone: 100000 },
      plot: 99,
    })!;
    expect(s).toMatchObject({ v: 4, cash: 0, owned: ['conveyor'], mined: { copper: 3 }, carried: { stone: 4 }, vault: 0, furnace: { stone: 500 }, plot: -1 });
    expect(s.mined).not.toHaveProperty('diamond');
  });
  it('caps carried ore at backpack capacity', () => {
    expect(sanitizeSave({ carried: { stone: 50 } })!.carried).toEqual({ stone: 10 });
  });
  it('rejects non-objects', () => {
    for (const bad of [null, 'x', 5, [], undefined]) expect(sanitizeSave(bad)).toBeNull();
  });
  it('detects plot data', () => {
    expect(hasPlotData(sanitizeSave({})!)).toBe(false);
    expect(hasPlotData(good)).toBe(true);
  });
});

describe('sanitizeSave dinos', () => {
  const day = '2026-12-07';
  it('upgrades a v1 save with empty dinos', () => {
    const s = sanitizeSave({ v: 1, cash: 5, owned: [], mined: {}, carried: {}, vault: 0, furnace: {}, plot: -1 }, day)!;
    expect(s).toMatchObject({ v: 4, cash: 5, dinos: {}, fossils: {}, boneDust: 0, sinceFossil: 0, shopBought: [] });
  });
  it('drops unknown ids, clamps levels and counts', () => {
    const s = sanitizeSave({ dinos: { stegosaurus: 99, nope: 3, allosaurus: -2, tarbosaurus: 2.9 }, fossils: { stegosaurus: 4.7, nope: 1, allosaurus: 'x' }, boneDust: -3 }, day)!;
    expect(s.dinos).toEqual({ stegosaurus: DINO_MAX_LEVEL, tarbosaurus: 2 });
    expect(s.fossils).toEqual({ stegosaurus: 4 });
    expect(s.boneDust).toBe(0);
  });
  it('keeps shopBought only for today', () => {
    const raw = { shopDay: '2026-12-06', shopBought: ['stegosaurus', 'nope', 'stegosaurus'] };
    expect(sanitizeSave(raw, day)!.shopBought).toEqual([]);
    expect(sanitizeSave({ ...raw, shopDay: day }, day)!.shopBought).toEqual(['stegosaurus']);
  });
});

describe('sanitizeSave squad', () => {
  it('upgrades a v2 save with an empty squad', () => {
    const v2 = { ...good, v: 2 } as Record<string, unknown>;
    delete v2.squad;
    expect(sanitizeSave(v2, '2026-12-07')!.squad).toEqual([]);
  });
  it('keeps owned, distinct, known ids only, at most SQUAD_SIZE', () => {
    const dinos = Object.fromEntries(DINOS.slice(0, 8).map((d) => [d.id, 1]));
    const ids = DINOS.slice(0, 8).map((d) => d.id);
    const squad = sanitizeSave({ dinos, squad: [ids[0], ids[0], 'nope', 5, 'tarbosaurus_not_owned_x', ...ids.slice(1)] })!.squad;
    expect(squad).toEqual(ids.slice(0, SQUAD_SIZE));
    expect(sanitizeSave({ dinos: { stegosaurus: 1 }, squad: ['allosaurus', 'stegosaurus'] })!.squad).toEqual(['stegosaurus']);
    expect(sanitizeSave({ squad: 'x' })!.squad).toEqual([]);
  });
});

describe('MemoryStore saves', () => {
  it('stores independent copies', async () => {
    const s = new MemoryStore();
    expect(await s.load('a')).toBeNull();
    await s.save('a', good);
    const loaded = await s.load('a');
    expect(loaded).toEqual(good);
    loaded!.owned.push('x');
    expect((await s.load('a'))!.owned).toEqual(['conveyor']);
  });
});

describe('SaveQueue', () => {
  it('never overlaps saves for one account and keeps the latest', async () => {
    let running = 0;
    let maxRunning = 0;
    const written: number[] = [];
    const store: SaveStore = {
      load: async () => null,
      save: async (_id, d) => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        await new Promise((r) => setTimeout(r, 10));
        written.push(d.cash);
        running--;
      },
    };
    const q = new SaveQueue(store);
    for (let i = 1; i <= 5; i++) q.enqueue('a', { ...good, cash: i });
    await q.settled('a');
    expect(maxRunning).toBe(1);
    expect(written).toEqual([1, 5]);
  });
  it('logs failures without throwing', async () => {
    const log = { error: vi.fn(), warn: vi.fn() };
    const q = new SaveQueue({ load: async () => null, save: async () => { throw new Error('db down'); } }, log);
    q.enqueue('a', good);
    await q.flush();
    expect(log.error).toHaveBeenCalled();
    expect(JSON.stringify(log.error.mock.calls)).not.toContain('"cash"');
  });
});

describe('sanitizeSave v4 (islands, weapon, bombs)', () => {
  it('upgrades v1 to v3 saves with no islands, a pickaxe and no bombs', () => {
    for (const v of [1, 2, 3]) {
      const s = sanitizeSave({ ...good, v, islands: ['swamp'], weapon: 'hammer', bombs: 4 }, '2026-12-07')!;
      expect(s.v).toBe(4);
    }
    const old = { ...good } as Record<string, unknown>;
    delete old.islands;
    delete old.weapon;
    delete old.bombs;
    old.v = 3;
    expect(sanitizeSave(old, '2026-12-07')).toMatchObject({ v: 4, islands: [], weapon: 'pickaxe', bombs: 0 });
  });
  it('keeps only distinct valid islands (never the volcano), a valid weapon and clamped bombs', () => {
    const s = sanitizeSave({ islands: ['jungle', 'jungle', 'volcano', 'moon', 5, 'swamp'], weapon: 'laser', bombs: 999 })!;
    expect(s.islands).toEqual(['jungle', 'swamp']);
    expect(s.weapon).toBe('pickaxe');
    expect(s.bombs).toBe(BOMB_MAX);
    expect(sanitizeSave({ weapon: 'crossbow', bombs: 2.7 })).toMatchObject({ weapon: 'crossbow', bombs: 2 });
    expect(sanitizeSave({ bombs: -3 })!.bombs).toBe(0);
  });
});
