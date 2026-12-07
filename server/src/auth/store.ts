/** Storage interface for accounts and sessions, with an in-memory implementation for dev/tests. */
import { randomUUID } from 'node:crypto';
import type { SaveData } from '@qztycoon/shared';
import { sanitizeSave, type SaveStore } from '../saves/saveStore.js';
import { mapLeaderboardRow, type LeaderboardRow } from '../systems/leaderboards.js';

export interface AccountRecord {
  id: string;
  name: string;
  nameKey: string;
  passwordHash: string;
  createdAt: number;
}

export interface SessionRecord {
  tokenHash: string;
  accountId: string;
  expiresAt: number;
}

export interface AccountStore extends SaveStore {
  /** Human-readable name for logs ("memory", "postgres"). */
  readonly kind: string;
  init(): Promise<void>;
  /** Returns null if the name key is already taken. */
  createAccount(name: string, nameKey: string, passwordHash: string): Promise<AccountRecord | null>;
  findAccountByNameKey(nameKey: string): Promise<AccountRecord | null>;
  findAccountById(id: string): Promise<AccountRecord | null>;
  createSession(session: SessionRecord): Promise<void>;
  findSession(tokenHash: string): Promise<SessionRecord | null>;
  updateSessionExpiry(tokenHash: string, expiresAt: number): Promise<void>;
  deleteSession(tokenHash: string): Promise<void>;
  deleteSessionsForAccount(accountId: string): Promise<void>;
  /** Every account's leaderboard inputs (accounts with a save only). */
  leaderboardRows(): Promise<LeaderboardRow[]>;
  close(): Promise<void>;
}

/**
 * Keeps everything in process memory. Used for local dev and tests when DATABASE_URL is not set.
 * Accounts disappear when the server restarts.
 */
export class MemoryStore implements AccountStore {
  private saves = new Map<string, string>();
  readonly kind = 'memory';
  private accounts = new Map<string, AccountRecord>();
  private byKey = new Map<string, string>();
  private sessions = new Map<string, SessionRecord>();

  async init(): Promise<void> {}

  async createAccount(name: string, nameKey: string, passwordHash: string): Promise<AccountRecord | null> {
    if (this.byKey.has(nameKey)) return null;
    const rec: AccountRecord = { id: randomUUID(), name, nameKey, passwordHash, createdAt: Date.now() };
    this.accounts.set(rec.id, rec);
    this.byKey.set(nameKey, rec.id);
    return rec;
  }

  async findAccountByNameKey(nameKey: string): Promise<AccountRecord | null> {
    const id = this.byKey.get(nameKey);
    return id ? (this.accounts.get(id) ?? null) : null;
  }

  async findAccountById(id: string): Promise<AccountRecord | null> {
    return this.accounts.get(id) ?? null;
  }

  async createSession(session: SessionRecord): Promise<void> {
    this.sessions.set(session.tokenHash, { ...session });
  }

  async findSession(tokenHash: string): Promise<SessionRecord | null> {
    const s = this.sessions.get(tokenHash);
    return s ? { ...s } : null;
  }

  async updateSessionExpiry(tokenHash: string, expiresAt: number): Promise<void> {
    const s = this.sessions.get(tokenHash);
    if (s) s.expiresAt = expiresAt;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async deleteSessionsForAccount(accountId: string): Promise<void> {
    for (const [k, s] of this.sessions) if (s.accountId === accountId) this.sessions.delete(k);
  }

  async load(accountId: string): Promise<SaveData | null> {
    const raw = this.saves.get(accountId);
    return raw === undefined ? null : sanitizeSave(JSON.parse(raw));
  }

  async save(accountId: string, data: SaveData): Promise<void> {
    this.saves.set(accountId, JSON.stringify(data));
  }

  async leaderboardRows(): Promise<LeaderboardRow[]> {
    const rows: LeaderboardRow[] = [];
    for (const [accountId, raw] of this.saves) {
      const acc = this.accounts.get(accountId);
      if (!acc) continue;
      // Same fields the Postgres query reads, straight from the stored JSON.
      const d = JSON.parse(raw) as Record<string, any>;
      const week = d.week && typeof d.week === 'object' ? d.week : {};
      rows.push(
        mapLeaderboardRow({
          account_id: accountId,
          name: acc.name,
          power: d.power,
          best_net_worth: d.bestNetWorth,
          earned: d.earned,
          species: Array.isArray(d.found) ? d.found.length : 0,
          week_id: week.id,
          week_power: week.power,
          week_species: week.species,
          week_earned: week.earned,
        }),
      );
    }
    return rows;
  }

  async close(): Promise<void> {}
}
