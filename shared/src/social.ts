/**
 * Friends and leaderboards (Phase 6, wave 2). Parties of up to 4 players in one room: no friendly
 * fire, shared credit for monster and wild-dino kills, a minimap of each other, and boat trips
 * together. Leaderboards: Total Power, Richest and Species Found, each all-time and weekly.
 */

// ---------------------------------------------------------------------------------------------
// Parties
// ---------------------------------------------------------------------------------------------

export const PARTY_MAX = 4;
/** An invite expires after this long. */
export const PARTY_INVITE_MS = 60_000;
/** Party members in the same region within this range of a kill share its credit. */
export const PARTY_SHARE_RANGE = 40;

/** Each member's share of `total` cash split between `members` players (rounded down). */
export function splitCash(total: number, members: number): number {
  return members > 0 ? Math.floor(Math.max(0, total) / members) : 0;
}

// ---------------------------------------------------------------------------------------------
// Leaderboards
// ---------------------------------------------------------------------------------------------

export type LeaderboardId = 'power' | 'richest' | 'species';
export const LEADERBOARD_IDS: readonly LeaderboardId[] = ['power', 'richest', 'species'];
export type LeaderboardPeriod = 'all' | 'week';
export const LEADERBOARD_PERIODS: readonly LeaderboardPeriod[] = ['all', 'week'];

export function isLeaderboardId(v: unknown): v is LeaderboardId {
  return typeof v === 'string' && (LEADERBOARD_IDS as readonly string[]).includes(v);
}
export function isLeaderboardPeriod(v: unknown): v is LeaderboardPeriod {
  return typeof v === 'string' && (LEADERBOARD_PERIODS as readonly string[]).includes(v);
}

/** Rows per board. Your own row is always sent too. */
export const LEADERBOARD_SIZE = 50;
/** The server rebuilds a board at most this often. */
export const LEADERBOARD_CACHE_MS = 30_000;

export const LEADERBOARD_INFO: Record<LeaderboardId, { name: string; all: string; week: string }> = {
  power: { name: 'Total Power', all: 'Dino power', week: 'Power gained this week' },
  richest: { name: 'Richest', all: 'Best net worth (cash + vault + machines)', week: 'Cash earned this week' },
  species: { name: 'Species Found', all: 'Species owned', week: 'New species this week' },
};

/** ISO week in UTC, e.g. "2026-W50" (weeks start on Monday). */
export function weekKey(nowMs: number): string {
  const now = new Date(nowMs);
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayNum = d.getUTCDay() || 7; // Monday = 1 ... Sunday = 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum); // the Thursday of this week decides the year
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** What the boards rank, per account. */
export interface PlayerStats {
  power: number;
  /** Species ever owned (found.length). */
  species: number;
  bestNetWorth: number;
  /** Lifetime cash earned. */
  earned: number;
}

/** Stats when the leaderboard week `id` began for this player. */
export interface WeekBaseline {
  id: string;
  power: number;
  species: number;
  earned: number;
}

/** Keep `week` if it is the current week, else start a new baseline from `stats` (first play this week). */
export function rollWeek(week: WeekBaseline | null | undefined, nowMs: number, stats: PlayerStats): WeekBaseline {
  const id = weekKey(nowMs);
  if (week && week.id === id) return week;
  return { id, power: stats.power, species: stats.species, earned: stats.earned };
}

/**
 * A player's score on a board. All-time: power, best net worth, species found. Weekly: what they
 * gained since the week began (never below 0); 0 if they have not played this week.
 */
export function leaderboardScore(
  board: LeaderboardId,
  period: LeaderboardPeriod,
  stats: PlayerStats,
  week: WeekBaseline | null | undefined,
  currentWeek: string,
): number {
  if (period === 'all') {
    return board === 'power' ? stats.power : board === 'richest' ? stats.bestNetWorth : stats.species;
  }
  if (!week || week.id !== currentWeek) return 0;
  const gain = board === 'power' ? stats.power - week.power : board === 'richest' ? stats.earned - week.earned : stats.species - week.species;
  return Math.max(0, gain);
}

export interface LeaderboardEntry {
  /** 1-based; ties share a rank. */
  rank: number;
  name: string;
  value: number;
}

/**
 * Rank rows best first. Equal values share a rank (1, 2, 2, 4); rows with a value of 0 or less are
 * left out (nobody is listed for nothing).
 */
export function rankRows<T extends { value: number }>(rows: readonly T[]): (T & { rank: number })[] {
  const sorted = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  const out: (T & { rank: number })[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const prev = out[i - 1];
    const rank = prev && prev.value === sorted[i]!.value ? prev.rank : i + 1;
    out.push({ ...sorted[i]!, rank });
  }
  return out;
}
