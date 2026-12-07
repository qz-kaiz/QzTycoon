import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import { DINO_SHOP_POS, DINO_BY_ID, PLOT_SLOTS, dinoPower, piecesNeeded, powerIncomeMultiplier, shopDay, shopFor, shopPrice, AUTH_ROUTES, C2S, CLOSE_CODE, PLAYER_COLORS, PLOT_RESERVE_MS, rockLayout, ROOM, S2C, plotLayout, type ChatMessage, type NoticeMessage } from '@qztycoon/shared';
import { RateLimiter } from '../systems/movement.js';
import { slotWorld } from '../systems/stations.js';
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

describe('plots', () => {
  /** Put a player's authoritative position somewhere (tests only). */
  function teleport(room: unknown, sessionId: string, x: number, z: number) {
    const rt = (room as { runtime: Map<string, { motion: { x: number; z: number } }> }).runtime.get(sessionId)!;
    rt.motion.x = x;
    rt.motion.z = z;
  }

  it('claims a plot, refuses a second one, and keeps it through a reload', async () => {
    const room = await t.createRoom(ROOM.ISLAND);
    room.autoDispose = false; // stay open while the owner reloads
    expect(room.state.plots.length).toBe(8);
    const token = await tokenFor('Plot_Owner');
    const a = await joinAs(room.roomId, token);
    const notices: NoticeMessage[] = [];
    a.onMessage(S2C.NOTICE, (m: NoticeMessage) => notices.push(m));

    a.send(C2S.CLAIM_PLOT, { plot: 3 }); // spawned at the ring, too far from plot 3
    await wait(100);
    expect(notices.pop()?.code).toBe('plot_too_far');

    const p3 = plotLayout(3);
    teleport(room, a.sessionId, p3.spawnX, p3.spawnZ);
    a.send(C2S.CLAIM_PLOT, { plot: 3 });
    await wait(100);
    expect(notices.pop()).toMatchObject({ code: 'plot_claimed', error: false });
    expect(room.state.plots[3]!.ownerName).toBe('Plot_Owner');
    expect(room.state.players.get(a.sessionId)!.plot).toBe(3);
    // Everyone sees the owner.
    expect(a.state.plots[3]!.ownerId).toBe(a.sessionId);

    const p4 = plotLayout(4);
    teleport(room, a.sessionId, p4.spawnX, p4.spawnZ);
    a.send(C2S.CLAIM_PLOT, { plot: 4 });
    await wait(100);
    expect(notices.pop()?.code).toBe('plot_already_own');

    // Reload: leave and join again with the same account.
    await a.leave();
    await wait(100);
    expect(room.state.plots[3]).toMatchObject({ ownerId: '', ownerName: 'Plot_Owner', reserved: true });
    const again = await joinAs(room.roomId, token);
    await wait(100);
    expect(room.state.plots[3]).toMatchObject({ ownerId: again.sessionId, reserved: false });
    const me = room.state.players.get(again.sessionId)!;
    expect(me.plot).toBe(3);
    expect(me.x).toBeCloseTo(p3.spawnX, 3); // spawns at its plot
    await again.leave();
  });
});

describe('chat', () => {
  it('broadcasts filtered lines, throttles spam and sends history to newcomers', async () => {
    const room = await t.createRoom(ROOM.ISLAND);
    const a = await joinAs(room.roomId, await tokenFor('Chatty'));
    const b = await joinAs(room.roomId, await tokenFor('Listener'));
    const heardByB: ChatMessage[] = [];
    b.onMessage(S2C.CHAT, (m: ChatMessage) => heardByB.push(m));
    const notices: NoticeMessage[] = [];
    a.onMessage(S2C.NOTICE, (m: NoticeMessage) => notices.push(m));

    a.send(C2S.CHAT, { text: '  hello   dwarves, what the fuck  ' });
    await wait(100);
    const line = heardByB.find((m) => !m.system)!;
    expect(line).toMatchObject({ from: a.sessionId, name: 'Chatty', text: 'hello dwarves, what the ****', system: false });

    // Second message right away is too fast.
    a.send(C2S.CHAT, { text: 'again' });
    await wait(100);
    expect(notices.pop()?.code).toBe('chat_slow');
    expect(heardByB.filter((m) => !m.system)).toHaveLength(1);

    // A newcomer gets the recent history, including join lines.
    let history: ChatMessage[] = [];
    t.sdk.auth.token = await tokenFor('Latecomer');
    const c = await t.sdk.joinById(room.roomId);
    c.onMessage(S2C.CHAT_HISTORY, (h: ChatMessage[]) => (history = h));
    await wait(150);
    expect(history.some((m) => m.text === 'hello dwarves, what the ****')).toBe(true);
    expect(history.some((m) => m.system && m.text === 'Listener arrived on the island.')).toBe(true);
    await Promise.all([a.leave(), b.leave(), c.leave()]);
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

type Rt = { motion: { x: number; z: number }; lastSwingAt: number; accountId: string; actionLimiter: unknown };
function runtime(room: unknown, sessionId: string): Rt {
  return (room as { runtime: Map<string, Rt> }).runtime.get(sessionId)!;
}
function teleport(room: unknown, sessionId: string, x: number, z: number) {
  const rt = runtime(room, sessionId);
  rt.motion.x = x;
  rt.motion.z = z;
}

describe('money loop (room)', () => {
  it('mines, deposits, collects, buys, leaves and gets the same plot contents back', async () => {
    const room = await t.createRoom(ROOM.ISLAND);
    room.autoDispose = false;
    const reg = await auth.register('Loop_Miner', 'correcthorse', 'ip-loop');
    const a = await joinAs(room.roomId, reg.token);
    const notices: NoticeMessage[] = [];
    a.onMessage(S2C.NOTICE, (m: NoticeMessage) => notices.push(m));
    const me = () => room.state.players.get(a.sessionId)!;

    // Claim plot 3.
    const p3 = plotLayout(3);
    teleport(room, a.sessionId, p3.spawnX, p3.spawnZ);
    a.send(C2S.CLAIM_PLOT, { plot: 3 });
    await wait(100);
    expect(me().plot).toBe(3);

    const furnace = slotWorld(3, 'furnace')!;
    const vault = slotWorld(3, 'vault')!;
    const rock = 1; // a stone rock (3 hp, 2 ore)
    expect(rockLayout(rock).ore).toBe('stone');
    const rl = rockLayout(rock);

    // Mine 26 stone (13 rocks), emptying the backpack into the furnace when full.
    let mined = 0;
    while (mined < 26) {
      teleport(room, a.sessionId, rl.x, rl.z);
      for (let i = 0; i < 3; i++) {
        runtime(room, a.sessionId).lastSwingAt = 0;
        a.send(C2S.MINE, { rock });
        await wait(30);
      }
      mined += 2;
      // Test-only: respawn the rock immediately so we can keep swinging at it.
      const r = room.state.rocks[rock]!;
      r.alive = true;
      r.hp = 3;
      if (mined % 10 === 0) {
        teleport(room, a.sessionId, furnace.x, furnace.z);
        a.send(C2S.DEPOSIT, {});
        await wait(60);
      }
    }
    teleport(room, a.sessionId, furnace.x, furnace.z);
    a.send(C2S.DEPOSIT, {});
    await wait(60);
    expect(me().mined.get('stone')).toBe(26);
    expect(me().carried.get('stone') ?? 0).toBe(0);

    // Let the furnace run a bit, then collect.
    await wait(1500);
    const plot = room.state.plots[3]!;
    expect(plot.vault).toBeGreaterThan(0);
    teleport(room, a.sessionId, vault.x, vault.z);
    a.send(C2S.COLLECT, {});
    await wait(100);
    expect(me().cash).toBeGreaterThan(0);
    expect(plot.vault).toBeLessThan(2); // furnace keeps smelting

    // Buy: top up cash (test-only) since 26 stone does not pay for the machines.
    me().cash = 1000;
    for (const id of ['conveyor', 'dropper_stone']) {
      const s = slotWorld(3, id === 'conveyor' ? 'conveyor' : 'dropper_stone')!;
      teleport(room, a.sessionId, s.x, s.z);
      a.send(C2S.BUY, { id });
      await wait(100);
    }
    expect([...plot.owned]).toEqual(['conveyor', 'dropper_stone']);
    expect(me().cash).toBe(1000 - 250);

    const cashBefore = me().cash;
    await a.leave();
    await wait(150);
    expect(room.state.plots[3]!.reserved).toBe(true);

    const again = await joinAs(room.roomId, reg.token);
    await wait(150);
    const me2 = room.state.players.get(again.sessionId)!;
    expect(me2.plot).toBe(3);
    expect([...room.state.plots[3]!.owned]).toEqual(['conveyor', 'dropper_stone']);
    expect(me2.cash).toBeCloseTo(cashBefore, 0);
    expect(me2.mined.get('stone')).toBe(26);
    await again.leave();
  });

  it('saves a reserved plot to the store before its reservation expires', async () => {
    const room = await t.createRoom(ROOM.ISLAND);
    room.autoDispose = false;
    const reg = await auth.register('Expiry_Owner', 'correcthorse', 'ip-exp');
    const a = await joinAs(room.roomId, reg.token);
    const p5 = plotLayout(5);
    teleport(room, a.sessionId, p5.spawnX, p5.spawnZ);
    a.send(C2S.CLAIM_PLOT, { plot: 5 });
    await wait(100);
    room.state.players.get(a.sessionId)!.cash = 777;
    const plot = room.state.plots[5]!;
    plot.owned.push('furnace_2');
    plot.vault = 12;
    await a.leave();
    await wait(150);
    const accountId = reg.account.id;
    // Wipe the leave-time save, then force expiry: the expiry hook must save again.
    await auth.store.save(accountId, { version: 1, cash: 0, plot: -1, owned: [], vault: 0, furnace: {}, mined: {}, carried: {} } as never);
    const roomAny = room as unknown as { plots: { expire: (now: number, cb: (i: number, id: string) => void) => unknown }; saveDetached: (i: number, id: string) => void; saveQueue: { flush(): Promise<void> } };
    roomAny.plots.expire(Date.now() + PLOT_RESERVE_MS + 1000, (i, id) => roomAny.saveDetached(i, id));
    await roomAny.saveQueue.flush();
    const saved = await auth.store.load(accountId);
    expect(saved?.cash).toBe(777);
    expect(saved?.owned).toEqual(['furnace_2']);
    expect(saved?.vault).toBe(12);
  });
});

describe('dinos (room)', () => {
  it('finds fossils, revives at the lab, and keeps the dino and power across a rejoin', async () => {
    const room = await t.createRoom(ROOM.ISLAND);
    room.autoDispose = false;
    (room as unknown as { rand: () => number }).rand = () => 0; // every break drops the first common
    const reg = await auth.register('Fossil_Hunter', 'correcthorse', 'ip-fossil');
    const a = await joinAs(room.roomId, reg.token);
    const notices: NoticeMessage[] = [];
    const found: { id: string; pieces: number; need: number; firstFind: boolean }[] = [];
    const gained: { id: string; level: number; how: string }[] = [];
    a.onMessage(S2C.NOTICE, (m: NoticeMessage) => notices.push(m));
    a.onMessage(S2C.FOSSIL_FOUND, (m: never) => found.push(m));
    a.onMessage(S2C.DINO_GAINED, (m: never) => gained.push(m));
    const me = () => room.state.players.get(a.sessionId)!;

    const p2 = plotLayout(2);
    teleport(room, a.sessionId, p2.spawnX, p2.spawnZ);
    a.send(C2S.CLAIM_PLOT, { plot: 2 });
    await wait(100);
    expect(me().plot).toBe(2);

    const rock = 1;
    const rl = rockLayout(rock);
    teleport(room, a.sessionId, rl.x, rl.z);
    let id = '';
    for (let n = 0; n < 3; n++) {
      for (let i = 0; i < 3; i++) {
        runtime(room, a.sessionId).lastSwingAt = 0;
        a.send(C2S.MINE, { rock });
        await wait(30);
      }
      const r = room.state.rocks[rock]!;
      r.alive = true;
      r.hp = 3;
      me().carried.clear(); // keep the backpack from filling
      await wait(20);
    }
    await wait(100);
    expect(found).toHaveLength(3);
    id = found[0]!.id;
    expect(found.map((f) => f.pieces)).toEqual([1, 2, 3]);
    expect(found[0]!.firstFind).toBe(true);
    expect(found[1]!.firstFind).toBe(false);
    expect(me().fossils.get(id)).toBe(3);
    expect(me().boneDust).toBeGreaterThan(0);

    // Too far from the lab: refused.
    a.send(C2S.REVIVE, { id });
    await wait(100);
    expect(notices.pop()?.code).toBe('station_too_far');

    const lab = slotWorld(2, 'fossil_lab')!;
    expect(PLOT_SLOTS.fossil_lab).toBeDefined();
    teleport(room, a.sessionId, lab.x, lab.z);
    a.send(C2S.REVIVE, { id: 'nonsense' });
    await wait(60);
    runtime(room, a.sessionId).actionLimiter = new RateLimiter(100);
    a.send(C2S.REVIVE, { id });
    await wait(150);
    expect(gained).toEqual([{ player: a.sessionId, id, level: 1, how: 'revived' }].map((g) => expect.objectContaining(g)));
    expect(me().dinos.get(id)).toBe(1);
    expect(me().fossils.has(id)).toBe(false);
    expect(me().power).toBe(dinoPower(id, 1));
    expect(piecesNeeded(id)).toBe(3);

    // Not enough pieces for another.
    a.send(C2S.REVIVE, { id });
    await wait(100);
    expect(notices.pop()?.code).toBe('dino_not_enough_pieces');

    const power = me().power;
    await a.leave();
    await wait(150);
    const again = await joinAs(room.roomId, reg.token);
    await wait(150);
    const me2 = room.state.players.get(again.sessionId)!;
    expect(me2.dinos.get(id)).toBe(1);
    expect(me2.power).toBe(power);
    await again.leave();
    // And across a full save/load (no held plot): the store has it too.
    const saved = await auth.store.load(reg.account.id);
    expect(saved?.dinos[id]).toBe(1);
  });

  it('sells shop dinos in range, once per day, and clears purchases on a new day', async () => {
    const room = await t.createRoom(ROOM.ISLAND);
    room.autoDispose = false;
    const reg = await auth.register('Shopper', 'correcthorse', 'ip-shop');
    const a = await joinAs(room.roomId, reg.token);
    const notices: NoticeMessage[] = [];
    a.onMessage(S2C.NOTICE, (m: NoticeMessage) => notices.push(m));
    const me = () => room.state.players.get(a.sessionId)!;
    runtime(room, a.sessionId).actionLimiter = new RateLimiter(100);
    const [cheap] = shopFor(room.state.shopDay);
    expect(room.state.shopDay).toBe(shopDay(Date.now()));
    me().cash = shopPrice(cheap!) * 3;

    a.send(C2S.BUY_DINO, { id: cheap });
    await wait(80);
    expect(notices.pop()?.code).toBe('station_too_far');

    teleport(room, a.sessionId, DINO_SHOP_POS.x, DINO_SHOP_POS.z);
    a.send(C2S.BUY_DINO, { id: 'nope' });
    a.send(C2S.BUY_DINO, { id: cheap });
    await wait(120);
    expect(me().dinos.get(cheap!)).toBe(1);
    expect(me().cash).toBe(shopPrice(cheap!) * 2);
    expect([...me().shopBought]).toEqual([cheap]);
    expect(me().power).toBe(dinoPower(cheap!, 1));

    a.send(C2S.BUY_DINO, { id: cheap });
    await wait(80);
    expect(notices.pop()?.code).toBe('shop_already_bought');

    // Day rolls over: purchases clear and it can be bought again (level 2) if still in the shop.
    room.state.shopDay = '2000-01-01';
    await wait(150);
    expect(room.state.shopDay).toBe(shopDay(Date.now()));
    expect(me().shopBought.length).toBe(0);
    a.send(C2S.BUY_DINO, { id: cheap });
    await wait(100);
    expect(me().dinos.get(cheap!)).toBe(2);
    expect(DINO_BY_ID.get(cheap!)).toBeDefined();
    await a.leave();
  });

  it('boosts a held plot with the last known power while the owner is offline', async () => {
    const room = await t.createRoom(ROOM.ISLAND);
    room.autoDispose = false;
    const reg = await auth.register('Power_Owner', 'correcthorse', 'ip-pow');
    const a = await joinAs(room.roomId, reg.token);
    const p6 = plotLayout(6);
    teleport(room, a.sessionId, p6.spawnX, p6.spawnZ);
    a.send(C2S.CLAIM_PLOT, { plot: 6 });
    await wait(100);
    room.state.players.get(a.sessionId)!.dinos.set('stegosaurus', 1);
    room.state.players.get(a.sessionId)!.power = dinoPower('stegosaurus', 1);
    await a.leave();
    await wait(150);
    const rt = (room as unknown as { plotRuntime: Map<number, { power: number }> }).plotRuntime.get(6)!;
    expect(rt.power).toBe(dinoPower('stegosaurus', 1));
    expect(powerIncomeMultiplier(rt.power)).toBeGreaterThan(1);
  });
});
