import { describe, expect, it } from 'vitest';
import {
  DINOS,
  DINO_BY_ID,
  DINO_COUNT,
  DINO_SHOP_POS,
  FOSSIL_PITY,
  RARITIES,
  craftRefusal,
  dinoPower,
  fossilPool,
  powerIncomeMultiplier,
  reviveRefusal,
  rollFossil,
  seededRandom,
  shopFor,
  shopRefusal,
  totalPower,
} from './dinos';
import { PLOT_COUNT, isOnPlot } from './index';

describe('dino data', () => {
  it('has 264 unique species with every tier populated', () => {
    expect(DINO_COUNT).toBe(264);
    expect(new Set(DINOS.map((d) => d.id)).size).toBe(DINO_COUNT);
    for (const r of RARITIES) expect(fossilPool(r).length).toBeGreaterThan(0);
    expect(DINO_BY_ID.get('tyrannosaurus')?.rarity).toBe('mythic');
  });
  it('keeps the dino shop off the plots', () => {
    for (let p = 0; p < PLOT_COUNT; p++) expect(isOnPlot(p, DINO_SHOP_POS.x, DINO_SHOP_POS.z)).toBe(false);
  });
});

describe('dino rules', () => {
  it('scales power with level and caps the income bonus', () => {
    const base = DINO_BY_ID.get('tyrannosaurus')!.basePower;
    expect(dinoPower('tyrannosaurus', 1)).toBe(base);
    expect(dinoPower('tyrannosaurus', 10)).toBe(Math.round(base * 3.25));
    expect(dinoPower('tyrannosaurus', 99)).toBe(Math.round(base * 3.25));
    expect(dinoPower('tyrannosaurus', 0)).toBe(0);
    expect(totalPower([['tyrannosaurus', 1], ['nope', 3]])).toBe(base);
    expect(powerIncomeMultiplier(0)).toBe(1);
    expect(powerIncomeMultiplier(1_000_000)).toBe(1.5);
  });
  it('rolls fossils with pity and ore-based odds', () => {
    const never = () => 0.999;
    expect(rollFossil('stone', 0, never)).toBeNull();
    expect(rollFossil('stone', FOSSIL_PITY - 1, never)).not.toBeNull();
    const rand = seededRandom(7);
    const found = Array.from({ length: 2000 }, () => rollFossil('stone', 0, rand)).filter(Boolean) as string[];
    expect(found.length).toBeGreaterThan(150);
    expect(found.every((id) => ['common', 'uncommon'].includes(DINO_BY_ID.get(id)!.rarity))).toBe(true);
  });
  it('validates revive, craft and shop', () => {
    const c = fossilPool('common')[0]!.id;
    expect(reviveRefusal(c, 2, 0)).toBe('not_enough_pieces');
    expect(reviveRefusal(c, 3, 0)).toBeNull();
    expect(reviveRefusal(c, 3, 10)).toBe('max_level');
    expect(craftRefusal(c, 0, 0, 999)).toBe('not_found_yet');
    expect(craftRefusal(c, 1, 0, 1)).toBe('too_little_dust');
    expect(craftRefusal(c, 1, 0, 999)).toBeNull();
    const shop = shopFor('2026-12-07');
    expect(shop).toHaveLength(4);
    expect(shopFor('2026-12-07')).toEqual(shop);
    expect(shopRefusal(shop[0]!, '2026-12-07', [], 0, 1e9)).toBeNull();
    expect(shopRefusal(shop[0]!, '2026-12-07', [shop[0]!], 0, 1e9)).toBe('already_bought');
    expect(shopRefusal(shop[3]!, '2026-12-07', [], 0, 5)).toBe('too_poor');
    expect(shopRefusal('tyrannosaurus', '2026-12-07', [], 0, 1e12)).toBe('not_in_shop');
  });
});
