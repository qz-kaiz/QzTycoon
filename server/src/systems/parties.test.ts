import { describe, expect, it } from 'vitest';
import { PARTY_INVITE_MS, PARTY_MAX } from '@qztycoon/shared';
import { PARTY_INVITE_GAP_MS, PartyBook, poolDamage, tamingPool } from './parties.js';
import { canHitPlayer } from './combat.js';

const T0 = 1_000_000;

function formed(book: PartyBook, a: string, b: string, now = T0) {
  expect(book.invite(a, b, now).ok).toBe(true);
  return book.respond(b, a, true, now);
}

describe('PartyBook invites', () => {
  it('invites, accepts and creates a party with a room-unique id', () => {
    const book = new PartyBook();
    const r = formed(book, 'a', 'b');
    expect(r).toMatchObject({ kind: 'joined', members: ['a', 'b'], inviter: 'a' });
    expect(book.partyOf('a')).toBe(book.partyOf('b'));
    expect(book.partyOf('a')).toMatch(/^p\d+$/);
    expect(book.sameParty('a', 'b')).toBe(true);
    const r2 = formed(book, 'c', 'd');
    if (r2.kind !== 'joined' || r.kind !== 'joined') throw new Error('x');
    expect(r2.party).not.toBe(r.party);
  });

  it('joins the inviter existing party', () => {
    const book = new PartyBook();
    formed(book, 'a', 'b');
    expect(book.invite('b', 'c', T0 + 10).ok).toBe(true);
    const r = book.respond('c', 'b', true, T0 + 10);
    expect(r).toMatchObject({ kind: 'joined', members: ['a', 'b', 'c'] });
  });

  it('ignores self, same-party and refuses a target in another party', () => {
    const book = new PartyBook();
    expect(book.invite('a', 'a', T0)).toEqual({ ok: false, code: 'ignore' });
    formed(book, 'a', 'b');
    expect(book.invite('a', 'b', T0 + 2000)).toEqual({ ok: false, code: 'ignore' });
    formed(book, 'c', 'd', T0 + 3000);
    expect(book.invite('a', 'c', T0 + 6000)).toEqual({ ok: false, code: 'party_invite_failed' });
  });

  it('refuses when your party is full, and when it fills before they accept', () => {
    const book = new PartyBook();
    let now = T0;
    formed(book, 'a', 'b', now);
    for (const id of ['c', 'd']) {
      now += 2000;
      expect(book.invite('a', id, now).ok).toBe(true);
      expect(book.respond(id, 'a', true, now).kind).toBe('joined');
    }
    expect(book.membersOf('a')).toHaveLength(PARTY_MAX);
    now += 2000;
    expect(book.invite('a', 'e', now)).toEqual({ ok: false, code: 'party_full' });

    // A fresh party of 3 invites two at once; the second to accept finds it full.
    const b2 = new PartyBook();
    formed(b2, 'a', 'b', now);
    now += 2000;
    expect(b2.invite('a', 'c', now).ok).toBe(true);
    b2.respond('c', 'a', true, now);
    now += 2000;
    expect(b2.invite('a', 'd', now).ok).toBe(true);
    now += 2000;
    expect(b2.invite('b', 'e', now).ok).toBe(true);
    expect(b2.respond('d', 'a', true, now).kind).toBe('joined');
    expect(b2.respond('e', 'b', true, now)).toEqual({ kind: 'full', inviter: 'b' });
    expect(b2.partyOf('e')).toBe('');
  });

  it('declines, expires, and answers an unknown invite as expired', () => {
    const book = new PartyBook();
    book.invite('a', 'b', T0);
    expect(book.respond('b', 'a', false, T0 + 5)).toEqual({ kind: 'declined', inviter: 'a' });
    expect(book.respond('b', 'a', true, T0 + 6)).toEqual({ kind: 'expired' });
    book.invite('a', 'b', T0 + 5000);
    expect(book.hasInvite('a', 'b', T0 + 5000 + PARTY_INVITE_MS - 1)).toBe(true);
    expect(book.respond('b', 'a', true, T0 + 5000 + PARTY_INVITE_MS)).toEqual({ kind: 'expired' });
    expect(book.partyOf('b')).toBe('');
    expect(book.respond('b', 'nobody', true, T0)).toEqual({ kind: 'expired' });
  });

  it('re-inviting refreshes the expiry; one invite per second per inviter', () => {
    const book = new PartyBook();
    book.invite('a', 'b', T0);
    expect(book.invite('a', 'b', T0 + 100)).toEqual({ ok: false, code: 'ignore' });
    expect(book.invite('a', 'c', T0 + PARTY_INVITE_GAP_MS - 1)).toEqual({ ok: false, code: 'ignore' });
    const later = T0 + PARTY_INVITE_MS - 1000;
    expect(book.invite('a', 'b', later).ok).toBe(true);
    expect(book.hasInvite('a', 'b', T0 + PARTY_INVITE_MS + 5000)).toBe(true);
  });

  it('accepting drops the accepter\'s other invites', () => {
    const book = new PartyBook();
    book.invite('a', 'c', T0);
    book.invite('b', 'c', T0);
    expect(book.respond('c', 'a', true, T0 + 1).kind).toBe('joined');
    expect(book.respond('c', 'b', true, T0 + 2)).toEqual({ kind: 'expired' });
  });

  it('refuses to accept while in another party', () => {
    const book = new PartyBook();
    book.invite('c', 'b', T0);
    formed(book, 'b', 'a', T0 + 10); // b invites a, a accepts: b is now in a party
    expect(book.respond('b', 'c', true, T0 + 20)).toEqual({ kind: 'busy' });
  });

  it('drops invites from or to a player who left', () => {
    const book = new PartyBook();
    book.invite('a', 'b', T0);
    book.removePlayer('a');
    expect(book.respond('b', 'a', true, T0 + 1)).toEqual({ kind: 'expired' });
    book.invite('c', 'b', T0);
    book.removePlayer('b');
    expect(book.hasInvite('c', 'b', T0 + 1)).toBe(false);
  });

  it('sweep forgets lapsed invites', () => {
    const book = new PartyBook();
    book.invite('a', 'b', T0);
    book.invite('c', 'd', T0 + 500);
    expect(book.sweep(T0 + PARTY_INVITE_MS + 1)).toEqual([{ from: 'a', to: 'b' }]);
    expect(book.hasInvite('a', 'b', T0)).toBe(false);
    expect(book.hasInvite('c', 'd', T0 + PARTY_INVITE_MS + 1)).toBe(true);
    // Each lapse is reported once.
    expect(book.sweep(T0 + PARTY_INVITE_MS + 2)).toEqual([]);
    expect(book.sweep(T0 + 500 + PARTY_INVITE_MS + 1)).toEqual([{ from: 'c', to: 'd' }]);
  });
});

describe('PartyBook leaving', () => {
  it('a party of three loses a member and stays', () => {
    const book = new PartyBook();
    formed(book, 'a', 'b');
    book.invite('a', 'c', T0 + 2000);
    book.respond('c', 'a', true, T0 + 2000);
    const res = book.leave('b')!;
    expect(res).toMatchObject({ remaining: ['a', 'c'], disbanded: false });
    expect(book.partyOf('b')).toBe('');
    expect(book.sameParty('a', 'c')).toBe(true);
  });

  it('a party of two disbands, clearing the last member', () => {
    const book = new PartyBook();
    formed(book, 'a', 'b');
    const res = book.leave('a')!;
    expect(res).toMatchObject({ remaining: ['b'], disbanded: true });
    expect(book.partyOf('b')).toBe('');
    expect(book.membersOf('b')).toEqual(['b']);
    expect(book.leave('a')).toBeNull();
  });

  it('leaving the room leaves the party', () => {
    const book = new PartyBook();
    formed(book, 'a', 'b');
    expect(book.removePlayer('a')?.disbanded).toBe(true);
    expect(book.removePlayer('zzz')).toBeNull();
  });
});

describe('pooled damage', () => {
  const party = (m: Record<string, string>) => (id: string) => m[id] ?? '';

  it('pools by party and picks the pool with the most damage', () => {
    const dmg = new Map([['a', 10], ['b', 10], ['c', 15]]);
    const pools = poolDamage(dmg, party({ a: 'p1', b: 'p1' }));
    expect(pools.get('p1')?.total).toBe(20);
    expect(pools.get('c')?.total).toBe(15);
    const res = tamingPool(dmg, 'c', party({ a: 'p1', b: 'p1' }))!;
    expect(res.key).toBe('p1');
    expect(res.topDamager).toBe('a');
    expect(res.damagers.sort()).toEqual(['a', 'b']);
  });

  it('a solo player with more damage than any party wins; the top damager is the biggest hitter', () => {
    const dmg = new Map([['a', 5], ['b', 9], ['c', 12]]);
    expect(tamingPool(dmg, 'a', party({ a: 'p1', b: 'p1' }))).toMatchObject({ key: 'p1', topDamager: 'b' });
    expect(tamingPool(dmg, 'a', party({}))).toMatchObject({ key: 'c', topDamager: 'c' });
  });

  it('a tie goes to the pool of the last hitter', () => {
    const dmg = new Map([['a', 10], ['b', 10], ['c', 20]]);
    const p = party({ a: 'p1', b: 'p1' });
    expect(tamingPool(dmg, 'c', p)?.key).toBe('c');
    expect(tamingPool(dmg, 'b', p)?.key).toBe('p1');
    // Inside the pool a tie goes to the last hitter.
    expect(tamingPool(dmg, 'b', p)?.topDamager).toBe('b');
    expect(tamingPool(dmg, 'a', p)?.topDamager).toBe('a');
  });

  it('nobody damaged it: no pool, unless the last hitter is the pool', () => {
    expect(tamingPool(new Map(), 'a', party({}))).toBeNull();
  });
});

describe('no friendly fire', () => {
  const base = { region: 'volcano_mine' as const, x: 0, z: 0, ko: false };
  it('refuses members of the same non-empty party, allows others', () => {
    const a = { ...base, id: 'a', party: 'p1' };
    const b = { ...base, id: 'b', party: 'p1' };
    const c = { ...base, id: 'c', party: 'p2' };
    const d = { ...base, id: 'd', party: '' };
    const e = { ...base, id: 'e', party: '' };
    expect(canHitPlayer(a, b, () => false)).toEqual({ ok: false, code: 'attack_party' });
    expect(canHitPlayer(a, c, () => false).ok).toBe(true);
    expect(canHitPlayer(d, e, () => false).ok).toBe(true);
    expect(canHitPlayer(a, d, () => false).ok).toBe(true);
  });
});
