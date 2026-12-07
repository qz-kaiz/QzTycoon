/**
 * Parties, the minimap and leaderboards (Phase 6, wave 2): the pure rules behind the social UI.
 * Everything here takes plain data (and an explicit `now`) so it can be unit-tested.
 */
import {
  DINOS,
  ISLANDS,
  LEADERBOARD_CACHE_MS,
  MINE_LAYER_Z,
  PARTY_INVITE_MS,
  PARTY_MAX,
  PLOT_COUNT,
  PLOT_SIZE,
  PORTALS,
  REGIONS,
  VOLCANO_RADIUS,
  WORLD_RADIUS,
  formatCash,
  plotLayout,
  type LeaderboardId,
  type LeaderboardMessage,
  type LeaderboardPeriod,
  type RegionId,
} from '@qztycoon/shared';

// ---------------------------------------------------------------------------------------------
// Party membership
// ---------------------------------------------------------------------------------------------

/** What the client knows about one player (everyone's, from the synced state). */
export interface PlayerInfo {
  id: string;
  name: string;
  color: number;
  /** Party id, '' = none. */
  party: string;
  region: string;
  hp: number;
  maxHp: number;
  ko: boolean;
  power: number;
}

/** The party colour of name tags and the party list (teal, like the connected dot). */
export const PARTY_COLOR = 0x3bceac;
/** Name tags of players this close (blocks, same region) can be clicked to invite them. */
export const TAG_CLICK_RANGE = 30;

/** Members of `selfId`'s party (self first, then by name). Empty when solo. */
export function partyMembers(selfId: string, players: readonly PlayerInfo[]): PlayerInfo[] {
  const me = players.find((p) => p.id === selfId);
  if (!me || !me.party) return [];
  const rest = players.filter((p) => p.id !== selfId && p.party === me.party).sort((a, b) => a.name.localeCompare(b.name));
  return [me, ...rest];
}

export function samePartyAs(a: string, b: string): boolean {
  return a !== '' && a === b;
}

// ---------------------------------------------------------------------------------------------
// Invites
// ---------------------------------------------------------------------------------------------

export interface IncomingInvite {
  from: string;
  name: string;
  /** Wall-clock (performance.now) ms when it lapses. */
  expiresAt: number;
}

/** At most this many invite popups show at once (newest on top). */
export const MAX_INVITES_SHOWN = 3;

/** Pending invites to me, and the invites I sent that are still live. */
export class InviteBook {
  private incoming: IncomingInvite[] = [];
  private readonly sent = new Map<string, number>();

  /** An invite arrived (a repeat from the same player refreshes it). */
  receive(from: string, name: string, expiresInMs: number, now: number): void {
    this.incoming = this.incoming.filter((i) => i.from !== from);
    this.incoming.push({ from, name, expiresAt: now + Math.max(0, expiresInMs) });
  }

  /** Drop expired invites; true if anything went away. */
  prune(now: number): boolean {
    const before = this.incoming.length;
    this.incoming = this.incoming.filter((i) => i.expiresAt > now);
    for (const [id, until] of this.sent) if (until <= now) this.sent.delete(id);
    return this.incoming.length !== before;
  }

  /** Live invites, newest first, at most MAX_INVITES_SHOWN. */
  shown(now: number): IncomingInvite[] {
    return this.incoming
      .filter((i) => i.expiresAt > now)
      .slice(-MAX_INVITES_SHOWN)
      .reverse();
  }

  count(now: number): number {
    return this.incoming.filter((i) => i.expiresAt > now).length;
  }

  remove(from: string): void {
    this.incoming = this.incoming.filter((i) => i.from !== from);
  }

  clear(): void {
    this.incoming = [];
    this.sent.clear();
  }

  /** I just invited `target`: the button stays disabled while that invite lives. */
  noteSent(target: string, now: number): void {
    this.sent.set(target, now + PARTY_INVITE_MS);
  }

  sentLive(target: string, now: number): boolean {
    return (this.sent.get(target) ?? 0) > now;
  }

  /** For the dev hook: [{ from, name, expiresInMs }]. */
  snapshot(now: number): { from: string; name: string; expiresInMs: number }[] {
    return this.incoming.filter((i) => i.expiresAt > now).map((i) => ({ from: i.from, name: i.name, expiresInMs: Math.round(i.expiresAt - now) }));
  }
}

export type InviteKind = 'invite' | 'in_party' | 'full' | 'sent' | 'other_party' | 'ko';
export interface InviteAction {
  kind: InviteKind;
  label: string;
  disabled: boolean;
  /** Why it is disabled (tooltip), or '' when it can be used. */
  reason: string;
}

/** What the Invite button for `target` does right now. */
export function inviteAction(target: { id: string; party: string }, myParty: string, memberCount: number, sentLive: boolean, short = false): InviteAction {
  if (myParty && target.party === myParty) return { kind: 'in_party', label: 'In your party', disabled: true, reason: 'Already in your party' };
  if (myParty && memberCount >= PARTY_MAX) return { kind: 'full', label: 'Party full', disabled: true, reason: `A party holds ${PARTY_MAX} players` };
  if (target.party) return { kind: 'other_party', label: short ? 'In a party' : 'In another party', disabled: true, reason: 'They are already in a party' };
  if (sentLive) return { kind: 'sent', label: short ? 'Sent' : 'Invite sent', disabled: true, reason: 'Waiting for their answer' };
  return { kind: 'invite', label: short ? 'Invite' : 'Invite to party', disabled: false, reason: '' };
}

/** Seconds left on an invite, for display. */
export function inviteSecondsLeft(expiresAt: number, now: number): number {
  return Math.max(0, Math.ceil((expiresAt - now) / 1000));
}

/** 0..1 of an invite's time left (for the countdown bar). */
export function inviteFraction(expiresAt: number, now: number, total = PARTY_INVITE_MS): number {
  return Math.max(0, Math.min(1, (expiresAt - now) / total));
}

/**
 * Accepting while you are in a party sends PARTY_LEAVE first (the server handles messages in
 * order); returns the messages to send.
 */
export function acceptSteps(inParty: boolean): ('leave' | 'respond')[] {
  return inParty ? ['leave', 'respond'] : ['respond'];
}

// ---------------------------------------------------------------------------------------------
// Name-tag picking
// ---------------------------------------------------------------------------------------------

export interface TagBox {
  id: string;
  /** Screen centre and half size in pixels. */
  sx: number;
  sy: number;
  hw: number;
  hh: number;
  /** View depth (smaller = nearer). */
  depth: number;
}

/** The nearest tag whose box contains the pointer (a little padding makes thin tags easy to hit). */
export function pickTag(px: number, py: number, tags: readonly TagBox[], pad = 4): string | null {
  let best: TagBox | null = null;
  for (const t of tags) {
    if (Math.abs(px - t.sx) > t.hw + pad || Math.abs(py - t.sy) > t.hh + pad) continue;
    if (!best || t.depth < best.depth) best = t;
  }
  return best?.id ?? null;
}

/** Pixels per world unit at `depth` for a camera with vertical `fovDeg` and a `viewH`-tall view. */
export function pixelsPerUnit(viewH: number, fovDeg: number, depth: number): number {
  return viewH / 2 / (Math.tan((fovDeg * Math.PI) / 360) * Math.max(0.01, depth));
}

/** Hint under the pointer while it hovers a name tag. */
export function tagHint(name: string, inParty: boolean): string {
  return inParty ? 'In your party' : `Click to invite ${name}`;
}

// ---------------------------------------------------------------------------------------------
// Minimap
// ---------------------------------------------------------------------------------------------

export interface MapIcon {
  kind: 'portal' | 'dock' | 'cave';
  x: number;
  z: number;
}

export interface MapGeometry {
  region: RegionId;
  shape: 'circle' | 'rect';
  /** World centre of the shape and its half extents. */
  cx: number;
  cz: number;
  halfW: number;
  halfH: number;
  /** Mines: z of the layer lines. */
  layerZ: number[];
  /** Volcano Island: the volcano, and plot squares (centre + rotation). */
  volcano: { x: number; z: number; r: number } | null;
  plots: { index: number; x: number; z: number; rotY: number; size: number }[];
  icons: MapIcon[];
  /** Solid pillars (mines), small and dim. */
  obstacles: { x: number; z: number; r: number }[];
}

/** The outline and landmarks of a region, in world coordinates. `eruptionOpen` adds the crater crack. */
export function mapGeometry(region: RegionId, eruptionOpen = false): MapGeometry {
  const r = REGIONS[region];
  let shape: MapGeometry['shape'] = 'circle';
  let cx = r.origin.x;
  let cz = r.origin.z;
  let halfW = WORLD_RADIUS;
  let halfH = WORLD_RADIUS;
  if (r.rect) {
    shape = 'rect';
    cx = (r.rect.minX + r.rect.maxX) / 2;
    cz = (r.rect.minZ + r.rect.maxZ) / 2;
    halfW = (r.rect.maxX - r.rect.minX) / 2;
    halfH = (r.rect.maxZ - r.rect.minZ) / 2;
  } else if (r.circle) {
    cx = r.circle.x;
    cz = r.circle.z;
    halfW = halfH = r.circle.r;
  }
  const icons: MapIcon[] = [];
  for (const p of PORTALS) {
    if (p.region !== region || (p.eruptionOnly && !eruptionOpen)) continue;
    icons.push({ kind: p.id.endsWith('_in') && r.kind === 'surface' ? 'cave' : 'portal', x: p.x, z: p.z });
  }
  if (r.kind === 'surface') icons.push({ kind: 'dock', x: ISLANDS[r.island].dock.x, z: ISLANDS[r.island].dock.z });
  const onVolcano = region === 'volcano';
  return {
    region,
    shape,
    cx,
    cz,
    halfW,
    halfH,
    layerZ: r.kind === 'mine' && region !== 'crater' ? MINE_LAYER_Z.map((z) => r.origin.z + z) : [],
    volcano: onVolcano ? { x: 0, z: 0, r: VOLCANO_RADIUS } : null,
    plots: onVolcano
      ? Array.from({ length: PLOT_COUNT }, (_, i) => {
          const l = plotLayout(i);
          return { index: i, x: l.x, z: l.z, rotY: l.rotY, size: PLOT_SIZE };
        })
      : [],
    icons,
    obstacles: r.kind === 'mine' ? r.obstacles.filter((o) => o.r < 6).map((o) => ({ x: o.x, z: o.z, r: o.r })) : [],
  };
}

export interface MapProjector {
  /** Pixels per world unit. */
  scale: number;
  /** Map world (x, z) to canvas pixels, north-up (screen up = -z, screen right = +x). */
  x(wx: number): number;
  y(wz: number): number;
}

/** Fit `geo` into a `size` x `size` canvas with `pad` pixels around it. */
export function mapProjector(geo: MapGeometry, size: number, pad = 8): MapProjector {
  const scale = (size - pad * 2) / (2 * Math.max(geo.halfW, geo.halfH));
  const mid = size / 2;
  return {
    scale,
    x: (wx) => mid + (wx - geo.cx) * scale,
    y: (wz) => mid + (wz - geo.cz) * scale,
  };
}

/** Clamp a map position to stay inside the canvas (a member just outside the outline still shows). */
export function clampToMap(v: number, size: number, margin = 6): number {
  return Math.max(margin, Math.min(size - margin, v));
}

/** Canvas rotation of the "you" arrow for a player facing `rotY` (0 = pointing down the canvas = +z). */
export function arrowAngle(rotY: number): number {
  // The arrow is drawn pointing up (-z); facing (sin r, cos r) maps to the canvas vector (sin r, cos r).
  return Math.PI - rotY;
}

/** Corners (world) of a plot square. */
export function plotCorners(p: { x: number; z: number; rotY: number; size: number }): [number, number][] {
  const h = p.size / 2;
  const c = Math.cos(p.rotY);
  const s = Math.sin(p.rotY);
  // Local x -> (cos, -sin), local z -> (sin, cos) for a rotation about the vertical axis.
  return ([[-h, -h], [h, -h], [h, h], [-h, h]] as const).map(([lx, lz]) => [p.x + lx * c + lz * s, p.z - lx * s + lz * c] as [number, number]);
}

/** "Brokk · Jungle Isle" lines for party members in other regions. */
export function elsewhereLines(members: readonly PlayerInfo[], myRegion: string, selfId: string): string[] {
  return members.filter((m) => m.id !== selfId && m.region !== myRegion).map((m) => `${m.name} · ${regionName(m.region)}`);
}

export function regionName(region: string): string {
  return (REGIONS as Record<string, { name: string } | undefined>)[region]?.name ?? 'somewhere';
}

/** Short place chip for the party list ("Jungle Isle", "Volcano Mine"). */
export const regionChip = regionName;

export const MINIMAP_KEY = 'dwarfland.minimap';
/** Saved choice 'on' / 'off', or null when the player never chose. */
export function minimapWanted(saved: string | null, inParty: boolean): boolean {
  if (saved === 'on') return true;
  if (saved === 'off') return false;
  return inParty;
}

// ---------------------------------------------------------------------------------------------
// Leaderboards
// ---------------------------------------------------------------------------------------------

export const BOARD_TABS: { id: LeaderboardId; icon: string }[] = [
  { id: 'power', icon: '⚡' },
  { id: 'richest', icon: '💰' },
  { id: 'species', icon: '🦖' },
];

const grouped = (n: number) => Math.round(n).toLocaleString('en-US');

/** A board value as shown: power with separators, Richest as cash, species as "x / 264" (all time) or "+n". */
export function formatBoardValue(board: LeaderboardId, period: LeaderboardPeriod, value: number): string {
  if (period === 'week') return board === 'richest' ? `+${formatCash(value)}` : `+${grouped(value)}`;
  if (board === 'richest') return formatCash(value);
  if (board === 'species') return `${grouped(value)} / ${DINOS.length}`;
  return grouped(value);
}

/** "Week 50" from a weekKey like "2026-W50". */
export function weekLabel(week: string): string {
  const m = /W0*(\d+)$/.exec(week);
  return m ? `Week ${m[1]}` : week;
}

export const boardKey = (board: LeaderboardId, period: LeaderboardPeriod): string => `${board}:${period}`;

/** The server answers at most one leaderboard request per second per player. */
export const BOARD_MIN_GAP_MS = 1000;
/** A request with no answer for this long stops showing "Loading". */
const BOARD_TIMEOUT_MS = 6000;

export type GateDecision = 'cached' | 'sent' | 'queued';

/**
 * Asks for leaderboards without flooding the server: replies younger than LEADERBOARD_CACHE_MS are
 * reused, at most one request goes out per second, and while waiting only the latest wish is kept.
 */
export class LeaderboardGate {
  private readonly cache = new Map<string, { msg: LeaderboardMessage; at: number }>();
  private lastSentAt = -Infinity;
  private pending: { board: LeaderboardId; period: LeaderboardPeriod } | null = null;
  private inflight = new Map<string, number>();

  constructor(private readonly send: (board: LeaderboardId, period: LeaderboardPeriod) => void) {}

  request(board: LeaderboardId, period: LeaderboardPeriod, now: number, force = false): GateDecision {
    const hit = this.cache.get(boardKey(board, period));
    if (!force && hit && now - hit.at < LEADERBOARD_CACHE_MS) {
      this.pending = null;
      return 'cached';
    }
    if (now - this.lastSentAt >= BOARD_MIN_GAP_MS) {
      this.fire(board, period, now);
      return 'sent';
    }
    this.pending = { board, period };
    return 'queued';
  }

  /** Call regularly: sends the queued request once the gap has passed. */
  tick(now: number): boolean {
    if (!this.pending || now - this.lastSentAt < BOARD_MIN_GAP_MS) return false;
    const { board, period } = this.pending;
    this.fire(board, period, now);
    return true;
  }

  private fire(board: LeaderboardId, period: LeaderboardPeriod, now: number): void {
    this.pending = null;
    this.lastSentAt = now;
    this.inflight.set(boardKey(board, period), now);
    this.send(board, period);
  }

  reply(msg: LeaderboardMessage, now: number): void {
    this.cache.set(boardKey(msg.board, msg.period), { msg, at: now });
    this.inflight.delete(boardKey(msg.board, msg.period));
  }

  get(board: LeaderboardId, period: LeaderboardPeriod): LeaderboardMessage | null {
    return this.cache.get(boardKey(board, period))?.msg ?? null;
  }

  /** True while a request for this board is queued or unanswered (and not too old). */
  loading(board: LeaderboardId, period: LeaderboardPeriod, now: number): boolean {
    if (this.pending && this.pending.board === board && this.pending.period === period) return true;
    const sentAt = this.inflight.get(boardKey(board, period));
    return sentAt !== undefined && now - sentAt < BOARD_TIMEOUT_MS;
  }

  /** The last reply per "board:period" (dev hook). */
  all(): Record<string, LeaderboardMessage> {
    const out: Record<string, LeaderboardMessage> = {};
    for (const [k, v] of this.cache) out[k] = v.msg;
    return out;
  }

  clear(): void {
    this.cache.clear();
    this.pending = null;
    this.inflight.clear();
    this.lastSentAt = -Infinity;
  }
}

/** "You #73  Brokk  1,234" row text parts for the pinned row. */
export function pinnedRow(me: LeaderboardMessage['me'], board: LeaderboardId, period: LeaderboardPeriod): { rank: string; value: string } | null {
  if (!me) return null;
  return { rank: `#${me.rank}`, value: formatBoardValue(board, period, me.value) };
}

/** Is this list row the player's own? (Names are unique per account.) */
export function isMyRow(entry: { rank: number; name: string }, me: LeaderboardMessage['me']): boolean {
  return !!me && entry.rank === me.rank && entry.name === me.name;
}
