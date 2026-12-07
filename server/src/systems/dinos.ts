/**
 * Dino rules on the server: fossil finds, revive, bone-dust crafting, the daily shop and power.
 * Free of Colyseus; the rules themselves come from @qztycoon/shared (dinos.ts).
 */
import {
  DINO_MAX_LEVEL,
  craftRefusal,
  dinoLevel,
  dustForPiece,
  dustPrice,
  piecesNeeded,
  reviveRefusal,
  rollFossil,
  rollFromOdds,
  type Rarity,
  shopPrice,
  shopRefusal,
  totalPower,
  type FossilFoundMessage,
  type NoticeCode,
  type OreId,
} from '@qztycoon/shared';
import { addTo, type NumMap } from './economy.js';

/** The dino-related fields of a player (PlayerState satisfies this). */
export interface DinoHolder {
  dinos: NumMap;
  fossils: NumMap;
  boneDust: number;
}

export type DinoResult<T> = { ok: true; value: T } | { ok: false; code: NoticeCode | 'ignore' };

export function powerOf(dinos: NumMap): number {
  const entries: [string, number][] = [];
  dinos.forEach((v, k) => entries.push([k, v]));
  return totalPower(entries);
}

/**
 * A hand-broken rock: maybe turns up a fossil piece. `since.sinceFossil` is the pity counter and is
 * updated here. Returns the FOSSIL_FOUND message, or null when nothing was found.
 */
export function findFossil(p: DinoHolder, since: { sinceFossil: number }, ore: OreId, rand: () => number, luck = 1): FossilFoundMessage | null {
  const id = rollFossil(ore, since.sinceFossil, rand, luck);
  if (!id) {
    since.sinceFossil += 1;
    return null;
  }
  since.sinceFossil = 0;
  return grantFossil(p, id);
}

/** A mob kill that rolled a fossil: same path as a rock fossil but without the pity counter. */
export function mobFossil(p: DinoHolder, odds: Partial<Record<Rarity, number>>, rand: () => number): FossilFoundMessage {
  return grantFossil(p, rollFromOdds(odds, rand));
}

/** Gives one piece of `id` (or dust at max level). */
function grantFossil(p: DinoHolder, id: string): FossilFoundMessage {
  const need = piecesNeeded(id);
  if (dinoLevel(p.dinos.get(id) ?? 0) >= DINO_MAX_LEVEL) {
    // Nothing left to revive: the piece turns straight into dust.
    const dust = dustPrice(id);
    p.boneDust += dust;
    return { id, pieces: 0, need, dust, firstFind: false };
  }
  const had = p.fossils.get(id) ?? 0;
  const firstFind = had === 0 && (p.dinos.get(id) ?? 0) === 0;
  addTo(p.fossils, id, 1);
  const dust = dustForPiece(id);
  p.boneDust += dust;
  return { id, pieces: had + 1, need, dust, firstFind };
}

const REVIVE_CODES = { not_enough_pieces: 'dino_not_enough_pieces', max_level: 'dino_max_level' } as const;

/** Spends a full set of pieces for one more copy. Returns the new level. */
export function reviveDino(p: DinoHolder, id: unknown): DinoResult<number> {
  if (typeof id !== 'string') return { ok: false, code: 'ignore' };
  const why = reviveRefusal(id, p.fossils.get(id) ?? 0, p.dinos.get(id) ?? 0);
  if (why === 'unknown') return { ok: false, code: 'ignore' };
  if (why) return { ok: false, code: REVIVE_CODES[why] };
  addTo(p.fossils, id, -piecesNeeded(id));
  addTo(p.dinos, id, 1);
  return { ok: true, value: dinoLevel(p.dinos.get(id) ?? 0) };
}

const CRAFT_CODES = {
  not_found_yet: 'dino_not_found_yet',
  max_level: 'dino_max_level',
  too_little_dust: 'dino_too_little_dust',
} as const;

/** Spends bone dust on one piece of a species the player already found. */
export function craftPiece(p: DinoHolder, id: unknown): DinoResult<FossilFoundMessage> {
  if (typeof id !== 'string') return { ok: false, code: 'ignore' };
  const pieces = p.fossils.get(id) ?? 0;
  const why = craftRefusal(id, pieces, p.dinos.get(id) ?? 0, p.boneDust);
  if (why === 'unknown') return { ok: false, code: 'ignore' };
  if (why) return { ok: false, code: CRAFT_CODES[why] };
  const price = dustPrice(id);
  p.boneDust -= price;
  addTo(p.fossils, id, 1);
  return { ok: true, value: { id, pieces: pieces + 1, need: piecesNeeded(id), dust: -price, firstFind: false } };
}

const SHOP_CODES = {
  not_in_shop: 'shop_not_in_shop',
  already_bought: 'shop_already_bought',
  max_level: 'dino_max_level',
  too_poor: 'shop_too_poor',
} as const;

/** Buys a species from today's shop. Mutates dinos and `bought`; returns the price and new level. */
export function buyDino(
  p: { dinos: NumMap },
  cash: number,
  bought: string[],
  id: unknown,
  day: string,
): DinoResult<{ price: number; level: number }> {
  if (typeof id !== 'string') return { ok: false, code: 'ignore' };
  const why = shopRefusal(id, day, bought, p.dinos.get(id) ?? 0, cash);
  if (why) return { ok: false, code: SHOP_CODES[why] };
  addTo(p.dinos, id, 1);
  bought.push(id);
  return { ok: true, value: { price: shopPrice(id), level: dinoLevel(p.dinos.get(id) ?? 0) } };
}
