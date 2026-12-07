/**
 * Postgres-backed store (Supabase in production). Only the game server talks to the database.
 *
 * Tables live in their own `dwarfland` schema, which Supabase's public REST API does not expose,
 * and row level security is switched on with no policies, so even if the schema were exposed the
 * anon/authenticated API roles could not read password hashes. The server connects as the
 * database owner, which bypasses RLS.
 */
import pg from 'pg';
import type { SaveData } from '@qztycoon/shared';
import { sanitizeSave } from '../saves/saveStore.js';
import { mapLeaderboardRow, type LeaderboardRow, type RawLeaderboardRow } from '../systems/leaderboards.js';
import type { AccountRecord, AccountStore, SessionRecord } from './store.js';

const MIGRATION = `
create schema if not exists dwarfland;

create table if not exists dwarfland.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists dwarfland.sessions (
  token_hash text primary key,
  account_id uuid not null references dwarfland.accounts(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists sessions_account_idx on dwarfland.sessions(account_id);
create index if not exists sessions_expires_idx on dwarfland.sessions(expires_at);

create table if not exists dwarfland.saves (
  account_id uuid primary key references dwarfland.accounts(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table dwarfland.accounts enable row level security;
alter table dwarfland.sessions enable row level security;
alter table dwarfland.saves enable row level security;
`;

interface AccountRow {
  id: string;
  name: string;
  name_key: string;
  password_hash: string;
  created_at: Date;
}

function toAccount(r: AccountRow): AccountRecord {
  return {
    id: r.id,
    name: r.name,
    nameKey: r.name_key,
    passwordHash: r.password_hash,
    createdAt: r.created_at.getTime(),
  };
}

export interface PgStoreOptions {
  connectionString: string;
  /** PEM CA certificate to verify the server (Supabase offers one to download). */
  caCert?: string;
}

export class PgStore implements AccountStore {
  readonly kind = 'postgres';
  private pool: pg.Pool;
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(opts: PgStoreOptions) {
    const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(opts.connectionString);
    this.pool = new pg.Pool({
      connectionString: opts.connectionString,
      max: 5,
      // Supabase requires TLS. Verify against the provided CA when we have it.
      ssl: isLocal ? undefined : opts.caCert ? { ca: opts.caCert } : { rejectUnauthorized: false },
    });
    if (!isLocal && !opts.caCert) {
      console.warn('[auth] DATABASE_CA_CERT not set: the database connection is encrypted but the server certificate is not verified.');
    }
  }

  async init(): Promise<void> {
    await this.pool.query(MIGRATION);
    // Expired sessions are useless; sweep them hourly.
    const sweep = () => void this.pool.query('delete from dwarfland.sessions where expires_at < now()').catch(() => {});
    sweep();
    this.cleanupTimer = setInterval(sweep, 60 * 60 * 1000);
    this.cleanupTimer.unref();
  }

  async createAccount(name: string, nameKey: string, passwordHash: string): Promise<AccountRecord | null> {
    const res = await this.pool.query<AccountRow>(
      `insert into dwarfland.accounts (name, name_key, password_hash) values ($1, $2, $3)
       on conflict (name_key) do nothing returning *`,
      [name, nameKey, passwordHash],
    );
    const row = res.rows[0];
    return row ? toAccount(row) : null;
  }

  async findAccountByNameKey(nameKey: string): Promise<AccountRecord | null> {
    const res = await this.pool.query<AccountRow>('select * from dwarfland.accounts where name_key = $1', [nameKey]);
    const row = res.rows[0];
    return row ? toAccount(row) : null;
  }

  async findAccountById(id: string): Promise<AccountRecord | null> {
    const res = await this.pool.query<AccountRow>('select * from dwarfland.accounts where id = $1', [id]);
    const row = res.rows[0];
    return row ? toAccount(row) : null;
  }

  async createSession(s: SessionRecord): Promise<void> {
    await this.pool.query(
      'insert into dwarfland.sessions (token_hash, account_id, expires_at) values ($1, $2, $3)',
      [s.tokenHash, s.accountId, new Date(s.expiresAt)],
    );
  }

  async findSession(tokenHash: string): Promise<SessionRecord | null> {
    const res = await this.pool.query<{ token_hash: string; account_id: string; expires_at: Date }>(
      'select token_hash, account_id, expires_at from dwarfland.sessions where token_hash = $1',
      [tokenHash],
    );
    const row = res.rows[0];
    return row ? { tokenHash: row.token_hash, accountId: row.account_id, expiresAt: row.expires_at.getTime() } : null;
  }

  async updateSessionExpiry(tokenHash: string, expiresAt: number): Promise<void> {
    await this.pool.query('update dwarfland.sessions set expires_at = $2 where token_hash = $1', [
      tokenHash,
      new Date(expiresAt),
    ]);
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.pool.query('delete from dwarfland.sessions where token_hash = $1', [tokenHash]);
  }

  async deleteSessionsForAccount(accountId: string): Promise<void> {
    await this.pool.query('delete from dwarfland.sessions where account_id = $1', [accountId]);
  }

  async load(accountId: string): Promise<SaveData | null> {
    const res = await this.pool.query<{ data: unknown }>('select data from dwarfland.saves where account_id = $1', [accountId]);
    const row = res.rows[0];
    return row ? sanitizeSave(row.data) : null;
  }

  async save(accountId: string, data: SaveData): Promise<void> {
    await this.pool.query(
      `insert into dwarfland.saves (account_id, data, updated_at) values ($1, $2::jsonb, now())
       on conflict (account_id) do update set data = excluded.data, updated_at = now()`,
      [accountId, JSON.stringify(data)],
    );
  }

  /**
   * Board inputs for every account, read straight from the save JSON (no whole blobs). Each field is
   * cast only when it really is a number / array, so a bad save scores 0 instead of failing the query.
   */
  async leaderboardRows(): Promise<LeaderboardRow[]> {
    const num = (path: string) => `case when jsonb_typeof(${path}) = 'number' then (${path})::text::float8 else 0 end`;
    const res = await this.pool.query<RawLeaderboardRow>(
      `select a.id::text as account_id, a.name,
         ${num("s.data->'power'")} as power,
         ${num("s.data->'bestNetWorth'")} as best_net_worth,
         ${num("s.data->'earned'")} as earned,
         case when jsonb_typeof(s.data->'found') = 'array' then jsonb_array_length(s.data->'found') else 0 end as species,
         case when jsonb_typeof(s.data->'week'->'id') = 'string' then s.data->'week'->>'id' else '' end as week_id,
         ${num("s.data->'week'->'power'")} as week_power,
         ${num("s.data->'week'->'species'")} as week_species,
         ${num("s.data->'week'->'earned'")} as week_earned
       from dwarfland.saves s join dwarfland.accounts a on a.id = s.account_id`,
    );
    return res.rows.map(mapLeaderboardRow);
  }

  async close(): Promise<void> {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    await this.pool.end();
  }
}
