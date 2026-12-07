/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import { MOB_SPAWNS, REGIONS, ROCK_COUNT, ROOM, WILD_SPAWNS, rockLayout } from '@qztycoon/shared';
import { createGameServer } from '../app.js';
import { AuthService } from '../auth/service.js';
import { MemoryStore } from '../auth/store.js';
import type { IslandRoom } from './IslandRoom.js';

let t: ColyseusTestServer;
const auth = new AuthService(new MemoryStore());
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(get: () => T | undefined | false, timeoutMs = 4000): Promise<T | undefined> {
  const end = Date.now() + timeoutMs;
  let v = get();
  while (!v && Date.now() < end) {
    await wait(10);
    v = get();
  }
  return v || undefined;
}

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

interface MobInner {
  id: string; region: string; homeX: number; homeZ: number; x: number; z: number; hp: number; maxHp: number; alive: boolean;
  target: string; respawnAt: number; nextWanderAt: number; returning: boolean; damageBy: Map<string, number>;
}
interface Internals {
  placePlayer(id: string, region: string, x: number, z: number): void;
  mobs: Map<string, MobInner>;
  awakeRegions: Set<string>;
  forceEruption(phase: string): void;
}
const inner = (room: IslandRoom) => room as unknown as Internals;

async function newRoom() {
  const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
  room.autoDispose = false;
  return room;
}

describe('sleeping regions (room)', () => {
  it('mobs in a region with nobody in it do not wander, chase or attack; they work when a player arrives', async () => {
    const room = await newRoom();
    const A = await join(room.roomId, 'Sleep_A');
    await until(() => room.state.players.get(A.sessionId));
    const me = room.state.players.get(A.sessionId)!;
    const spawn = MOB_SPAWNS.find((s) => s.region === 'volcano_mine')!;
    const mob = inner(room).mobs.get(spawn.id)!;

    // Nobody in the mine: after several ticks the mob has never been looked at (no wander plan, same spot).
    await wait(300);
    expect(inner(room).awakeRegions.has('volcano_mine')).toBe(false);
    expect(mob.nextWanderAt).toBe(0);
    expect([mob.x, mob.z]).toEqual([spawn.x, spawn.z]);
    expect(me.hp).toBe(me.maxHp);

    // A player right next to it arrives: it wakes, aggroes and hurts them.
    inner(room).placePlayer(A.sessionId, 'volcano_mine', spawn.x + 1, spawn.z);
    expect(await until(() => me.hp < me.maxHp)).toBe(true);
    expect(inner(room).awakeRegions.has('volcano_mine')).toBe(true);
    expect(mob.target).toBe(A.sessionId);
  });

  it('when the last player leaves, live mobs go home at full health; dead ones stay dead until someone arrives, then respawn', async () => {
    const room = await newRoom();
    const A = await join(room.roomId, 'Sleep_B');
    await until(() => room.state.players.get(A.sessionId));
    const spawns = MOB_SPAWNS.filter((s) => s.region === 'volcano_mine');
    const live = inner(room).mobs.get(spawns[0]!.id)!;
    const dead = inner(room).mobs.get(spawns[1]!.id)!;
    inner(room).placePlayer(A.sessionId, 'volcano_mine', REGIONS.volcano_mine.spawn.x, REGIONS.volcano_mine.spawn.z);
    await until(() => inner(room).awakeRegions.has('volcano_mine'));

    // Hurt and displace one mob, kill another with a respawn time already past.
    live.x = live.homeX + 5;
    live.z = live.homeZ + 5;
    live.hp = 1;
    live.target = A.sessionId;
    live.damageBy.set(A.sessionId, 1);
    dead.alive = false;
    dead.hp = 0;
    dead.respawnAt = Date.now() - 1;

    // Leave through the cave: the region sleeps. (Place the player back on the surface.)
    inner(room).placePlayer(A.sessionId, 'volcano', 20, 0);
    expect(await until(() => live.hp === live.maxHp && live.x === live.homeX && live.z === live.homeZ && live.target === '')).toBe(true);
    expect(live.damageBy.size).toBe(0);
    expect(room.state.mobs.get(live.id)!.hp).toBe(live.maxHp);
    expect(room.state.mobs.get(live.id)!.x).toBe(live.homeX);
    expect(inner(room).awakeRegions.has('volcano_mine')).toBe(false);
    await wait(300);
    expect(dead.alive).toBe(false);

    // Someone arrives: the overdue respawn happens.
    inner(room).placePlayer(A.sessionId, 'volcano_mine', REGIONS.volcano_mine.spawn.x, REGIONS.volcano_mine.spawn.z);
    expect(await until(() => dead.alive && room.state.mobs.get(dead.id)!.alive)).toBe(true);
    expect(dead.hp).toBe(dead.maxHp);
  });

  it('wild dinos on an island nobody is on stay put and heal; a landing wakes them', async () => {
    const room = await newRoom();
    const A = await join(room.roomId, 'Sleep_C');
    await until(() => room.state.players.get(A.sessionId));
    const spawn = WILD_SPAWNS.find((s) => s.region === 'jungle')!;
    const wild = inner(room).mobs.get(spawn.id)!;
    await wait(200);
    expect(wild.nextWanderAt).toBe(0);
    inner(room).placePlayer(A.sessionId, spawn.region, spawn.x + 6, spawn.z);
    // Awake: it picks a wander target (nextWanderAt is set the first tick it runs).
    expect(await until(() => wild.nextWanderAt > 0)).toBe(true);
  });

  it('a forced eruption still opens and seals the crater with every mine asleep', async () => {
    const room = await newRoom();
    const A = await join(room.roomId, 'Sleep_D');
    await until(() => room.state.players.get(A.sessionId));
    const me = room.state.players.get(A.sessionId)!;
    const firstCrater = ROCK_COUNT - 10;
    room.state.rocks[firstCrater]!.alive = false;
    inner(room).forceEruption('warning');
    inner(room).forceEruption('open');
    expect(room.state.eruptionPhase).toBe('open');
    expect(room.state.rocks[firstCrater]!.alive).toBe(true);
    expect(rockLayout(firstCrater).region).toBe('crater');
    // Step into the crater (as the crack would): it is a region of its own with no mobs.
    inner(room).placePlayer(A.sessionId, 'crater', REGIONS.crater.spawn.x, REGIONS.crater.spawn.z);
    await wait(150);
    expect(me.region).toBe('crater');
    // Sealing moves the player to the Volcano Mine, which wakes up.
    inner(room).forceEruption('calm');
    expect(room.state.eruptionPhase).toBe('calm');
    expect(await until(() => me.region === 'volcano_mine')).toBe(true);
    expect(await until(() => inner(room).awakeRegions.has('volcano_mine'))).toBe(true);
    expect(inner(room).awakeRegions.has('crater')).toBe(false);
  });
});

describe('state churn (room)', () => {
  it('the clock field changes about 4 times a second, so a player standing still gets few patches', async () => {
    const room = await newRoom();
    const A = await join(room.roomId, 'Churn_A');
    await until(() => room.state.players.get(A.sessionId));
    expect(room.state.serverTime).toBeGreaterThan(0);
    const seen = new Set<number>();
    const end = Date.now() + 1000;
    while (Date.now() < end) {
      seen.add(room.state.serverTime);
      await wait(10);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
    expect(seen.size).toBeLessThanOrEqual(6);
  });
});
