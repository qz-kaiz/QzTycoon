/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import {
  C2S, ISLANDS, PORTAL_BY_ID, REGIONS, RESPAWN_MS, ROOM, S2C, WILD_SPAWNS, DINO_MAX_LEVEL, playerHitDamage, pickaxeDamage,
  type DinoGainedMessage, type HitMessage, type KnockoutMessage, type NoticeMessage, type TeleportMessage,
} from '@qztycoon/shared';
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

async function join(roomId: string, name: string) {
  const reg = await auth.register(name, 'correcthorse', `ip-${name}`);
  t.sdk.auth.token = reg.token;
  const r = await t.sdk.joinById(roomId);
  await r.waitForInitialState();
  return r;
}

interface Internals {
  placePlayer(id: string, region: string, x: number, z: number): void;
  mobs: Map<string, { x: number; z: number; hp: number; maxHp: number; alive: boolean; species: string; damageBy: Map<string, number> }>;
  timeSource: () => number;
  rand: () => number;
}
const inner = (room: IslandRoom) => room as unknown as Internals;

function spy(client: { onMessage: (...args: any[]) => unknown }) {
  const log = { notices: [] as NoticeMessage[], hits: [] as HitMessage[], kos: [] as KnockoutMessage[], tele: [] as TeleportMessage[], gained: [] as DinoGainedMessage[] };
  client.onMessage(S2C.NOTICE, (m: never) => log.notices.push(m));
  client.onMessage(S2C.HIT, (m: never) => log.hits.push(m));
  client.onMessage(S2C.KNOCKOUT, (m: never) => log.kos.push(m));
  client.onMessage(S2C.TELEPORT, (m: never) => log.tele.push(m));
  client.onMessage(S2C.DINO_GAINED, (m: never) => log.gained.push(m));
  return log;
}

describe('boats and islands (room)', () => {
  it('sails to the Jungle (ticket once), uses the Amber Mine portals, and sails home for free', async () => {
    const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
    room.autoDispose = false;
    const A = await join(room.roomId, 'Sailor');
    const la = spy(A);
    const sa = room.state.players.get(A.sessionId)!;
    sa.power = ISLANDS.jungle.powerGate;
    sa.cash = ISLANDS.jungle.ticket + 1000;
    const dock = ISLANDS.volcano.dock;

    // Not at the dock: refused, nothing charged.
    A.send(C2S.TRAVEL, { island: 'jungle' });
    await wait(120);
    expect(la.notices.at(-1)?.code).toBe('travel_not_at_dock');
    expect(sa.cash).toBe(ISLANDS.jungle.ticket + 1000);

    inner(room).placePlayer(A.sessionId, 'volcano', dock.x, dock.z);
    await wait(100);
    A.send(C2S.TRAVEL, { island: 'jungle' });
    await wait(150);
    expect(sa.cash).toBe(1000);
    expect([...sa.islands]).toEqual(['jungle']);
    expect(sa.region).toBe('jungle');
    expect(la.tele.at(-1)).toMatchObject({ region: 'jungle', via: 'boat', x: ISLANDS.jungle.arrive.x, z: ISLANDS.jungle.arrive.z });
    expect(la.notices.some((n) => n.code === 'island_unlocked' && n.text === 'Welcome to Jungle Isle!')).toBe(true);

    // Amber Mine portal and back.
    const pin = PORTAL_BY_ID.get('jungle_mine_in')!;
    inner(room).placePlayer(A.sessionId, 'jungle', pin.x, pin.z + 1);
    await wait(100);
    A.send(C2S.ENTER_PORTAL, { id: 'jungle_mine_in' });
    await wait(150);
    expect(sa.region).toBe('jungle_mine');
    expect(la.tele.at(-1)).toMatchObject({ region: 'jungle_mine', via: 'portal' });
    const pout = PORTAL_BY_ID.get('jungle_mine_out')!;
    inner(room).placePlayer(A.sessionId, 'jungle_mine', pout.x, pout.z + 1);
    await wait(100);
    A.send(C2S.ENTER_PORTAL, { id: 'jungle_mine_out' });
    await wait(150);
    expect(sa.region).toBe('jungle');

    // Home again: free, with no power and no cash.
    sa.power = 0;
    sa.cash = 0;
    const jd = ISLANDS.jungle.dock;
    inner(room).placePlayer(A.sessionId, 'jungle', jd.x, jd.z);
    await wait(1100);
    A.send(C2S.TRAVEL, { island: 'volcano' });
    await wait(150);
    expect(sa.region).toBe('volcano');
    expect(la.tele.at(-1)).toMatchObject({ via: 'boat', x: ISLANDS.volcano.arrive.x });
    // Sailing back to the Jungle needs nothing now and charges nothing.
    inner(room).placePlayer(A.sessionId, 'volcano', dock.x, dock.z);
    await wait(100);
    A.send(C2S.TRAVEL, { island: 'jungle' });
    await wait(150);
    expect(sa.region).toBe('jungle');
    expect(sa.cash).toBe(0);
    await A.leave();
  });

  it('refuses a weak or poor sailor and garbage payloads', async () => {
    const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
    room.autoDispose = false;
    const A = await join(room.roomId, 'Landlubber');
    const la = spy(A);
    const sa = room.state.players.get(A.sessionId)!;
    const dock = ISLANDS.volcano.dock;
    inner(room).placePlayer(A.sessionId, 'volcano', dock.x, dock.z);
    sa.power = 1234;
    sa.cash = 9e9;
    await wait(100);
    A.send(C2S.TRAVEL, { island: 'jungle' });
    await wait(300);
    expect(la.notices.at(-1)).toMatchObject({ code: 'travel_need_power', text: 'Jungle Isle needs 1,500 power. You have 1,234.' });
    sa.power = 1500;
    sa.cash = 100;
    A.send(C2S.TRAVEL, { island: 'jungle' });
    await wait(300);
    expect(la.notices.at(-1)).toMatchObject({ code: 'travel_too_poor', text: 'A boat ticket to Jungle Isle costs $250K.' });
    for (const bad of [null, 5, {}, { island: 'moon' }, { island: 7 }]) A.send(C2S.TRAVEL, bad);
    await wait(300);
    expect(sa.region).toBe('volcano');
    expect(sa.islands.length).toBe(0);
    await A.leave();
  });
});

describe('wild dinos (room)', () => {
  it('there is one per spawn point, with the species mirrored into state', async () => {
    const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
    room.autoDispose = false;
    for (const s of WILD_SPAWNS) {
      const ms = room.state.mobs.get(s.id)!;
      expect(ms.kind).toBe('wild_dino');
      expect(ms.species).not.toBe('');
      expect(ms.hp).toBe(ms.maxHp);
      expect(ms.hp).toBeGreaterThan(0);
      expect(ms.region).toBe(s.region);
    }
  });

  it('tames a wild dino with pickaxe hits', async () => {
    const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
    room.autoDispose = false;
    const A = await join(room.roomId, 'Tamer');
    const la = spy(A);
    const sa = room.state.players.get(A.sessionId)!;
    const id = 'wv_1';
    const mob = inner(room).mobs.get(id)!;
    const species = mob.species;
    const dmg = playerHitDamage(pickaxeDamage([]), 0);
    inner(room).placePlayer(A.sessionId, 'volcano', mob.x + 1.5, mob.z);
    await wait(100);
    let clock = Date.now();
    inner(room).timeSource = () => clock;
    const power0 = sa.power;
    mob.hp = dmg * 2 - 1; // exactly two hits (set last: a hurt idle dino heads home to heal)
    for (let i = 0; i < 2; i++) {
      clock += 600;
      A.send(C2S.ATTACK, { target: id });
      await wait(120);
    }
    expect(la.hits.filter((h) => h.attacker === A.sessionId).at(-1)).toMatchObject({ target: id, killed: true });
    expect(sa.dinos.get(species)).toBe(1);
    expect(sa.power).toBeGreaterThan(power0);
    expect(la.gained.at(-1)).toMatchObject({ player: A.sessionId, id: species, level: 1, how: 'tamed', wild: id });
    expect(la.notices.some((n) => n.code === 'tamed')).toBe(true);
    expect(room.state.mobs.get(id)!.alive).toBe(false);
    expect(sa.cash).toBe(0);
    // A new species appears after the respawn time.
    clock += 10 * 60_000;
    await wait(150);
    const ms = room.state.mobs.get(id)!;
    expect(ms.alive).toBe(true);
    expect(ms.hp).toBe(ms.maxHp);
    expect(ms.species).not.toBe('');
    inner(room).timeSource = Date.now;
    await A.leave();
  });

  it('a maxed species gives bone dust instead', async () => {
    const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
    room.autoDispose = false;
    const A = await join(room.roomId, 'Dusty');
    const la = spy(A);
    const sa = room.state.players.get(A.sessionId)!;
    const id = 'wv_2';
    const mob = inner(room).mobs.get(id)!;
    sa.dinos.set(mob.species, DINO_MAX_LEVEL);
    inner(room).placePlayer(A.sessionId, 'volcano', mob.x + 1.5, mob.z);
    await wait(100);
    mob.hp = 1;
    A.send(C2S.ATTACK, { target: id });
    await wait(150);
    expect(sa.dinos.get(mob.species)).toBe(DINO_MAX_LEVEL);
    expect(sa.boneDust).toBeGreaterThan(0);
    const g = la.gained.at(-1)!;
    expect(g).toMatchObject({ how: 'tamed', level: DINO_MAX_LEVEL, wild: id });
    expect(g.dust).toBe(sa.boneDust);
    expect(la.notices.some((n) => n.code === 'tamed_maxed')).toBe(true);
    await A.leave();
  });

  it('a surface knockout by a wild dino keeps your ore and respawns you on that island', async () => {
    const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
    room.autoDispose = false;
    const A = await join(room.roomId, 'Unlucky');
    const la = spy(A);
    const sa = room.state.players.get(A.sessionId)!;
    const id = 'wj_1';
    const mob = inner(room).mobs.get(id)!;
    sa.carried.set('stone', 4);
    inner(room).placePlayer(A.sessionId, 'jungle', mob.x + 1.2, mob.z);
    await wait(100);
    A.send(C2S.ATTACK, { target: id });
    await wait(100);
    sa.hp = 1;
    await wait(2200); // it hits back
    expect(sa.ko).toBe(true);
    expect(la.kos.at(-1)).toMatchObject({ victim: A.sessionId, by: id, lostOre: 0 });
    expect(sa.carried.get('stone')).toBe(4);
    const base = Date.now();
    inner(room).timeSource = () => base + RESPAWN_MS + 500;
    await wait(200);
    expect(sa.ko).toBe(false);
    expect(sa.region).toBe('jungle');
    expect(la.tele.at(-1)).toMatchObject({ region: 'jungle', via: 'respawn', x: ISLANDS.jungle.arrive.x, z: ISLANDS.jungle.arrive.z });
    expect(REGIONS.jungle.kind).toBe('surface');
    inner(room).timeSource = Date.now;
    await A.leave();
  });

  it('in the Amber Mine a monster knockout still drops your ore and respawns at that mine', async () => {
    const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
    room.autoDispose = false;
    const A = await join(room.roomId, 'Miner');
    const la = spy(A);
    const sa = room.state.players.get(A.sessionId)!;
    const mob = inner(room).mobs.get('jm_beetle_1')!;
    sa.carried.set('stone', 3);
    inner(room).placePlayer(A.sessionId, 'jungle_mine', mob.x + 1, mob.z);
    sa.hp = 1;
    await wait(300);
    expect(sa.ko).toBe(true);
    expect(la.kos.at(-1)).toMatchObject({ victim: A.sessionId, by: 'jm_beetle_1', lostOre: 3 });
    expect(sa.carried.get('stone') ?? 0).toBe(0);
    const base = Date.now();
    inner(room).timeSource = () => base + RESPAWN_MS + 500;
    await wait(200);
    expect(sa.region).toBe('jungle_mine');
    expect(la.tele.at(-1)).toMatchObject({ region: 'jungle_mine', via: 'respawn' });
    inner(room).timeSource = Date.now;
    await A.leave();
  });
});
