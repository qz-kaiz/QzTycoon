import { describe, expect, it } from 'vitest';
import { DINOS, LEADERBOARD_CACHE_MS, PARTY_INVITE_MS, PARTY_MAX, REGIONS, type LeaderboardMessage } from '@qztycoon/shared';
import {
  InviteBook,
  LeaderboardGate,
  MAX_INVITES_SHOWN,
  acceptSteps,
  clampToMap,
  elsewhereLines,
  formatBoardValue,
  inviteAction,
  mapGeometry,
  mapProjector,
  minimapWanted,
  partyMembers,
  pickTag,
  pinnedRow,
  plotCorners,
  weekLabel,
  type PlayerInfo,
} from './social';

const P = (id: string, party = '', region = 'volcano'): PlayerInfo => ({ id, name: id.toUpperCase(), color: 1, party, region, hp: 100, maxHp: 100, ko: false, power: 0 });

describe('partyMembers', () => {
  it('is empty when solo or unknown', () => {
    expect(partyMembers('a', [P('a'), P('b', 'p1')])).toEqual([]);
    expect(partyMembers('zz', [P('a')])).toEqual([]);
  });
  it('lists self first then the others of the same party', () => {
    const ms = partyMembers('b', [P('a', 'p1'), P('b', 'p1'), P('c', 'p2'), P('d', 'p1')]);
    expect(ms.map((m) => m.id)).toEqual(['b', 'a', 'd']);
  });
});

describe('InviteBook', () => {
  it('expires invites and shows the newest first, at most 3', () => {
    const b = new InviteBook();
    for (let i = 0; i < 5; i++) b.receive(`p${i}`, `N${i}`, 60_000, i);
    expect(b.shown(10).map((i) => i.from)).toEqual(['p4', 'p3', 'p2'].slice(0, MAX_INVITES_SHOWN));
    expect(b.shown(60_003).map((i) => i.from)).toEqual(['p4']);
    expect(b.prune(70_000)).toBe(true);
    expect(b.count(70_000)).toBe(0);
  });
  it('refreshes a repeat invite and removes answered ones', () => {
    const b = new InviteBook();
    b.receive('a', 'A', 1000, 0);
    b.receive('a', 'A', 5000, 500);
    expect(b.shown(1200)).toHaveLength(1);
    b.remove('a');
    expect(b.shown(1200)).toHaveLength(0);
  });
  it('remembers invites I sent while they live', () => {
    const b = new InviteBook();
    b.noteSent('x', 100);
    expect(b.sentLive('x', 100 + PARTY_INVITE_MS - 1)).toBe(true);
    expect(b.sentLive('x', 100 + PARTY_INVITE_MS)).toBe(false);
  });
});

describe('inviteAction', () => {
  it('allows inviting a free player', () => expect(inviteAction({ id: 'b', party: '' }, '', 0, false).disabled).toBe(false));
  it('disables for party mates, a full party, others in a party and live invites', () => {
    expect(inviteAction({ id: 'b', party: 'p1' }, 'p1', 2, false).kind).toBe('in_party');
    expect(inviteAction({ id: 'b', party: '' }, 'p1', PARTY_MAX, false).kind).toBe('full');
    expect(inviteAction({ id: 'b', party: 'p2' }, 'p1', 2, false).kind).toBe('other_party');
    expect(inviteAction({ id: 'b', party: '' }, '', 0, true).kind).toBe('sent');
  });
  it('accept leaves the old party first', () => {
    expect(acceptSteps(true)).toEqual(['leave', 'respond']);
    expect(acceptSteps(false)).toEqual(['respond']);
  });
});

describe('pickTag', () => {
  const tags = [
    { id: 'far', sx: 100, sy: 100, hw: 40, hh: 10, depth: 20 },
    { id: 'near', sx: 110, sy: 100, hw: 40, hh: 10, depth: 5 },
  ];
  it('picks the nearest containing tag', () => expect(pickTag(105, 100, tags)).toBe('near'));
  it('misses outside the padded box', () => expect(pickTag(300, 100, tags)).toBeNull());
});

describe('minimap geometry', () => {
  it('Volcano Island is the world circle with plots and a volcano', () => {
    const g = mapGeometry('volcano');
    expect(g.shape).toBe('circle');
    expect(g.plots).toHaveLength(8);
    expect(g.volcano).not.toBeNull();
    expect(g.icons.some((i) => i.kind === 'dock')).toBe(true);
  });
  it('mines are rects with layer lines; outer islands and the crater are circles', () => {
    const m = mapGeometry('volcano_mine');
    expect(m.shape).toBe('rect');
    expect(m.layerZ).toHaveLength(2);
    expect(mapGeometry('jungle').shape).toBe('circle');
    expect(mapGeometry('crater').shape).toBe('circle');
    expect(mapGeometry('crater').layerZ).toEqual([]);
  });
  it('the crater crack only shows while open', () => {
    expect(mapGeometry('volcano_mine').icons.length + 1).toBe(mapGeometry('volcano_mine', true).icons.length);
  });
  it('projects north-up: centre is the middle, -z is up, +x is right', () => {
    for (const id of Object.keys(REGIONS) as (keyof typeof REGIONS)[]) {
      const g = mapGeometry(id);
      const p = mapProjector(g, 180);
      expect(p.x(g.cx)).toBeCloseTo(90);
      expect(p.y(g.cz)).toBeCloseTo(90);
      expect(p.y(g.cz - 1)).toBeLessThan(p.y(g.cz));
      expect(p.x(g.cx + 1)).toBeGreaterThan(p.x(g.cx));
      // The far edge stays inside the canvas.
      expect(p.x(g.cx + g.halfW)).toBeLessThanOrEqual(180);
      expect(p.y(g.cz + g.halfH)).toBeLessThanOrEqual(180);
    }
  });
  it('clamps and builds plot corners', () => {
    expect(clampToMap(-5, 180)).toBe(6);
    expect(clampToMap(500, 180)).toBe(174);
    const c = plotCorners({ x: 10, z: 0, rotY: 0, size: 2 });
    expect(c).toHaveLength(4);
    expect(Math.min(...c.map((q) => q[0]))).toBeCloseTo(9);
  });
  it('lists members elsewhere', () => {
    const lines = elsewhereLines([P('a', 'p', 'jungle'), P('b', 'p', 'volcano')], 'volcano', 'b');
    expect(lines).toEqual(['A · Jungle Isle']);
  });
  it('minimap default: on in a party, off solo, saved choice wins', () => {
    expect(minimapWanted(null, true)).toBe(true);
    expect(minimapWanted(null, false)).toBe(false);
    expect(minimapWanted('off', true)).toBe(false);
    expect(minimapWanted('on', false)).toBe(true);
  });
});

describe('formatBoardValue', () => {
  it('formats per board and period', () => {
    expect(formatBoardValue('power', 'all', 12345)).toBe('12,345');
    expect(formatBoardValue('power', 'week', 1200)).toBe('+1,200');
    expect(formatBoardValue('richest', 'all', 2_500_000)).toBe('$2.5M');
    expect(formatBoardValue('richest', 'week', 2_500_000)).toBe('+$2.5M');
    expect(formatBoardValue('species', 'all', 123)).toBe(`123 / ${DINOS.length}`);
    expect(formatBoardValue('species', 'week', 5)).toBe('+5');
  });
  it('labels weeks and pins my row', () => {
    expect(weekLabel('2026-W50')).toBe('Week 50');
    expect(weekLabel('2026-W05')).toBe('Week 5');
    expect(pinnedRow(null, 'power', 'all')).toBeNull();
    expect(pinnedRow({ rank: 73, name: 'Brokk', value: 1234 }, 'power', 'all')).toEqual({ rank: '#73', value: '1,234' });
  });
});

describe('LeaderboardGate', () => {
  const msg = (board: 'power' | 'richest' = 'power'): LeaderboardMessage => ({ board, period: 'all', week: '2026-W50', entries: [], me: null });
  it('sends, then serves a fresh reply from the cache', () => {
    const sent: string[] = [];
    const g = new LeaderboardGate((b, p) => sent.push(`${b}:${p}`));
    expect(g.request('power', 'all', 0)).toBe('sent');
    expect(g.loading('power', 'all', 10)).toBe(true);
    g.reply(msg(), 100);
    expect(g.loading('power', 'all', 110)).toBe(false);
    expect(g.request('power', 'all', 5000)).toBe('cached');
    expect(sent).toEqual(['power:all']);
    expect(g.request('power', 'all', 100 + LEADERBOARD_CACHE_MS + 1)).toBe('sent');
  });
  it('queues only the latest request inside the one-second gap', () => {
    const sent: string[] = [];
    const g = new LeaderboardGate((b, p) => sent.push(`${b}:${p}`));
    g.request('power', 'all', 0);
    expect(g.request('richest', 'all', 100)).toBe('queued');
    expect(g.request('species', 'week', 200)).toBe('queued');
    expect(g.tick(500)).toBe(false);
    expect(g.tick(1000)).toBe(true);
    expect(sent).toEqual(['power:all', 'species:week']);
    expect(g.tick(3000)).toBe(false);
  });
  it('force refresh bypasses the cache but not the gap', () => {
    const sent: string[] = [];
    const g = new LeaderboardGate((b, p) => sent.push(`${b}:${p}`));
    g.request('power', 'all', 0);
    g.reply(msg(), 10);
    expect(g.request('power', 'all', 500, true)).toBe('queued');
    expect(g.request('power', 'all', 1500, true)).toBe('sent');
  });
  it('stops showing loading after a timeout', () => {
    const g = new LeaderboardGate(() => {});
    g.request('power', 'all', 0);
    expect(g.loading('power', 'all', 7000)).toBe(false);
  });
});
