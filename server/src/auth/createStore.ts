import { MemoryStore, type AccountStore } from './store.js';
import { PgStore } from './pgStore.js';

/**
 * Picks the account store from the environment:
 * - DATABASE_URL set: Postgres (Supabase). Tables are created on first start.
 * - otherwise: in-memory (local dev and tests). Accounts are lost on restart.
 */
export function createStoreFromEnv(env: NodeJS.ProcessEnv = process.env): AccountStore {
  const url = env.DATABASE_URL?.trim();
  if (url) return new PgStore({ connectionString: url, caCert: env.DATABASE_CA_CERT?.trim() || undefined });
  if (env.NODE_ENV === 'production') {
    console.warn('[auth] DATABASE_URL is not set: accounts are kept in memory and vanish when the server restarts.');
  }
  return new MemoryStore();
}
