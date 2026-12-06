import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import { AUTH_ROUTES, C2S, CLOSE_CODE, PLAYER_COLORS, ROOM, S2C } from '@qztycoon/shared';
import { createGameServer } from '../app.js';
import { AuthService } from '../auth/service.js';
import { MemoryStore } from '../auth/store.js';

let t: ColyseusTestServer;
const auth = new AuthService(new MemoryStore());
const PORT = 2568; // @colyseus/testing always listens here when given a Server
const BASE = `http://localhost:${PORT}`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  t = await boot(createGameServer({ auth, allowedOrigins: ['https://good.example'] }));
});
afterAll(async () => {
  await t.shutdown();
});

async function tokenFor(name: string): Promise<string> {
  return (await auth.register(name, 'correcthorse', `ip-${name}`)).token;
}

async function joinAs(roomId: string, token: string | undefined) {
  t.sdk.auth.token = token as string;
  const r = await t.sdk.joinById(roomId);
  await r.waitForInitialState();
  return r;
}

describe('IslandRoom', () => {
  it('only seats clients with a valid session, named after their account', async () => {
    const room = await t.createRoom(ROOM.ISLAND);
    await expect(joinAs(room.roomId, undefined)).rejects.toThrow();
    await expect(joinAs(room.roomId, 'not-a-real-token-but-long-enough')).rejects.toThrow();

    const a = await joinAs(room.roomId, await tokenFor('Alice'));
    const b = await joinAs(room.roomId, await tokenFor('Bob_2'));
    await wait(150);

    const sa = room.state.players.get(a.sessionId)!;
    const sb = room.state.players.get(b.sessionId)!;
    expect(room.state.players.size).toBe(2);
    expect(sa.name).toBe('Alice');
    expect(sb.name).toBe('Bob_2');
    expect(sa.color).toBe(PLAYER_COLORS[0]);
    expect(sb.color).toBe(PLAYER_COLORS[1]);

    const startX = sa.x;
    a.send(C2S.MOVE, { x: startX + 0.3, y: 0, z: sa.z, rotY: 0.5 });
    await wait(200);
    expect(b.state.players.get(a.sessionId)!.x).toBeCloseTo(startX + 0.3, 3);

    let correction: { x: number; z: number } | undefined;
    a.onMessage(S2C.CORRECT_POSITION, (m: { x: number; z: number }) => (correction = m));
    a.send(C2S.MOVE, { x: 55, y: 0, z: 55, rotY: 0 });
    await wait(200);
    expect(correction).toBeDefined();
    expect(sa.x).toBeCloseTo(startX + 0.3, 3);
    expect(room.state.serverTime).toBeGreaterThan(0);

    await b.leave();
    await wait(150);
    expect(room.state.players.size).toBe(1);
    await a.leave();
  });

  it('replaces the older connection when an account joins twice', async () => {
    const room = await t.createRoom(ROOM.ISLAND);
    const token = await tokenFor('Twice');
    const first = await joinAs(room.roomId, token);
    let closeCode = 0;
    first.onLeave((c: number) => (closeCode = c));
    const second = await joinAs(room.roomId, token);
    await wait(200);
    expect(closeCode).toBe(CLOSE_CODE.REPLACED);
    expect(room.state.players.size).toBe(1);
    expect(room.state.players.get(second.sessionId)?.name).toBe('Twice');
    await second.leave();
  });
});

describe('HTTP auth + origin checks', () => {
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

  it('registers, reads /me, checks names and logs out', async () => {
    const res = await post(AUTH_ROUTES.REGISTER, { name: 'Http_Dwarf', password: 'correcthorse' }, { Origin: 'https://good.example' });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://good.example');
    const { token } = (await res.json()) as { token: string };

    const me = await fetch(BASE + AUTH_ROUTES.ME, { headers: { Authorization: `Bearer ${token}` } });
    expect(((await me.json()) as { account: { name: string } }).account.name).toBe('Http_Dwarf');

    const avail = await fetch(`${BASE}${AUTH_ROUTES.NAME_AVAILABLE}?name=http_dwarf`);
    expect(await avail.json()).toEqual({ available: false, reason: 'name_taken' });

    const dup = await post(AUTH_ROUTES.REGISTER, { name: 'HTTP_DWARF', password: 'correcthorse' });
    expect(dup.status).toBe(409);
    expect(await dup.json()).toEqual({ error: 'name_taken' });

    const bad = await post(AUTH_ROUTES.LOGIN, { name: 'Http_Dwarf', password: 'wrongwrong' });
    expect(bad.status).toBe(401);

    await post(AUTH_ROUTES.LOGOUT, {}, { Authorization: `Bearer ${token}` });
    const after = await fetch(BASE + AUTH_ROUTES.ME, { headers: { Authorization: `Bearer ${token}` } });
    expect(after.status).toBe(401);
  });

  it('answers CORS preflight for allowed origins only', async () => {
    const ok = await fetch(BASE + AUTH_ROUTES.LOGIN, { method: 'OPTIONS', headers: { Origin: 'https://good.example' } });
    expect(ok.status).toBeLessThan(300);
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://good.example');
    expect(ok.headers.get('access-control-allow-headers')).toContain('Authorization');
    // A foreign page never gets its origin echoed back, so the browser blocks the real request.
    const evil = await fetch(BASE + AUTH_ROUTES.LOGIN, { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
    expect(evil.headers.get('access-control-allow-origin')).not.toBe('https://evil.example');
  });

  it('refuses auth calls and game connections from foreign origins', async () => {
    const res = await post(AUTH_ROUTES.LOGIN, { name: 'x', password: 'y' }, { Origin: 'https://evil.example' });
    expect(res.status).toBe(403);

    const room = await t.createRoom(ROOM.ISLAND);
    const token = await tokenFor('Origin_Test');
    // Matchmaking request from a foreign page is refused by onAuth.
    const mm = await fetch(`${BASE}/matchmake/joinById/${room.roomId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, Origin: 'https://evil.example' },
      body: '{}',
    });
    expect(mm.ok).toBe(false);

    // The WebSocket handshake itself is refused too.
    const status = await new Promise<number>((resolve) => {
      const ws = new WebSocket(`ws://localhost:${PORT}/${room.roomId}?sessionId=x`, { headers: { Origin: 'https://evil.example' } } as never);
      ws.onerror = () => resolve(403);
      ws.onopen = () => {
        ws.close();
        resolve(101);
      };
    });
    expect(status).toBe(403);
  });
});
