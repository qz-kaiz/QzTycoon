/**
 * Account logic: register, login, session lookup with sliding expiry, logout.
 * Transport-agnostic so the HTTP routes and the game room's onAuth share it.
 */
import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import {
  SESSION_MS,
  SESSION_RENEW_AFTER_MS,
  checkAccountName,
  checkPassword,
  nameKey,
  type AccountInfo,
  type AuthErrorCode,
  type AuthSuccess,
  type MeResponse,
  type NameAvailableResponse,
} from '@qztycoon/shared';
import { FailureLimiter, WindowLimiter } from './rateLimit.js';
import type { AccountRecord, AccountStore } from './store.js';

export class AuthError extends Error {
  constructor(
    readonly code: AuthErrorCode,
    readonly retryAfterMs?: number,
  ) {
    super(code);
  }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function newToken(): string {
  return randomBytes(32).toString('base64url');
}

function info(a: AccountRecord): AccountInfo {
  return { id: a.id, name: a.name };
}

export interface AuthServiceOptions {
  /** Clock for tests. */
  now?: () => number;
}

export class AuthService {
  private readonly now: () => number;
  /** Failed logins per IP (generous, since players can share an IP) and per name (strict). */
  private readonly ipFailures = new FailureLimiter(20);
  private readonly nameFailures = new FailureLimiter();
  /** New accounts per IP. */
  private readonly registrations = new WindowLimiter(5, 60 * 60 * 1000);
  /** Name-availability checks per IP (the client debounces typing). */
  private readonly nameChecks = new WindowLimiter(60, 60 * 1000);
  /** A real hash to verify against when the name doesn't exist, so timing doesn't reveal it. */
  private dummyHash: Promise<string>;

  constructor(
    readonly store: AccountStore,
    opts: AuthServiceOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.dummyHash = hash(newToken());
  }

  async nameAvailable(name: unknown, ip: string): Promise<NameAvailableResponse> {
    const wait = this.nameChecks.hit(ip, this.now());
    if (wait > 0) throw new AuthError('rate_limited', wait);
    if (checkAccountName(name) !== 'ok') return { available: false, reason: 'invalid_name' };
    const existing = await this.store.findAccountByNameKey(nameKey(name as string));
    return existing ? { available: false, reason: 'name_taken' } : { available: true };
  }

  async register(name: unknown, password: unknown, ip: string): Promise<AuthSuccess> {
    if (checkAccountName(name) !== 'ok') throw new AuthError('invalid_name');
    if (checkPassword(password) !== 'ok') throw new AuthError('weak_password');
    const wait = this.registrations.hit(ip, this.now());
    if (wait > 0) throw new AuthError('rate_limited', wait);
    const n = name as string;
    const passwordHash = await hash(password as string);
    const account = await this.store.createAccount(n, nameKey(n), passwordHash);
    if (!account) throw new AuthError('name_taken');
    return this.startSession(account);
  }

  async login(name: unknown, password: unknown, ip: string): Promise<AuthSuccess> {
    if (typeof name !== 'string' || typeof password !== 'string' || name.length > 64 || password.length > 256) {
      throw new AuthError('bad_credentials');
    }
    const key = nameKey(name);
    const now = this.now();
    const wait = Math.max(this.ipFailures.retryAfter(ip, now), this.nameFailures.retryAfter(key, now));
    if (wait > 0) throw new AuthError('rate_limited', wait);

    const account = await this.store.findAccountByNameKey(key);
    const ok = account
      ? await verify(account.passwordHash, password).catch(() => false)
      : (await verify(await this.dummyHash, password).catch(() => false), false);
    if (!account || !ok) {
      this.ipFailures.fail(ip, now);
      this.nameFailures.fail(key, now);
      throw new AuthError('bad_credentials');
    }
    this.nameFailures.reset(key);
    return this.startSession(account);
  }

  /** Look up a session token, renewing its expiry. Throws unauthorized if missing/expired. */
  async authenticate(token: unknown): Promise<MeResponse> {
    if (typeof token !== 'string' || token.length < 20 || token.length > 128) throw new AuthError('unauthorized');
    const tokenHash = hashToken(token);
    const session = await this.store.findSession(tokenHash);
    const now = this.now();
    if (!session) throw new AuthError('unauthorized');
    if (session.expiresAt <= now) {
      await this.store.deleteSession(tokenHash);
      throw new AuthError('unauthorized');
    }
    const account = await this.store.findAccountById(session.accountId);
    if (!account) throw new AuthError('unauthorized');
    let expiresAt = session.expiresAt;
    const renewed = now + SESSION_MS;
    if (renewed - expiresAt >= SESSION_RENEW_AFTER_MS) {
      expiresAt = renewed;
      await this.store.updateSessionExpiry(tokenHash, expiresAt);
    }
    return { account: info(account), expiresAt };
  }

  async logout(token: unknown): Promise<void> {
    if (typeof token !== 'string') return;
    await this.store.deleteSession(hashToken(token));
  }

  async logoutEverywhere(token: unknown): Promise<void> {
    const me = await this.authenticate(token);
    await this.store.deleteSessionsForAccount(me.account.id);
  }

  private async startSession(account: AccountRecord): Promise<AuthSuccess> {
    const token = newToken();
    const expiresAt = this.now() + SESSION_MS;
    await this.store.createSession({ tokenHash: hashToken(token), accountId: account.id, expiresAt });
    return { token, account: info(account), expiresAt };
  }
}
