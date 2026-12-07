/**
 * Leaderboards (pure + a small cache). Rows come from the account store; scores and ranks come from
 * shared `leaderboardScore` / `rankRows`. One cache per store, so every room in the process shares it.
 */
import {
  LEADERBOARD_CACHE_MS,
  LEADERBOARD_SIZE,
  leaderboardScore,
  rankRows,
  weekKey,
  type LeaderboardEntry,
  type LeaderboardId,
  type LeaderboardMessage,
  type LeaderboardPeriod,
  type PlayerStats,
  type WeekBaseline,
} from '@qztycoon/shared';

export interface LeaderboardRow {
  accountId: string;
  name: string;
  stats: PlayerStats;
  week: WeekBaseline;
}

export interface LeaderboardSource {
  leaderboardRows(): Promise<LeaderboardRow[]>;
}

function n(v: unknown): number {
  const x = typeof v === 'string' ? Number(v) : v;
  return typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0;
}

/** Columns the Postgres query returns for one account (see PgStore.leaderboardRows). */
export interface RawLeaderboardRow {
  account_id: string;
  name: string;
  power: unknown;
  best_net_worth: unknown;
  earned: unknown;
  species: unknown;
  week_id: unknown;
  week_power: unknown;
  week_species: unknown;
  week_earned: unknown;
}

export function mapLeaderboardRow(r: RawLeaderboardRow): LeaderboardRow {
  return {
    accountId: r.account_id,
    name: r.name,
    stats: { power: n(r.power), bestNetWorth: n(r.best_net_worth), earned: n(r.earned), species: Math.floor(n(r.species)) },
    week: { id: typeof r.week_id === 'string' ? r.week_id : '', power: n(r.week_power), species: Math.floor(n(r.week_species)), earned: n(r.week_earned) },
  };
}

export interface RankedRow extends LeaderboardEntry {
  accountId: string;
}

/** Scores every row on a board and ranks them (best first, ties share a rank, zeros left out). */
export function rankBoard(rows: readonly LeaderboardRow[], board: LeaderboardId, period: LeaderboardPeriod, currentWeek: string): RankedRow[] {
  return rankRows(rows.map((r) => ({ accountId: r.accountId, name: r.name, value: leaderboardScore(board, period, r.stats, r.week, currentWeek) })));
}

/** The reply for one player: the top rows and their own row (null if they have no score). */
export function boardMessage(ranked: readonly RankedRow[], board: LeaderboardId, period: LeaderboardPeriod, week: string, accountId: string): LeaderboardMessage {
  const strip = (r: RankedRow): LeaderboardEntry => ({ rank: r.rank, name: r.name, value: r.value });
  const mine = ranked.find((r) => r.accountId === accountId);
  return { board, period, week, entries: ranked.slice(0, LEADERBOARD_SIZE).map(strip), me: mine ? strip(mine) : null };
}

export class LeaderboardCache {
  private rows: LeaderboardRow[] = [];
  private fetchedAt = -Infinity;
  private week = '';
  private ranked = new Map<string, RankedRow[]>();
  private inflight: Promise<void> | null = null;
  private warned = false;

  constructor(
    private readonly source: LeaderboardSource,
    private readonly cacheMs = LEADERBOARD_CACHE_MS,
  ) {}

  private async refresh(now: number): Promise<void> {
    if (now - this.fetchedAt < this.cacheMs) return;
    this.inflight ??= (async () => {
      try {
        this.rows = await this.source.leaderboardRows();
        this.fetchedAt = now;
        this.week = weekKey(now);
        this.ranked.clear();
        this.warned = false;
      } finally {
        this.inflight = null;
      }
    })();
    await this.inflight;
  }

  /** Answers a request. When the store fails: empty entries, no own row, logged once. */
  async get(board: LeaderboardId, period: LeaderboardPeriod, accountId: string, now: number): Promise<LeaderboardMessage> {
    try {
      await this.refresh(now);
    } catch {
      if (!this.warned) {
        this.warned = true;
        console.error('[leaderboards] could not read the rows from the store');
      }
      return { board, period, week: weekKey(now), entries: [], me: null };
    }
    const key = `${board}:${period}`;
    let ranked = this.ranked.get(key);
    if (!ranked) {
      ranked = rankBoard(this.rows, board, period, this.week);
      this.ranked.set(key, ranked);
    }
    return boardMessage(ranked, board, period, this.week, accountId);
  }
}

const caches = new WeakMap<object, LeaderboardCache>();

/** The process-wide cache for a store. */
export function leaderboardCacheFor(source: LeaderboardSource): LeaderboardCache {
  let c = caches.get(source);
  if (!c) {
    c = new LeaderboardCache(source);
    caches.set(source, c);
  }
  return c;
}
