/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import {
  BOMB_COOLDOWN_MS, BOMB_MAX, BOMB_PRICE, BOMB_RANGE, C2S, DINOS, ISLANDS, MOBS, MOB_SPAWNS, MOUNT_SPEED_MULT, PLAYER_WALK_SPEED,
  PLOT_SLOTS, PORTAL_BY_ID, REGIONS, ROOM, S2C, WEAPONS, WILD_SPAWNS, bombDamage, canRide, isWalkable, pickaxeDamage, plotLayout,
  plotLocalToWorld, weaponHitDamage,
  type BombMessage, type HitMessage, type NoticeMessage, type TeleportMessage,
} from '@qztycoon/shared';
import { createGameServer } from '../app.js';
import { AuthService } from '../auth/service.js';
import { MemoryStore } from '../auth/store.js';
import { plotAt } from '../systems/combat.js';
import type { IslandRoom } from './IslandRoom.js';

let t: ColyseusTestServer;
const auth = new AuthService(new MemoryStore());
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Poll until `get` returns something (messages arrive over the socket after state changes). */
async function until<T>(get: () => T | undefined, timeoutMs = 2000): Promise<T | undefined> {
  const end = Date.now() + timeoutMs;
  let v = get();
  while (v === undefined && Date.now() < end) {
    await wait(10);
    v = get();
  }
  return v;
}
/** Notices travel over the socket after the state change: poll for the expected one (slow CI). */
async function expectNoticeCode(log: { notices: NoticeMessage[] }, code: string, timeoutMs = 2000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (log.notices.at(-1)?.code !== code && Date.now() < end) await wait(10);
  expect(log.notices.at(-1)?.code).toBe(code);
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

interface MobInner { x: number; z: number; hp: number; maxHp: number; alive: boolean; species: string; nextAttackAt: number; damageBy: Map<string, number>; region: string; target: string; returning: boolean }
interface Internals {
  placePlayer(id: string, region: string, x: number, z: number): void;
  mobs: Map<string, MobInner>;
  timeSource: () => number;
  rand: () => number;
}
const inner = (room: IslandRoom) => room as unknown as Internals;

function spy(client: { onMessage: (...args: any[]) => unknown }) {
  const log = { notices: [] as NoticeMessage[], hits: [] as HitMessage[], tele: [] as TeleportMessage[], bombs: [] as BombMessage[], corrections: 0, gained: [] as any[] };
  client.onMessage(S2C.NOTICE, (m: never) => log.notices.push(m));
  client.onMessage(S2C.HIT, (m: never) => log.hits.push(m));
  client.onMessage(S2C.TELEPORT, (m: never) => log.tele.push(m));
  client.onMessage(S2C.BOMB, (m: never) => log.bombs.push(m));
  client.onMessage(S2C.CORRECT_POSITION, () => log.corrections++);
  client.onMessage(S2C.DINO_GAINED, (m: never) => log.gained.push(m));
  return log;
}

/** A room with a controllable clock. */
async function newRoom() {
  const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
  room.autoDispose = false;
  const clock = { now: Date.now() };
  inner(room).timeSource = () => clock.now;
  return { room, clock };
}

/** Joins, claims `plot`, and gives it `owned`. */
async function player(room: IslandRoom, name: string, plot: number, owned: string[] = []) {
  const c = await join(room.roomId, name);
  const log = spy(c);
  const l = plotLayout(plot);
  inner(room).placePlayer(c.sessionId, 'volcano', l.spawnX, l.spawnZ);
  await wait(80);
  c.send(C2S.CLAIM_PLOT, { plot });
  await wait(80);
  const st = room.state.players.get(c.sessionId)!;
  expect(st.plot).toBe(plot);
  room.state.plots[plot]!.owned.push(...owned);
  return { c, log, st };
}

const slimes = MOB_SPAWNS.filter((s) => s.region === 'volcano_mine' && s.kind === 'magma_slime');
const bossSpawn = MOB_SPAWNS.find((s) => s.region === 'volcano_mine' && MOBS[s.kind].boss)!;
const pillar = REGIONS.volcano_mine.obstacles[REGIONS.volcano_mine.obstacles.length - 1]!;
const rideable = DINOS.find((d) => canRide(d.id))!.id;
const smallDino = DINOS.find((d) => !canRide(d.id))!.id;

function toMine(room: IslandRoom, id: string, x: number, z: number) {
  inner(room).placePlayer(id, 'volcano_mine', x, z);
}
/** Parks a mob (and keeps it from wandering off during the test). */
function park(room: IslandRoom, id: string, x: number, z: number, hp?: number) {
  const m = inner(room).mobs.get(id)!;
  m.x = x;
  m.z = z;
  if (hp !== undefined) m.hp = m.maxHp = hp;
  return m;
}

describe('equip and weapon attacks (room)', () => {
  it('equips owned weapons only, falls back to the pickaxe on rejoin without the upgrade', async () => {
    const { room, clock } = await newRoom();
    const { c, log, st } = await player(room, 'Equipper', 0, ['war_hammer']);
    c.send(C2S.EQUIP, { weapon: 'crossbow' });
    await wait(80);
    await expectNoticeCode(log, 'weapon_not_owned');
    expect(st.weapon).toBe('pickaxe');
    clock.now += 500;
    c.send(C2S.EQUIP, { weapon: 'hammer' });
    await wait(80);
    expect(st.weapon).toBe('hammer');
    await expectNoticeCode(log, 'weapon_equipped');
    expect(log.notices.at(-1)).toMatchObject({ code: 'weapon_equipped', text: 'War Hammer ready.' });
    clock.now += 500;
    c.send(C2S.EQUIP, { weapon: 'spoon' });
    c.send(C2S.EQUIP, {});
    c.send(C2S.EQUIP, null);
    await wait(80);
    expect(st.weapon).toBe('hammer');

    // The upgrade disappears while the plot is held; coming back falls back to the pickaxe.
    room.state.plots[0]!.owned.splice(room.state.plots[0]!.owned.indexOf('war_hammer'), 1);
    await c.leave();
    await wait(150);
    const reg = await auth.login('Equipper', 'correcthorse', 'ip-Equipper');
    t.sdk.auth.token = reg.token;
    const c2 = await t.sdk.joinById(room.roomId);
    await c2.waitForInitialState();
    await wait(80);
    expect(room.state.players.get(c2.sessionId)!.weapon).toBe('pickaxe');
    await c2.leave();
  });

  it('uses the weapon cooldown, range and damage; the pickaxe stays default', async () => {
    const { room, clock } = await newRoom();
    const { c, log, st } = await player(room, 'Smasher', 0, ['war_hammer']);
    const sp = slimes[0]!;
    toMine(room, c.sessionId, sp.x - 2.5, sp.z);
    await wait(80);
    const mob = park(room, sp.id, sp.x, sp.z, 1_000_000);
    const pick = pickaxeDamage(['war_hammer']);
    const playerHits = () => log.hits.filter((h) => h.kind === 'player');
    // Hits arrive over the socket: wait for the ones we expect; short sleeps only prove an absence.
    const hitCount = (n: number) => until(() => (playerHits().length >= n ? true : undefined));
    // Pickaxe: 500 ms cooldown.
    c.send(C2S.ATTACK, { target: sp.id });
    await hitCount(1);
    expect(playerHits().at(-1)).toMatchObject({ kind: 'player', weapon: 'pickaxe', damage: weaponHitDamage('pickaxe', pick, 0) });
    const n0 = playerHits().length;
    c.send(C2S.ATTACK, { target: sp.id });
    await wait(60);
    expect(playerHits().length).toBe(n0);
    clock.now += 500;
    st.weapon = 'hammer';
    // Swapping weapons does not dodge the cooldown of the last swing...
    c.send(C2S.ATTACK, { target: sp.id });
    await hitCount(n0 + 1);
    expect(playerHits().length).toBe(n0 + 1);
    expect(playerHits().at(-1)).toMatchObject({ weapon: 'hammer', damage: weaponHitDamage('hammer', pick, 0) });
    // ...and the hammer then needs 1200 ms.
    clock.now += 1000;
    park(room, sp.id, mob.x, mob.z);
    c.send(C2S.ATTACK, { target: sp.id });
    await wait(60);
    expect(playerHits().length).toBe(n0 + 1);
    clock.now += 250;
    c.send(C2S.ATTACK, { target: sp.id });
    await hitCount(n0 + 2);
    expect(playerHits().length).toBe(n0 + 2);
    // Beyond hammer reach: too far.
    clock.now += 1300;
    park(room, sp.id, st.x + WEAPONS.hammer.range + 0.8 + 0.5 + 1.2, st.z);
    c.send(C2S.ATTACK, { target: sp.id });
    await wait(60);
    await expectNoticeCode(log, 'attack_too_far');
    await c.leave();
  });

  it('crossbow: shoots far, but not through a mine pillar', async () => {
    const { room, clock } = await newRoom();
    const { c, log, st } = await player(room, 'Archer', 1, ['war_hammer', 'crossbow']);
    st.weapon = 'crossbow';
    const sp = slimes[0]!;
    const px = pillar.x - pillar.r - 4;
    toMine(room, c.sessionId, px, pillar.z);
    await wait(80);
    park(room, sp.id, pillar.x + pillar.r + 4, pillar.z, 1_000_000);
    c.send(C2S.ATTACK, { target: sp.id });
    await wait(80);
    expect(log.hits.filter((h) => h.kind === 'player').length).toBe(0);
    await expectNoticeCode(log, 'target_blocked');
    // Clear line (target off to the side of the pillar), same distance band.
    clock.now += 1000;
    park(room, sp.id, pillar.x + pillar.r + 4, pillar.z + 2 * pillar.r + 3);
    c.send(C2S.ATTACK, { target: sp.id });
    // The hit arrives over the socket after the server handles the attack: wait for it, don't sleep.
    const shot = await until(() => log.hits.find((h) => h.kind === 'player'));
    expect(shot).toMatchObject({ kind: 'player', weapon: 'crossbow', damage: weaponHitDamage('crossbow', pickaxeDamage(['war_hammer', 'crossbow']), 0) });
    await c.leave();
  });

  it('hammer knocks a slime back and stuns it, but never a boss', async () => {
    const { room, clock } = await newRoom();
    const { c, st } = await player(room, 'Basher', 2, ['war_hammer']);
    st.weapon = 'hammer';
    const sp = slimes[0]!;
    toMine(room, c.sessionId, sp.x - 2, sp.z);
    await wait(80);
    const slime = park(room, sp.id, sp.x, sp.z, 1_000_000);
    const before = Math.hypot(slime.x - st.x, slime.z - st.z);
    c.send(C2S.ATTACK, { target: sp.id });
    await wait(60);
    const after = Math.hypot(slime.x - st.x, slime.z - st.z);
    expect(after).toBeGreaterThan(before + 1);
    expect(slime.nextAttackAt).toBeGreaterThanOrEqual(clock.now + WEAPONS.hammer.stunMs);

    clock.now += 1300;
    toMine(room, c.sessionId, bossSpawn.x - 2, bossSpawn.z);
    await wait(80);
    const boss = park(room, bossSpawn.id, bossSpawn.x, bossSpawn.z, 1_000_000);
    boss.nextAttackAt = 0;
    const bx = boss.x;
    c.send(C2S.ATTACK, { target: bossSpawn.id });
    await wait(60);
    expect(boss.x).toBe(bx);
    expect(boss.hp).toBeLessThan(1_000_000);
    await c.leave();
  });
});

describe('lava bombs (room)', () => {
  it('buying: locked, too far, partial, full, too poor', async () => {
    const { room, clock } = await newRoom();
    const { c, log, st } = await player(room, 'Forger', 3);
    const rack = plotLocalToWorld(3, PLOT_SLOTS.weapon_rack!.x, PLOT_SLOTS.weapon_rack!.z);
    inner(room).placePlayer(c.sessionId, 'volcano', rack.x, rack.z);
    await wait(80);
    st.cash = BOMB_PRICE * 20;
    c.send(C2S.BUY_BOMBS, { count: 2 });
    await wait(80);
    await expectNoticeCode(log, 'bombs_locked');
    room.state.plots[3]!.owned.push('war_hammer');
    clock.now += 1000;
    const l = plotLayout(3);
    inner(room).placePlayer(c.sessionId, 'volcano', l.spawnX * 1.0, l.spawnZ * 1.0 + 0);
    // Far from the rack (centre of the island side): use a spot well away.
    inner(room).placePlayer(c.sessionId, 'volcano', -rack.x, -rack.z);
    await wait(80);
    c.send(C2S.BUY_BOMBS, { count: 2 });
    await wait(80);
    await expectNoticeCode(log, 'station_too_far');
    expect(st.bombs).toBe(0);

    inner(room).placePlayer(c.sessionId, 'volcano', rack.x, rack.z);
    await wait(80);
    clock.now += 1000;
    c.send(C2S.BUY_BOMBS, { count: 3 });
    await wait(80);
    expect(st.bombs).toBe(3);
    expect(st.cash).toBe(BOMB_PRICE * 17);
    await expectNoticeCode(log, 'bombs_bought');
    expect(log.notices.at(-1)).toMatchObject({ code: 'bombs_bought', text: expect.stringContaining('Forged 3 lava bombs') });
    clock.now += 1000;
    c.send(C2S.BUY_BOMBS, { count: 99 });
    await wait(80);
    expect(st.bombs).toBe(BOMB_MAX);
    expect(st.cash).toBe(BOMB_PRICE * (17 - (BOMB_MAX - 3)));
    clock.now += 1000;
    c.send(C2S.BUY_BOMBS, { count: 1 });
    await wait(80);
    await expectNoticeCode(log, 'bombs_full');
    st.bombs = 0;
    st.cash = BOMB_PRICE - 1;
    clock.now += 1000;
    c.send(C2S.BUY_BOMBS, { count: 1 });
    await wait(80);
    await expectNoticeCode(log, 'bombs_too_poor');
    st.cash = BOMB_PRICE * 2 + 5;
    clock.now += 1000;
    c.send(C2S.BUY_BOMBS, { count: 5 });
    await wait(80);
    expect(st.bombs).toBe(2);
    expect(st.cash).toBe(5);
    clock.now += 1000;
    c.send(C2S.BUY_BOMBS, { count: -3 });
    c.send(C2S.BUY_BOMBS, { count: 'many' });
    c.send(C2S.BUY_BOMBS, null);
    await wait(80);
    expect(st.bombs).toBe(2);
    await c.leave();
  });

  it('throwing: none, too far, cooldown, splash on two mobs, thrower spared', async () => {
    const { room, clock } = await newRoom();
    const { c, log, st } = await player(room, 'Bomber', 4, ['war_hammer']);
    const a = slimes[0]!;
    const b = slimes[1]!;
    toMine(room, c.sessionId, a.x - 6, a.z);
    await wait(80);
    c.send(C2S.THROW_BOMB, { x: a.x, z: a.z });
    await wait(80);
    await expectNoticeCode(log, 'bomb_none');
    st.bombs = 3;
    const hp0 = st.hp;
    c.send(C2S.THROW_BOMB, { x: st.x + BOMB_RANGE + 5, z: st.z });
    c.send(C2S.THROW_BOMB, { x: NaN, z: 1 });
    c.send(C2S.THROW_BOMB, { x: 'a' });
    await wait(80);
    await expectNoticeCode(log, 'bomb_too_far');
    expect(st.bombs).toBe(3);

    const ma = park(room, a.id, a.x, a.z, 1_000_000);
    const mb = park(room, b.id, a.x + 1, a.z + 1, 1_000_000);
    const far = park(room, slimes[2]!.id, a.x + 9, a.z, 1_000_000);
    c.send(C2S.THROW_BOMB, { x: a.x, z: a.z });
    await wait(80);
    const dmg = bombDamage(pickaxeDamage(['war_hammer']), 0);
    expect(st.bombs).toBe(2);
    expect(log.bombs.at(-1)).toMatchObject({ thrower: c.sessionId, region: 'volcano_mine' });
    const bombHits = log.hits.filter((h) => h.kind === 'bomb');
    expect(bombHits.map((h) => h.target).sort()).toEqual([a.id, b.id].sort());
    expect(bombHits.every((h) => h.damage === dmg)).toBe(true);
    expect(ma.hp).toBe(1_000_000 - dmg);
    expect(mb.hp).toBe(1_000_000 - dmg);
    expect(far.hp).toBe(1_000_000);
    expect(st.hp).toBe(hp0);

    // Cooldown.
    c.send(C2S.THROW_BOMB, { x: a.x, z: a.z });
    await wait(80);
    expect(st.bombs).toBe(2);
    clock.now += BOMB_COOLDOWN_MS;
    c.send(C2S.THROW_BOMB, { x: a.x, z: a.z });
    await wait(80);
    expect(st.bombs).toBe(1);
    await c.leave();
  });

  it('PvP: a bomb spares players on the plain surface but hits them in a mine', async () => {
    const { room, clock } = await newRoom();
    const A = await player(room, 'Bomber_A', 5, ['war_hammer']);
    const B = await player(room, 'Target_B', 6);
    A.st.bombs = 5;
    const spot = ISLANDS.volcano.arrive;
    expect(plotAt(spot.x, spot.z)).toBe(-1);
    inner(room).placePlayer(A.c.sessionId, 'volcano', spot.x - 2, spot.z);
    inner(room).placePlayer(B.c.sessionId, 'volcano', spot.x, spot.z);
    await wait(80);
    const hpB = B.st.hp;
    A.c.send(C2S.THROW_BOMB, { x: spot.x, z: spot.z });
    await wait(80);
    expect(A.st.bombs).toBe(4);
    expect(B.st.hp).toBe(hpB);
    expect(A.log.hits.filter((h) => h.kind === 'bomb').length).toBe(0);

    const sp = slimes[0]!;
    clock.now += 2000;
    toMine(room, A.c.sessionId, sp.x - 4, sp.z);
    toMine(room, B.c.sessionId, sp.x, sp.z);
    await wait(80);
    park(room, sp.id, sp.x + 40, sp.z); // out of the way
    const hpA = A.st.hp;
    A.c.send(C2S.THROW_BOMB, { x: sp.x, z: sp.z });
    await wait(80);
    const hit = A.log.hits.find((h) => h.kind === 'bomb' && h.target === B.c.sessionId);
    expect(hit).toBeDefined();
    expect(B.st.hp).toBeLessThan(hpB);
    expect(A.st.hp).toBe(hpA);
    await A.c.leave();
    await B.c.leave();
  });
});

describe('riding (room)', () => {
  it('mount matrix, dismount, and auto-dismount on portal and knockout', async () => {
    const { room, clock } = await newRoom();
    const { c, log, st } = await player(room, 'Rider', 7);
    // Wait for the next notice (it arrives over the socket after the state change; CI can be slow).
    let seen = 0;
    const code = async () => {
      clock.now += 1100;
      const end = Date.now() + 2000;
      while (log.notices.length <= seen && Date.now() < end) await wait(10);
      seen = log.notices.length;
      return log.notices.at(-1)?.code;
    };
    clock.now += 1100;
    c.send(C2S.MOUNT, { id: 'not_a_dino' });
    await wait(70);
    expect(st.mount).toBe('');
    seen = log.notices.length;
    c.send(C2S.MOUNT, { id: rideable });
    expect(await code()).toBe('mount_not_owned');
    st.dinos.set(smallDino, 1);
    c.send(C2S.MOUNT, { id: smallDino });
    expect(await code()).toBe('mount_too_small');
    st.dinos.set(rideable, 1);
    c.send(C2S.MOUNT, { id: rideable });
    expect(await code()).toBe('mount_no_saddles');
    room.state.plots[7]!.owned.push('saddle_workshop');
    c.send(C2S.MOUNT, { id: rideable });
    expect(await code()).toBe('mounted');
    expect(st.mount).toBe(rideable);
    c.send(C2S.MOUNT, { id: '' });
    expect(await code()).toBe('dismounted');
    expect(st.mount).toBe('');

    // Portal into the mine drops you off, and you can't ride in there.
    c.send(C2S.MOUNT, { id: rideable });
    await code();
    expect(st.mount).toBe(rideable);
    const pin = PORTAL_BY_ID.get('volcano_mine_in')!;
    inner(room).placePlayer(c.sessionId, 'volcano', pin.x, pin.z + 1);
    await wait(70);
    expect(st.mount).toBe(rideable); // placePlayer on the surface keeps it
    c.send(C2S.ENTER_PORTAL, { id: 'volcano_mine_in' });
    await code();
    expect(st.region).toBe('volcano_mine');
    expect(st.mount).toBe('');
    c.send(C2S.MOUNT, { id: rideable });
    expect(await code()).toBe('mount_not_here');

    // Knockout drops you off too.
    const out = PORTAL_BY_ID.get('volcano_mine_out')!;
    inner(room).placePlayer(c.sessionId, 'volcano', 0, 0);
    st.mount = rideable;
    (room as any).knockOut(st, null, 'wv_1', clock.now);
    expect(st.mount).toBe('');
    void out;
    await c.leave();
  });

  it('a stolen mount is dropped', async () => {
    const { room, clock } = await newRoom();
    const A = await player(room, 'Victim_R', 0, ['saddle_workshop']);
    const B = await player(room, 'Thief_R', 1);
    A.st.dinos.set(rideable, 1);
    A.st.squad.push(rideable);
    A.st.mount = rideable;
    (room as any).refreshSquad(A.st);
    (room as any).refreshSquad(B.st);
    toMine(room, A.c.sessionId, 50, 5);
    // In a mine the victim is dismounted at once; test the theft path directly on the surface.
    inner(room).placePlayer(A.c.sessionId, 'volcano', 0, 0);
    A.st.mount = rideable;
    (room as any).knockOut(A.st, B.st, B.c.sessionId, clock.now);
    expect(A.st.dinos.get(rideable) ?? 0).toBe(0);
    expect(A.st.mount).toBe('');
    await A.c.leave();
    await B.c.leave();
  });

  it('a mounted player can move faster than walking; an unmounted one is snapped back', async () => {
    const { room, clock } = await newRoom();
    const { c, log, st } = await player(room, 'Speedy', 2, ['saddle_workshop']);
    st.dinos.set(rideable, 1);
    const arrive = ISLANDS.volcano.arrive;
    // Walk straight along a clear line on the island ring.
    const dir = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4).find((a) => {
      for (let k = 0; k <= 16; k += 1) if (!isWalkable('jungle', ISLANDS.jungle.arrive.x + Math.cos(a) * k, ISLANDS.jungle.arrive.z + Math.sin(a) * k, 0.3)) return false;
      return true;
    })!;
    expect(dir).toBeDefined();
    void arrive;
    inner(room).placePlayer(c.sessionId, 'jungle', ISLANDS.jungle.arrive.x, ISLANDS.jungle.arrive.z);
    await wait(80);
    const run = async (speed: number) => {
      log.corrections = 0;
      const step = speed * 0.1;
      let d = 0;
      let sign = 1;
      for (let i = 0; i < 40; i++) {
        clock.now += 100;
        d += sign * step;
        if (d > 14 || d < 0) {
          sign = -sign;
          d += 2 * sign * step;
        }
        c.send(C2S.MOVE, { x: ISLANDS.jungle.arrive.x + Math.cos(dir) * d, y: 0, z: ISLANDS.jungle.arrive.z + Math.sin(dir) * d, rotY: 0 });
        await wait(12);
      }
      return log.corrections;
    };
    // Unmounted at 1.45x the walk speed: over the limit (1.5x is the tolerance incl. budget), at 1.9x certainly rejected.
    expect(await run(PLAYER_WALK_SPEED * 1.9)).toBeGreaterThan(0);
    clock.now += 2000;
    inner(room).placePlayer(c.sessionId, 'jungle', ISLANDS.jungle.arrive.x, ISLANDS.jungle.arrive.z);
    await wait(80);
    c.send(C2S.MOUNT, { id: rideable });
    await wait(80);
    expect(st.mount).toBe(rideable);
    expect(MOUNT_SPEED_MULT).toBeGreaterThan(1.3);
    expect(await run(PLAYER_WALK_SPEED * 1.9)).toBe(0);
    await c.leave();
  });
});

describe('weapons, bombs and taming, end to end (room)', () => {
  it('buys the hammer and a bomb, sails to the Jungle, bombs a wild dino and finishes it with the hammer', async () => {
    const { room, clock } = await newRoom();
    const { c, log, st } = await player(room, 'Hunter', 3);
    st.islands.push('jungle');
    st.cash = 150_000 + BOMB_PRICE + 100;
    const rack = plotLocalToWorld(3, PLOT_SLOTS.weapon_rack!.x, PLOT_SLOTS.weapon_rack!.z);
    inner(room).placePlayer(c.sessionId, 'volcano', rack.x, rack.z);
    await wait(80);
    c.send(C2S.BUY, { id: 'war_hammer' });
    await wait(80);
    expect(room.state.plots[3]!.owned).toContain('war_hammer');
    clock.now += 500;
    c.send(C2S.BUY_BOMBS, { count: 1 });
    await wait(80);
    expect(st.bombs).toBe(1);
    clock.now += 500;
    c.send(C2S.EQUIP, { weapon: 'hammer' });
    await wait(80);
    expect(st.weapon).toBe('hammer');

    const dock = ISLANDS.volcano.dock;
    inner(room).placePlayer(c.sessionId, 'volcano', dock.x, dock.z);
    await wait(80);
    c.send(C2S.TRAVEL, { island: 'jungle' });
    await wait(100);
    expect(st.region).toBe('jungle');

    const spawn = WILD_SPAWNS.find((s) => s.region === 'jungle')!;
    const wild = inner(room).mobs.get(spawn.id)!;
    const species = wild.species;
    const bomb = bombDamage(pickaxeDamage(['war_hammer']), 0);
    const hammer = weaponHitDamage('hammer', pickaxeDamage(['war_hammer']), 0);
    wild.hp = wild.maxHp = bomb + Math.floor(hammer / 2);
    inner(room).placePlayer(c.sessionId, 'jungle', wild.x - 5, wild.z);
    await wait(80);
    clock.now += 2000;
    c.send(C2S.THROW_BOMB, { x: wild.x, z: wild.z });
    await wait(80);
    expect(st.bombs).toBe(0);
    // The dino fights back right away, so look for the bomb hit rather than the last hit.
    const bombHit = await until(() => log.hits.find((h) => h.kind === 'bomb' && h.target === spawn.id));
    expect(bombHit).toMatchObject({ kind: 'bomb', target: spawn.id, killed: false });
    expect(wild.hp).toBe(Math.floor(hammer / 2));
    expect(wild.damageBy.get(c.sessionId)).toBe(bomb);

    // The dino charges back; stand next to it and finish it.
    inner(room).placePlayer(c.sessionId, 'jungle', wild.x - 2, wild.z);
    await wait(80);
    clock.now += 2000;
    c.send(C2S.ATTACK, { target: spawn.id });
    await wait(100);
    const finisher = await until(() => log.hits.find((h) => h.kind === 'player' && h.target === spawn.id && h.killed));
    expect(finisher).toMatchObject({ kind: 'player', weapon: 'hammer', killed: true });
    expect(st.dinos.get(species)).toBe(1);
    expect(await until(() => log.gained.find((g) => g.how === 'tamed'))).toMatchObject({ id: species, how: 'tamed' });
    await c.leave();
  });
});
