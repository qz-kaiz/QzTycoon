/**
 * Party rules (pure): invites, joining, leaving, disbanding. Players are session ids; the room
 * checks that a target is really connected and copies `partyOf` into the player state.
 */
import { PARTY_INVITE_MS, PARTY_MAX } from '@qztycoon/shared';

/** One invite per inviter per this long. */
export const PARTY_INVITE_GAP_MS = 1000;

export type InviteResult =
  | { ok: true; expiresInMs: number }
  | { ok: false; code: 'ignore' | 'party_invite_failed' | 'party_full' };

export type RespondResult =
  | { kind: 'expired' }
  | { kind: 'ignore' }
  /** The accepter is in a different party already. */
  | { kind: 'busy' }
  | { kind: 'declined'; inviter: string }
  | { kind: 'full'; inviter: string }
  | { kind: 'joined'; party: string; members: string[]; inviter: string };

export interface LeaveResult {
  party: string;
  /** Members still in the party (after the leaver went), before a disband clears them. */
  remaining: string[];
  /** True when the party ended because only one member was left (that member is in `remaining`). */
  disbanded: boolean;
}

interface Invite {
  from: string;
  to: string;
  expiresAt: number;
}

export class PartyBook {
  private parties = new Map<string, string[]>();
  private memberOf = new Map<string, string>();
  private invites = new Map<string, Invite>();
  private lastInviteAt = new Map<string, number>();
  private nextId = 1;

  partyOf(id: string): string {
    return this.memberOf.get(id) ?? '';
  }

  membersOf(id: string): string[] {
    const p = this.memberOf.get(id);
    return p ? [...(this.parties.get(p) ?? [])] : [id];
  }

  sameParty(a: string, b: string): boolean {
    const pa = this.memberOf.get(a);
    return pa !== undefined && pa === this.memberOf.get(b);
  }

  invite(from: string, to: string, now: number): InviteResult {
    if (from === to) return { ok: false, code: 'ignore' };
    const last = this.lastInviteAt.get(from);
    if (last !== undefined && now - last < PARTY_INVITE_GAP_MS) return { ok: false, code: 'ignore' };
    this.lastInviteAt.set(from, now);
    if (this.sameParty(from, to)) return { ok: false, code: 'ignore' };
    if (this.memberOf.has(to)) return { ok: false, code: 'party_invite_failed' };
    if (this.membersOf(from).length >= PARTY_MAX) return { ok: false, code: 'party_full' };
    this.invites.set(`${from}>${to}`, { from, to, expiresAt: now + PARTY_INVITE_MS });
    return { ok: true, expiresInMs: PARTY_INVITE_MS };
  }

  hasInvite(from: string, to: string, now: number): boolean {
    const inv = this.invites.get(`${from}>${to}`);
    return !!inv && inv.expiresAt > now;
  }

  respond(me: string, from: string, accept: boolean, now: number): RespondResult {
    const key = `${from}>${me}`;
    const inv = this.invites.get(key);
    if (!inv || inv.expiresAt <= now) {
      this.invites.delete(key);
      return { kind: 'expired' };
    }
    this.invites.delete(key);
    if (!accept) return { kind: 'declined', inviter: from };
    if (this.sameParty(from, me)) return { kind: 'ignore' };
    if (this.memberOf.has(me)) return { kind: 'busy' };
    // Accepting drops every other invite sent to the accepter.
    for (const [k, i] of this.invites) if (i.to === me) this.invites.delete(k);
    let party = this.memberOf.get(from);
    if (party === undefined) {
      party = `p${this.nextId++}`;
      this.parties.set(party, [from]);
      this.memberOf.set(from, party);
    }
    const members = this.parties.get(party)!;
    if (members.length >= PARTY_MAX) {
      this.tidy(party);
      return { kind: 'full', inviter: from };
    }
    members.push(me);
    this.memberOf.set(me, party);
    return { kind: 'joined', party, members: [...members], inviter: from };
  }

  /** Drops a party that ended up with fewer than two members. */
  private tidy(party: string): void {
    const members = this.parties.get(party);
    if (members && members.length < 2) {
      for (const m of members) this.memberOf.delete(m);
      this.parties.delete(party);
    }
  }

  /** Takes a player out of their party. Null if they had none. */
  leave(id: string): LeaveResult | null {
    const party = this.memberOf.get(id);
    if (party === undefined) return null;
    const members = (this.parties.get(party) ?? []).filter((m) => m !== id);
    this.memberOf.delete(id);
    if (members.length < 2) {
      for (const m of members) this.memberOf.delete(m);
      this.parties.delete(party);
      return { party, remaining: members, disbanded: true };
    }
    this.parties.set(party, members);
    return { party, remaining: [...members], disbanded: false };
  }

  /** A player left the room: forget their invites (sent and received) and their party. */
  removePlayer(id: string): LeaveResult | null {
    for (const [k, i] of this.invites) if (i.from === id || i.to === id) this.invites.delete(k);
    this.lastInviteAt.delete(id);
    return this.leave(id);
  }

  /** Forget invites that have lapsed. Returns them (once each) so the room can tell the inviters. */
  sweep(now: number): { from: string; to: string }[] {
    const lapsed: { from: string; to: string }[] = [];
    for (const [k, i] of this.invites) {
      if (i.expiresAt > now) continue;
      this.invites.delete(k);
      lapsed.push({ from: i.from, to: i.to });
    }
    return lapsed;
  }
}

// ---------------------------------------------------------------------------------------------
// Shared credit
// ---------------------------------------------------------------------------------------------

/** Pools damage by party: each key is a party id (or the player's own id when solo). */
export function poolDamage(damageBy: ReadonlyMap<string, number>, partyOf: (id: string) => string): Map<string, { total: number; members: Map<string, number> }> {
  const pools = new Map<string, { total: number; members: Map<string, number> }>();
  for (const [id, dmg] of damageBy) {
    const key = partyOf(id) || id;
    const pool = pools.get(key) ?? { total: 0, members: new Map() };
    pool.total += dmg;
    pool.members.set(id, (pool.members.get(id) ?? 0) + dmg);
    pools.set(key, pool);
  }
  return pools;
}

/**
 * The pool that beat a wild dino: the party (or solo player) with the most damage, a tie going to
 * the pool of the last hitter. Returns its member ids with damage and the top individual damager
 * (ties inside the pool go to the last hitter if they are in it, else the first listed).
 */
export function tamingPool(
  damageBy: ReadonlyMap<string, number>,
  lastHitBy: string,
  partyOf: (id: string) => string,
): { key: string; topDamager: string; damagers: string[] } | null {
  const pools = poolDamage(damageBy, partyOf);
  const lastKey = partyOf(lastHitBy) || lastHitBy;
  let bestKey = lastKey;
  let best = pools.get(lastKey)?.total ?? 0;
  for (const [key, pool] of pools) {
    if (pool.total > best) {
      best = pool.total;
      bestKey = key;
    }
  }
  const pool = pools.get(bestKey);
  if (!pool) return null;
  let top = '';
  let topDmg = -1;
  for (const [id, dmg] of pool.members) {
    if (dmg > topDmg || (dmg === topDmg && id === lastHitBy)) {
      top = id;
      topDmg = dmg;
    }
  }
  return { key: bestKey, topDamager: top, damagers: [...pool.members.keys()] };
}
