/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import { C2S, DINOS, REGIONS, ROOM, S2C, squadAttackMs, squadHitDamage, type HitMessage } from '@qztycoon/shared';
import { createGameServer } from '../app.js';
import { AuthService } from '../auth/service.js';
import { MemoryStore } from '../auth/store.js';
import type { IslandRoom } from './IslandRoom.js';

let t: ColyseusTestServer;
const auth = new AuthService(new MemoryStore());
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  t = await boot(createGameServer({ auth, allowedOrigins: ['https://good.example'] }));
});
afterAll(async () => {
  await t.shutdown();
});

async function until<T>(get: () => T | undefined | false, timeoutMs = 3000): Promise<T | undefined> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const v = get();
    if (v) return v;
    if (Date.now() > end) return undefined;
    await wait(15);
  }
}

async function join(roomId: string, name: string) {
  const reg = await auth.register(name, 'correcthorse', `ip-${name}`);
  t.sdk.auth.token = reg.token;
  const r = await t.sdk.joinById(roomId);
  await r.waitForInitialState();
  const hits: HitMessage[] = [];
  r.onMessage(S2C.HIT, (m: HitMessage) => hits.push(m));
  return { r, hits };
}

interface Internals {
  placePlayer(id: string, region: string, x: number, z: number): void;
  timeSource: () => number;
  runtime: Map<string, { target: string; squadNext: Map<string, number> }>;
  refreshSquad(player: unknown): void;
  squadAttack(player: unknown, rt: unknown, now: number): void;
}
const inner = (room: IslandRoom) => room as unknown as Internals;
const byBody = (b: string) => DINOS.find((d) => d.body === b)!.id;
const HUNTER = byBody('hunter');
const RAPTOR = byBody('raptor');
const FLYER = byBody('flyer');

/** Two players in the volcano mine; A owns the squad, B is a harmless sponge A has targeted. */
async function setup(name: string, squad: string[]) {
  const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
  room.autoDispose = false;
  const A = await join(room.roomId, `${name}_A`);
  const B = await join(room.roomId, `${name}_B`);
  const sa = room.state.players.get(A.r.sessionId)!;
  const sb = room.state.players.get(B.r.sessionId)!;
  for (const id of squad) sa.dinos.set(id, 3);
  A.r.send(C2S.SET_SQUAD, { ids: squad });
  await until(() => sa.squad.length === squad.length);
  const spawn = REGIONS.volcano_mine.spawn;
  inner(room).placePlayer(A.r.sessionId, 'volcano_mine', spawn.x, spawn.z);
  inner(room).placePlayer(B.r.sessionId, 'volcano_mine', spawn.x + 2, spawn.z);
  await until(() => sa.region === 'volcano_mine' && sb.region === 'volcano_mine');
  sb.hp = sb.maxHp = 1e9;
  const rt = inner(room).runtime.get(A.r.sessionId)!;
  rt.target = B.r.sessionId;
  // Freeze the clock; the test advances it by hand and runs the squad logic itself.
  let now = Date.now();
  inner(room).timeSource = () => now;
  const step = (ms: number) => {
    now += ms;
    inner(room).squadAttack(sa, rt, now);
  };
  return { room, A, B, sa, sb, rt, step, clock: () => now };
}

describe('squad attack styles (room)', () => {
  it('each dino fights on its own timer, with its own id and the same damage per second', async () => {
    const s = await setup('Styles', [HUNTER, RAPTOR, FLYER]);
    const seen = s.A.hits.length;
    for (let i = 0; i < 400; i++) s.step(25); // 10 s
    const ok = await until(() => s.A.hits.length >= seen + 1 && s.A.hits.filter((h) => h.kind === 'squad').length >= 20);
    expect(ok).toBeTruthy();
    await wait(80);
    const mine = s.A.hits.filter((h) => h.kind === 'squad');
    const count = (id: string) => mine.filter((h) => h.dino === id).length;
    expect(count(RAPTOR)).toBeGreaterThan(count(HUNTER));
    expect(count(FLYER)).toBeGreaterThan(count(HUNTER));
    // Rates match the intervals (10 s window, the first hit delayed < 0.5 s).
    for (const id of [HUNTER, RAPTOR, FLYER]) {
      const expected = 10000 / squadAttackMs(id);
      expect(Math.abs(count(id) - expected)).toBeLessThanOrEqual(1.5);
      for (const h of mine.filter((x) => x.dino === id)) {
        expect(h.damage).toBe(squadHitDamage(id, 3));
        expect(h.attacker).toBe(s.A.r.sessionId);
        expect(h.target).toBe(s.B.r.sessionId);
      }
    }
    // Damage per second (the old rate was squadDinoDamage per SQUAD_ATTACK_MS).
    const dealt = mine.reduce((a, h) => a + h.damage, 0);
    const oldPerSecond = [HUNTER, RAPTOR, FLYER].reduce((a, id) => a + (squadHitDamage(id, 3) * 1000) / squadAttackMs(id), 0);
    expect(Math.abs(dealt / 10 - oldPerSecond)).toBeLessThan(oldPerSecond * 0.15 + 2);
    s.room.timeSource = Date.now;
    await s.A.r.leave();
    await s.B.r.leave();
  });

  it('staggers the first hits of a fresh squad', async () => {
    const s = await setup('Stagger', [RAPTOR, byBody('duckbill'), HUNTER]);
    s.step(10);
    s.step(100);
    await wait(80);
    expect(s.A.hits.filter((h) => h.kind === 'squad')).toHaveLength(0);
    s.step(150); // 260 ms: only slot 0
    expect((await until(() => s.A.hits.filter((h) => h.kind === 'squad').length >= 1)) ? true : false).toBe(true);
    await wait(60);
    expect(s.A.hits.filter((h) => h.kind === 'squad').map((h) => h.dino)).toEqual([RAPTOR]);
    s.room.timeSource = Date.now;
    await s.A.r.leave();
    await s.B.r.leave();
  });

  it('changing the squad mid-fight cannot make a dino attack early', async () => {
    const s = await setup('Swap', [HUNTER]);
    for (let i = 0; i < 20; i++) s.step(25); // 500 ms: the hunter strikes once
    await until(() => s.A.hits.filter((h) => h.dino === HUNTER).length >= 1);
    const firstAt = s.clock();
    expect(s.sa.squad.length).toBe(1);
    // Add a raptor in front (hunter moves to slot 1). The message is refused in the mine, so edit directly.
    const setSquad = (ids: string[]) => {
      s.sa.squad.clear();
      for (const id of ids) s.sa.squad.push(id);
      inner(s.room).refreshSquad(s.sa);
    };
    s.sa.dinos.set(RAPTOR, 1);
    setSquad([RAPTOR, HUNTER]);
    expect(s.rt.squadNext.has(HUNTER)).toBe(true);
    expect(s.rt.squadNext.has(RAPTOR)).toBe(false);
    for (let i = 0; i < 100; i++) s.step(25); // 2.5 s
    await until(() => s.A.hits.filter((h) => h.dino === RAPTOR).length >= 1);
    await wait(100);
    const hunterHits = s.A.hits.filter((h) => h.dino === HUNTER).length;
    // The hunter never strikes more often than its interval allows, swap or not.
    expect(hunterHits).toBeGreaterThanOrEqual(2);
    expect(hunterHits).toBeLessThanOrEqual(1 + Math.ceil((s.clock() - firstAt) / squadAttackMs(HUNTER)));
    // The new raptor did not strike on the swap tick: it waited for its first-hit delay.
    expect(s.A.hits.filter((h) => h.dino === RAPTOR).length).toBeGreaterThanOrEqual(1);
    // Dropping a dino forgets its timer; it comes back with a fresh delayed start, not an instant strike.
    setSquad([RAPTOR]);
    expect(s.rt.squadNext.has(HUNTER)).toBe(false);
    setSquad([RAPTOR, HUNTER]);
    expect(s.rt.squadNext.has(HUNTER)).toBe(false);
    const n0 = s.A.hits.filter((h) => h.dino === HUNTER).length;
    s.step(10);
    await wait(80);
    expect(s.A.hits.filter((h) => h.dino === HUNTER).length).toBe(n0);
    s.room.timeSource = Date.now;
    await s.A.r.leave();
    await s.B.r.leave();
  });

  it('the squad defends its owner against a player who hits them, and never hits a party member', async () => {
    const s = await setup('Defend', [RAPTOR]);
    s.rt.target = '';
    s.sb.hp = s.sb.maxHp = 1e9;
    // B (no weapon tricks needed) attacks A: A's squad answers B.
    s.B.r.send(C2S.ATTACK, { target: s.A.r.sessionId });
    expect(await until(() => s.rt.target === s.B.r.sessionId)).toBeTruthy();
    for (let i = 0; i < 40; i++) s.step(25);
    expect(await until(() => s.A.hits.some((h) => h.kind === 'squad' && h.dino === RAPTOR && h.target === s.B.r.sessionId))).toBeTruthy();
    // Party members are never hit.
    const before = s.A.hits.filter((h) => h.kind === 'squad').length;
    s.sa.party = 'p1';
    s.sb.party = 'p1';
    s.rt.target = s.B.r.sessionId;
    for (let i = 0; i < 80; i++) s.step(25);
    await wait(100);
    expect(s.A.hits.filter((h) => h.kind === 'squad').length).toBe(before);
    s.room.timeSource = Date.now;
    await s.A.r.leave();
    await s.B.r.leave();
  });
});
