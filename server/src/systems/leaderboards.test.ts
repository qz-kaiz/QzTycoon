import { describe, expect, it, vi } from 'vitest';
import { LEADERBOARD_CACHE_MS, LEADERBOARD_SIZE, weekKey } from '@qztycoon/shared';
import {
  LeaderboardCache,
  boardMessage,
  mapLeaderboardRow,
  rankBoard,
  type LeaderboardRow,
} from './leaderboards.js';

const NOW = Date.UTC(2026, 11, 9, 12); // a Wednesday
const WEEK = weekKey(NOW);

function row(id: string, name: string, p: Partial<LeaderboardRow['stats']> = {}, week: Partial<LeaderboardRow['week']> = {}): LeaderboardRow {
  return {
    accountId: id,
    name,
    stats: { power: 0, species: 0, bestNetWorth: 0, earned: 0, ...p },
    week: { id: WEEK, power: 0, species: 0, earned: 0, ...week },
  };
}

describe('rankBoard', () => {
  const rows = [
    row('a', 'Ann', { power: 500, bestNetWorth: 1000, species: 3, earned: 800 }, { power: 100, earned: 100, species: 1 }),
    row('b', 'Bob', { power: 900, bestNetWorth: 400, species: 3, earned: 300 }, { power: 900, earned: 0, species: 0 }),
    row('c', 'Cy', { power: 0, bestNetWorth: 0, species: 0 }),
    row('d', 'Di', { power: 500, bestNetWorth: 50, species: 7, earned: 60 }, { id: '2020-W01', power: 0, earned: 0, species: 0 }),
  ];

  it('ranks all-time boards, ties share a rank, zeros are left out', () => {
    const power = rankBoard(rows, 'power', 'all', WEEK);
    expect(power.map((r) => [r.name, r.rank, r.value])).toEqual([['Bob', 1, 900], ['Ann', 2, 500], ['Di', 2, 500]]);
    expect(rankBoard(rows, 'richest', 'all', WEEK).map((r) => r.name)).toEqual(['Ann', 'Bob', 'Di']);
    expect(rankBoard(rows, 'species', 'all', WEEK).map((r) => [r.name, r.rank])).toEqual([['Di', 1], ['Ann', 2], ['Bob', 2]]);
  });

  it('weekly boards count gains since the baseline; a stale baseline scores 0', () => {
    expect(rankBoard(rows, 'power', 'week', WEEK).map((r) => [r.name, r.value])).toEqual([['Ann', 400]]);
    expect(rankBoard(rows, 'richest', 'week', WEEK).map((r) => [r.name, r.value])).toEqual([['Ann', 700], ['Bob', 300]]);
    expect(rankBoard(rows, 'species', 'week', WEEK).map((r) => [r.name, r.value])).toEqual([['Bob', 3], ['Ann', 2]]);
  });
});

describe('boardMessage', () => {
  it('sends the top rows and the requester row even outside the top', () => {
    const rows = Array.from({ length: 80 }, (_, i) => row(`a${i}`, `P${i}`, { power: 1000 - i }));
    const ranked = rankBoard(rows, 'power', 'all', WEEK);
    const msg = boardMessage(ranked, 'power', 'all', WEEK, 'a70');
    expect(msg.entries).toHaveLength(LEADERBOARD_SIZE);
    expect(msg.entries[0]).toEqual({ rank: 1, name: 'P0', value: 1000 });
    expect(msg.me).toEqual({ rank: 71, name: 'P70', value: 930 });
    expect(msg.entries[0]).not.toHaveProperty('accountId');
    expect(boardMessage(ranked, 'power', 'all', WEEK, 'nobody').me).toBeNull();
    expect(msg.week).toBe(WEEK);
  });

  it('a player with no score has no row', () => {
    const ranked = rankBoard([row('a', 'Ann', { power: 5 }), row('z', 'Zed')], 'power', 'all', WEEK);
    expect(boardMessage(ranked, 'power', 'all', WEEK, 'z').me).toBeNull();
  });
});

describe('LeaderboardCache', () => {
  it('reads the store once per cache window and shares it across boards', async () => {
    const source = { leaderboardRows: vi.fn(async () => [row('a', 'Ann', { power: 10, species: 2 })]) };
    const cache = new LeaderboardCache(source);
    const m1 = await cache.get('power', 'all', 'a', NOW);
    await cache.get('species', 'all', 'a', NOW + 1000);
    await cache.get('power', 'all', 'a', NOW + LEADERBOARD_CACHE_MS - 1);
    expect(source.leaderboardRows).toHaveBeenCalledTimes(1);
    expect(m1.me).toEqual({ rank: 1, name: 'Ann', value: 10 });
    await cache.get('power', 'all', 'a', NOW + LEADERBOARD_CACHE_MS);
    expect(source.leaderboardRows).toHaveBeenCalledTimes(2);
  });

  it('serves concurrent requests with one read', async () => {
    const source = { leaderboardRows: vi.fn(async () => [row('a', 'Ann', { power: 10 })]) };
    const cache = new LeaderboardCache(source);
    await Promise.all([cache.get('power', 'all', 'a', NOW), cache.get('power', 'week', 'a', NOW), cache.get('richest', 'all', 'a', NOW)]);
    expect(source.leaderboardRows).toHaveBeenCalledTimes(1);
  });

  it('answers empty when the store fails, logs once, and recovers', async () => {
    let fail = true;
    const source = {
      leaderboardRows: vi.fn(async () => {
        if (fail) throw new Error('db down: secret details');
        return [row('a', 'Ann', { power: 10 })];
      }),
    };
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cache = new LeaderboardCache(source);
    const m = await cache.get('power', 'all', 'a', NOW);
    expect(m).toMatchObject({ entries: [], me: null });
    await cache.get('power', 'all', 'a', NOW + 1);
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.mock.calls[0])).not.toContain('secret');
    fail = false;
    expect((await cache.get('power', 'all', 'a', NOW + 2)).me?.value).toBe(10);
    err.mockRestore();
  });
});

describe('mapLeaderboardRow (Postgres columns)', () => {
  it('maps numeric strings and nulls safely', () => {
    const r = mapLeaderboardRow({
      account_id: 'x', name: 'Ann', power: '1234.5', best_net_worth: 99, earned: null, species: '7',
      week_id: '2026-W50', week_power: 10, week_species: '2', week_earned: undefined,
    });
    expect(r).toEqual({
      accountId: 'x', name: 'Ann',
      stats: { power: 1234.5, bestNetWorth: 99, earned: 0, species: 7 },
      week: { id: '2026-W50', power: 10, species: 2, earned: 0 },
    });
  });

  it('turns garbage into zeros and an empty week id', () => {
    const r = mapLeaderboardRow({
      account_id: 'x', name: 'N', power: -5, best_net_worth: 'abc', earned: NaN, species: {}, week_id: 5,
      week_power: 'x', week_species: null, week_earned: Infinity,
    });
    expect(r.stats).toEqual({ power: 0, bestNetWorth: 0, earned: 0, species: 0 });
    expect(r.week).toEqual({ id: '', power: 0, species: 0, earned: 0 });
  });
});
