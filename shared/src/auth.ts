/**
 * Account + session contract shared by client and server (Phase 1).
 *
 * Accounts are a name and a password, nothing else. The server hashes passwords with Argon2id,
 * hands out a 256-bit random session token, and stores only a SHA-256 hash of that token.
 * The client keeps the token in localStorage and sends it as `Authorization: Bearer <token>`
 * on HTTP calls and as the Colyseus auth token when joining a room.
 */
import { NAME_MAX, NAME_MIN, NAME_PATTERN } from './constants';
import { containsBlockedWord } from './filter';

export const PASSWORD_MIN = 8;
/** Upper bound so nobody can make the server hash a megabyte. */
export const PASSWORD_MAX = 128;

/** Sessions last this long and renew (slide) whenever they are used. */
export const SESSION_DAYS = 90;
export const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
/** Only write a renewed expiry when it would move by at least this much (limits DB writes). */
export const SESSION_RENEW_AFTER_MS = 24 * 60 * 60 * 1000;

/** Login/register throttling: this many failures within the window locks the key for LOCK_MS. */
export const AUTH_MAX_FAILURES = 5;
export const AUTH_FAILURE_WINDOW_MS = 60_000;
export const AUTH_LOCK_MS = 60_000;

/** HTTP routes (relative to the server's http(s) origin). */
export const AUTH_ROUTES = {
  REGISTER: '/auth/register', // POST AuthCredentials -> AuthSuccess
  LOGIN: '/auth/login', // POST AuthCredentials -> AuthSuccess
  LOGOUT: '/auth/logout', // POST (Bearer) -> { ok: true }
  ME: '/auth/me', // GET (Bearer) -> MeResponse
  NAME_AVAILABLE: '/auth/name-available', // GET ?name= -> NameAvailableResponse
} as const;

export type AuthErrorCode =
  | 'invalid_name' // fails NAME rules or the word filter
  | 'name_taken'
  | 'weak_password' // shorter than PASSWORD_MIN or longer than PASSWORD_MAX
  | 'bad_credentials' // wrong name or password (never says which)
  | 'rate_limited' // too many tries; see retryAfterMs
  | 'unauthorized' // missing, unknown or expired session token
  | 'forbidden_origin'
  | 'bad_request'
  | 'server_error';

export interface AuthCredentials {
  name: string;
  password: string;
}

export interface AccountInfo {
  id: string;
  /** Display name exactly as the player typed it at sign-up. */
  name: string;
}

export interface AuthSuccess {
  token: string;
  account: AccountInfo;
  /** Epoch ms when the session expires unless it is used again. */
  expiresAt: number;
}

export interface MeResponse {
  account: AccountInfo;
  expiresAt: number;
}

export interface NameAvailableResponse {
  available: boolean;
  /** Set when available is false. */
  reason?: Extract<AuthErrorCode, 'invalid_name' | 'name_taken'>;
}

export interface AuthErrorResponse {
  error: AuthErrorCode;
  /** For rate_limited: how long to wait before trying again. */
  retryAfterMs?: number;
}

/** Name check for accounts: shape rules plus the word filter. */
export function checkAccountName(name: unknown): 'ok' | 'invalid_name' {
  if (typeof name !== 'string') return 'invalid_name';
  if (name.length < NAME_MIN || name.length > NAME_MAX || !NAME_PATTERN.test(name)) {
    return 'invalid_name';
  }
  if (containsBlockedWord(name)) return 'invalid_name';
  return 'ok';
}

export function checkPassword(password: unknown): 'ok' | 'weak_password' {
  if (typeof password !== 'string') return 'weak_password';
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) return 'weak_password';
  return 'ok';
}

/** Case-insensitive uniqueness key for names. */
export function nameKey(name: string): string {
  return name.toLowerCase();
}

/**
 * Rough 0..4 strength score for the sign-up strength bar. Purely advisory: the only hard rule is
 * PASSWORD_MIN.
 */
export function passwordStrength(password: string): 0 | 1 | 2 | 3 | 4 {
  if (password.length < PASSWORD_MIN) return 0;
  let classes = 0;
  if (/[a-z]/.test(password)) classes++;
  if (/[A-Z]/.test(password)) classes++;
  if (/[0-9]/.test(password)) classes++;
  if (/[^A-Za-z0-9]/.test(password)) classes++;
  let score = 1;
  if (password.length >= 10) score++;
  if (password.length >= 14) score++;
  if (classes >= 3) score++;
  if (/^(.)\1+$/.test(password) || /^(password|12345678|qwerty)/i.test(password)) score = 1;
  return Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
}
