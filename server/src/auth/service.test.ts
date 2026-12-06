import { describe, expect, it } from 'vitest';
import { SESSION_MS } from '@qztycoon/shared';
import { AuthError, AuthService, hashToken } from './service.js';
import { MemoryStore } from './store.js';

const IP = '1.2.3.4';

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return e instanceof AuthError ? e.code : 'unexpected';
  }
}

describe('AuthService', () => {
  it('registers, logs in and authenticates', async () => {
    const store = new MemoryStore();
    const auth = new AuthService(store);
    const reg = await auth.register('Thorin_1', 'hunter2hunter2', IP);
    expect(reg.account.name).toBe('Thorin_1');
    expect(reg.token.length).toBeGreaterThanOrEqual(40);

    // Only the hash of the token and of the password are stored.
    const acct = await store.findAccountByNameKey('thorin_1');
    expect(acct!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await store.findSession(reg.token)).toBeNull();
    expect(await store.findSession(hashToken(reg.token))).not.toBeNull();

    const me = await auth.authenticate(reg.token);
    expect(me.account.id).toBe(reg.account.id);

    const login = await auth.login('THORIN_1', 'hunter2hunter2', IP);
    expect(login.account.id).toBe(reg.account.id);
    expect(login.token).not.toBe(reg.token);
  });

  it('rejects bad names, weak passwords, duplicates (case-insensitive) and wrong passwords', async () => {
    const auth = new AuthService(new MemoryStore());
    expect(await code(auth.register('ab', 'longenough', IP))).toBe('invalid_name');
    expect(await code(auth.register('bad name', 'longenough', IP))).toBe('invalid_name');
    expect(await code(auth.register('xXfuckXx', 'longenough', IP))).toBe('invalid_name');
    expect(await code(auth.register('Gimli', 'short', IP))).toBe('weak_password');
    await auth.register('Gimli', 'longenough', IP);
    expect(await code(auth.register('gimli', 'longenough', IP))).toBe('name_taken');
    expect(await code(auth.login('Gimli', 'wrongpassword', IP))).toBe('bad_credentials');
    expect(await code(auth.login('Nobody', 'whatever1', IP))).toBe('bad_credentials');
    expect(await auth.nameAvailable('GIMLI', IP)).toEqual({ available: false, reason: 'name_taken' });
    expect(await auth.nameAvailable('Grapes', IP)).toEqual({ available: true });
  });

  it('locks a name after 5 failed logins', async () => {
    let t = 1_000_000;
    const auth = new AuthService(new MemoryStore(), { now: () => t });
    await auth.register('Balin', 'correcthorse', IP);
    for (let i = 0; i < 5; i++) expect(await code(auth.login('Balin', 'nope-nope', `9.9.9.${i}`))).toBe('bad_credentials');
    expect(await code(auth.login('Balin', 'correcthorse', IP))).toBe('rate_limited');
    t += 61_000;
    expect(await code(auth.login('Balin', 'correcthorse', IP))).toBe('ok');
  });

  it('slides the 90-day expiry and expires unused sessions', async () => {
    let t = 1_000_000;
    const store = new MemoryStore();
    const auth = new AuthService(store, { now: () => t });
    const { token, expiresAt } = await auth.register('Dwalin', 'correcthorse', IP);
    expect(expiresAt).toBe(t + SESSION_MS);

    t += 30 * 24 * 3600 * 1000; // 30 days later: renews
    const me = await auth.authenticate(token);
    expect(me.expiresAt).toBe(t + SESSION_MS);

    t += SESSION_MS + 1; // unused for 90 days: gone
    expect(await code(auth.authenticate(token))).toBe('unauthorized');
    expect(await store.findSession(hashToken(token))).toBeNull();
  });

  it('logs out one session or every session', async () => {
    const auth = new AuthService(new MemoryStore());
    const a = await auth.register('Ori', 'correcthorse', IP);
    const b = await auth.login('Ori', 'correcthorse', IP);
    await auth.logout(a.token);
    expect(await code(auth.authenticate(a.token))).toBe('unauthorized');
    expect(await code(auth.authenticate(b.token))).toBe('ok');
    const c = await auth.login('Ori', 'correcthorse', IP);
    await auth.logoutEverywhere(c.token);
    expect(await code(auth.authenticate(b.token))).toBe('unauthorized');
    expect(await code(auth.authenticate(c.token))).toBe('unauthorized');
  });
});
