import { describe, expect, it, vi } from 'vitest';
import { MemoryStore } from '../auth/store.js';
import { SaveQueue, hasPlotData, sanitizeSave, type SaveStore } from './saveStore.js';
import type { SaveDataV1 } from '@qztycoon/shared';

const good: SaveDataV1 = { v: 1, cash: 12.5, owned: ['conveyor'], mined: { stone: 30 }, carried: { copper: 2 }, vault: 3, furnace: { stone: 4 }, plot: 2 };

describe('sanitizeSave', () => {
  it('round-trips valid data', () => {
    expect(sanitizeSave(JSON.parse(JSON.stringify(good)))).toEqual(good);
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
    expect(s).toMatchObject({ v: 1, cash: 0, owned: ['conveyor'], mined: { copper: 3 }, carried: { stone: 4 }, vault: 0, furnace: { stone: 500 }, plot: -1 });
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
