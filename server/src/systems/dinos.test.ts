import { describe, expect, it } from 'vitest';
import {
  DINOS,
  DINO_MAX_LEVEL,
  FOSSIL_PITY,
  dinoPower,
  dustForPiece,
  dustPrice,
  piecesNeeded,
  shopFor,
  shopPrice,
} from '@qztycoon/shared';
import { buyDino, craftPiece, findFossil, powerOf, reviveDino } from './dinos.js';
import { createPlotRuntime, tickPlot } from './economy.js';

type H = { dinos: Map<string, number>; fossils: Map<string, number>; boneDust: number };
function holder(over: Partial<H> = {}): H {
  return { dinos: new Map(), fossils: new Map(), boneDust: 0, ...over };
}
/** rand that always lets the 12% roll succeed, then picks the first entry of each list. */
const lucky = () => 0;
const unlucky = () => 0.99;
const common = DINOS.find((d) => d.rarity === 'common')!;
const need = piecesNeeded(common.id);

describe('findFossil', () => {
  it('finds nothing on a bad roll and counts the miss', () => {
    const p = holder();
    const since = { sinceFossil: 0 };
    expect(findFossil(p, since, 'stone', unlucky)).toBeNull();
    expect(since.sinceFossil).toBe(1);
    expect(p.fossils.size).toBe(0);
  });
  it('gives a piece, dust and resets the pity counter; first find is flagged once', () => {
    const p = holder();
    const since = { sinceFossil: 5 };
    const a = findFossil(p, since, 'stone', lucky)!;
    expect(a).toMatchObject({ pieces: 1, need: piecesNeeded(a.id), dust: dustForPiece(a.id), firstFind: true });
    expect(since.sinceFossil).toBe(0);
    expect(p.boneDust).toBe(dustForPiece(a.id));
    const b = findFossil(p, since, 'stone', lucky)!;
    expect(b.id).toBe(a.id);
    expect(b).toMatchObject({ pieces: 2, firstFind: false });
  });
  it('is not a first find when the dino is already owned', () => {
    const p = holder();
    const id = findFossil(holder(), { sinceFossil: 0 }, 'stone', lucky)!.id;
    p.dinos.set(id, 1);
    expect(findFossil(p, { sinceFossil: 0 }, 'stone', lucky)!.firstFind).toBe(false);
  });
  it('pity guarantees a piece after FOSSIL_PITY rocks', () => {
    const p = holder();
    const since = { sinceFossil: 0 };
    let n = 0;
    let got = null;
    while (!got) {
      n++;
      got = findFossil(p, since, 'stone', (() => {
        let i = 0;
        // first call is the 12% chance (fail), later calls pick species
        return () => (i++ === 0 ? 0.99 : 0);
      })());
    }
    expect(n).toBe(FOSSIL_PITY);
  });
  it('turns the piece into dust for a max-level species', () => {
    const id = findFossil(holder(), { sinceFossil: 0 }, 'stone', lucky)!.id;
    const p = holder({ dinos: new Map([[id, DINO_MAX_LEVEL]]) });
    const msg = findFossil(p, { sinceFossil: 0 }, 'stone', lucky)!;
    expect(msg).toMatchObject({ id, pieces: 0, dust: dustPrice(id), firstFind: false });
    expect(p.boneDust).toBe(dustPrice(id));
    expect(p.fossils.size).toBe(0);
  });
});

describe('reviveDino', () => {
  it('needs a full set, then spends it and levels up', () => {
    const p = holder({ fossils: new Map([[common.id, need - 1]]) });
    expect(reviveDino(p, common.id)).toEqual({ ok: false, code: 'dino_not_enough_pieces' });
    p.fossils.set(common.id, need + 1);
    expect(reviveDino(p, common.id)).toEqual({ ok: true, value: 1 });
    expect(p.fossils.get(common.id)).toBe(1);
    p.fossils.set(common.id, need);
    expect(reviveDino(p, common.id)).toEqual({ ok: true, value: 2 });
    expect(p.fossils.has(common.id)).toBe(false); // key removed at 0
    expect(powerOf(p.dinos)).toBe(dinoPower(common.id, 2));
  });
  it('refuses max level and ignores junk', () => {
    const p = holder({ dinos: new Map([[common.id, DINO_MAX_LEVEL]]), fossils: new Map([[common.id, need]]) });
    expect(reviveDino(p, common.id)).toEqual({ ok: false, code: 'dino_max_level' });
    expect(reviveDino(p, 'nope')).toEqual({ ok: false, code: 'ignore' });
    expect(reviveDino(p, 5)).toEqual({ ok: false, code: 'ignore' });
  });
});

describe('craftPiece', () => {
  it('only crafts found species, with enough dust', () => {
    const p = holder({ boneDust: 1000 });
    expect(craftPiece(p, common.id)).toEqual({ ok: false, code: 'dino_not_found_yet' });
    p.fossils.set(common.id, 1);
    p.boneDust = dustPrice(common.id) - 1;
    expect(craftPiece(p, common.id)).toEqual({ ok: false, code: 'dino_too_little_dust' });
    p.boneDust = dustPrice(common.id) + 3;
    const r = craftPiece(p, common.id);
    expect(r).toMatchObject({ ok: true, value: { id: common.id, pieces: 2, dust: -dustPrice(common.id) } });
    expect(p.boneDust).toBe(3);
    expect(p.fossils.get(common.id)).toBe(2);
  });
  it('refuses at max level', () => {
    const p = holder({ boneDust: 1e6, dinos: new Map([[common.id, DINO_MAX_LEVEL]]) });
    expect(craftPiece(p, common.id)).toEqual({ ok: false, code: 'dino_max_level' });
  });
});

describe('buyDino', () => {
  const day = '2026-12-07';
  const [first] = shopFor(day);
  it('sells today species once, for cash', () => {
    const dinos = new Map<string, number>();
    const bought: string[] = [];
    expect(buyDino({ dinos }, 1e9, bought, 'nope', day)).toMatchObject({ ok: false, code: 'shop_not_in_shop' });
    expect(buyDino({ dinos }, 0, bought, first, day)).toMatchObject({ ok: false, code: 'shop_too_poor' });
    expect(buyDino({ dinos }, 1e9, bought, first, day)).toEqual({ ok: true, value: { price: shopPrice(first!), level: 1 } });
    expect(bought).toEqual([first]);
    expect(buyDino({ dinos }, 1e9, bought, first, day)).toMatchObject({ ok: false, code: 'shop_already_bought' });
    // A new day (empty list) lets it be bought again: level 2.
    expect(buyDino({ dinos }, 1e9, [], first, day)).toMatchObject({ ok: true, value: { level: 2 } });
  });
  it('refuses max level', () => {
    const dinos = new Map([[first!, DINO_MAX_LEVEL]]);
    expect(buyDino({ dinos }, 1e9, [], first, day)).toMatchObject({ ok: false, code: 'dino_max_level' });
  });
});

describe('power income', () => {
  it('multiplies ingot value by the owner power', () => {
    const mk = () => ({ owned: [] as string[], vault: 0, furnace: new Map([['stone', 1]]) });
    const base = mk();
    tickPlot(base, createPlotRuntime(), 1);
    const boosted = mk();
    const rt = createPlotRuntime();
    rt.power = 1000; // +10%
    tickPlot(boosted, rt, 1);
    expect(base.vault).toBe(1);
    expect(boosted.vault).toBeCloseTo(1.1, 6);
  });
});

describe('findFossil luck and Magma Core', () => {
  it('Magma Core always gives a Legendary or Mythic piece', () => {
    for (const r of [0, 0.5, 0.84, 0.86, 0.99]) {
      const p = holder();
      const got = findFossil(p, { sinceFossil: 0 }, 'magma_core', () => r)!;
      expect(got).not.toBeNull();
      expect(['legendary', 'mythic']).toContain(DINOS.find((d) => d.id === got.id)!.rarity);
    }
  });
  it('luck raises the 12% chance', () => {
    const roll = () => 0.14;
    expect(findFossil(holder(), { sinceFossil: 0 }, 'stone', roll)).toBeNull();
    expect(findFossil(holder(), { sinceFossil: 0 }, 'stone', roll, 1.25)).not.toBeNull();
  });
});
