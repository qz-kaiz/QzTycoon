/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import {
  C2S, MOBS, MOB_SPAWNS, PLOT_SLOTS, PORTALS, REGIONS, RESPAWN_MS, ROOM, S2C, VAULT_THEFT_SHARE, dinoPower, plotLayout, plotLocalToWorld,
  type HitMessage, type KnockoutMessage, type MobLootMessage, type NoticeMessage, type TeleportMessage,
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
  mobs: Map<string, { x: number; z: number; hp: number; alive: boolean; def: { cash: number } }>;
  vaultStolenAt: Map<number, number>;
  timeSource: () => number;
  rand: () => number;
}
const inner = (room: IslandRoom) => room as unknown as Internals;

function spy(client: { onMessage: (...args: any[]) => unknown }) {
  const log = { notices: [] as NoticeMessage[], hits: [] as HitMessage[], kos: [] as KnockoutMessage[], tele: [] as TeleportMessage[], loot: [] as MobLootMessage[], fossils: [] as { id: string }[] };
  client.onMessage(S2C.NOTICE, (m: never) => log.notices.push(m));
  client.onMessage(S2C.HIT, (m: never) => log.hits.push(m));
  client.onMessage(S2C.KNOCKOUT, (m: never) => log.kos.push(m));
  client.onMessage(S2C.TELEPORT, (m: never) => log.tele.push(m));
  client.onMessage(S2C.MOB_LOOT, (m: never) => log.loot.push(m));
  client.onMessage(S2C.FOSSIL_FOUND, (m: never) => log.fossils.push(m));
  return log;
}

describe('volcano mine (room)', () => {
  it('portals into the mine; a knockout moves a squad dino and ore; the loser respawns at the mine spawn', async () => {
    const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
    room.autoDispose = false;
    const A = await join(room.roomId, 'Loser_A');
    const B = await join(room.roomId, 'Winner_B');
    const la = spy(A);
    const lb = spy(B);
    const sa = room.state.players.get(A.sessionId)!;
    const sb = room.state.players.get(B.sessionId)!;
    // A: stegosaurus squad. B: an allosaurus squad of similar power (< 3x, so theft is allowed).
    sa.dinos.set('stegosaurus', 1);
    sb.dinos.set('allosaurus', 1);
    A.send(C2S.SET_SQUAD, { ids: ['stegosaurus', 'not_owned', 'stegosaurus'] });
    B.send(C2S.SET_SQUAD, { ids: ['allosaurus'] });
    await wait(150);
    expect([...sa.squad]).toEqual(['stegosaurus']);
    expect([...sb.squad]).toEqual(['allosaurus']);
    expect(sa.squadPower).toBe(dinoPower('stegosaurus', 1));
    expect(sa.maxHp).toBeGreaterThan(100);
    expect(la.notices.at(-1)?.code).toBe('squad_saved');

    const portal = PORTALS.find((p) => p.id === 'volcano_mine_in')!;
    // Too far from the cave first.
    B.send(C2S.ENTER_PORTAL, { id: portal.id });
    await wait(100);
    expect(lb.notices.at(-1)?.code).toBe('portal_too_far');
    expect(sb.region).toBe('volcano');
    for (const [c, s] of [[A, sa], [B, sb]] as const) {
      inner(room).placePlayer(c.sessionId, 'volcano', portal.x + 1, portal.z);
      s.rotY = 0;
    }
    A.send(C2S.ENTER_PORTAL, { id: portal.id });
    B.send(C2S.ENTER_PORTAL, { id: portal.id });
    await wait(150);
    const spawn = REGIONS.volcano_mine.spawn;
    expect(sa.region).toBe('volcano_mine');
    expect(sb.region).toBe('volcano_mine');
    expect(sa.x).toBeCloseTo(spawn.x, 1);
    expect(la.tele.at(-1)).toMatchObject({ region: 'volcano_mine', z: spawn.z });

    // No squad changes in the mine.
    A.send(C2S.SET_SQUAD, { ids: [] });
    await wait(100);
    expect(la.notices.at(-1)?.code).toBe('squad_in_mine');
    expect(sa.squad.length).toBe(1);

    // A carries ore and is nearly dead; B hits.
    sa.carried.set('stone', 4);
    sa.hp = 1;
    inner(room).placePlayer(A.sessionId, 'volcano_mine', spawn.x + 6, spawn.z);
    inner(room).placePlayer(B.sessionId, 'volcano_mine', spawn.x + 7, spawn.z);
    await wait(100);
    B.send(C2S.ATTACK, { target: A.sessionId });
    await wait(150);
    expect(sa.ko).toBe(true);
    expect(la.kos.at(-1)).toMatchObject({ victim: A.sessionId, by: B.sessionId, stolenDino: 'stegosaurus', lostOre: 4 });
    expect(sa.dinos.get('stegosaurus')).toBeUndefined();
    expect([...sa.squad]).toEqual([]);
    expect(sa.squadPower).toBe(0);
    expect(sb.dinos.get('stegosaurus')).toBe(1);
    expect(sb.carried.get('stone')).toBe(4);
    expect(sa.carried.size).toBe(0);
    expect(sb.squadPower).toBe(dinoPower('allosaurus', 1));
    expect(lb.notices.some((n) => n.code === 'dino_won')).toBe(true);
    expect(la.notices.some((n) => n.code === 'dino_stolen')).toBe(true);

    // A cannot move or be hit while down; after RESPAWN_MS it is back at the mine spawn.
    expect(la.hits.at(-1)).toMatchObject({ kind: 'player', killed: true });
    const base = Date.now();
    inner(room).timeSource = () => base + RESPAWN_MS + 500;
    await wait(150);
    expect(sa.ko).toBe(false);
    expect(sa.hp).toBe(sa.maxHp);
    expect(sa.region).toBe('volcano_mine');
    expect(sa.x).toBeCloseTo(spawn.x, 1);
    expect(sa.z).toBeCloseTo(spawn.z, 1);
    expect(la.notices.at(-1)?.code).toBe('knocked_out');
    inner(room).timeSource = Date.now;
    await A.leave();
    await B.leave();
  });

  it('refuses pvp on the surface and attacks that are too far', async () => {
    const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
    room.autoDispose = false;
    const A = await join(room.roomId, 'Peace_A');
    const B = await join(room.roomId, 'Peace_B');
    const la = spy(A);
    const lb = spy(B);
    inner(room).placePlayer(A.sessionId, 'volcano', 20, 0);
    inner(room).placePlayer(B.sessionId, 'volcano', 21, 0);
    await wait(100);
    A.send(C2S.ATTACK, { target: B.sessionId });
    await wait(100);
    expect(la.notices.at(-1)?.code).toBe('attack_no_pvp');
    expect(room.state.players.get(B.sessionId)!.hp).toBe(room.state.players.get(B.sessionId)!.maxHp);
    // In the mine but far apart.
    const spawn = REGIONS.volcano_mine.spawn;
    inner(room).placePlayer(A.sessionId, 'volcano_mine', spawn.x, spawn.z);
    inner(room).placePlayer(B.sessionId, 'volcano_mine', spawn.x + 15, spawn.z);
    await wait(100);
    B.send(C2S.ATTACK, { target: A.sessionId });
    await wait(100);
    expect(lb.notices.at(-1)?.code).toBe('attack_too_far');
    // Malformed targets are ignored without crashing.
    for (const target of [null, 5, {}, 'nobody']) A.send(C2S.ATTACK, { target });
    A.send(C2S.ATTACK, null);
    await wait(100);
    expect(lb.hits.length).toBe(0);
    await A.leave();
    await B.leave();
  });

  it('kills a slime for cash and a fossil piece', async () => {
    const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
    room.autoDispose = false;
    inner(room).rand = () => 0;
    const A = await join(room.roomId, 'Slayer');
    const la = spy(A);
    const sa = room.state.players.get(A.sessionId)!;
    const spawnDef = MOB_SPAWNS.find((m) => m.id === 'vm_slime_3')!;
    const mob = inner(room).mobs.get(spawnDef.id)!;
    inner(room).placePlayer(A.sessionId, 'volcano_mine', mob.x + 1.5, mob.z);
    await wait(100);
    mob.hp = 5;
    const cash0 = sa.cash;
    A.send(C2S.ATTACK, { target: spawnDef.id });
    await wait(200);
    expect(room.state.mobs.get(spawnDef.id)!.alive).toBe(false);
    expect(la.hits.at(-1)).toMatchObject({ attacker: A.sessionId, target: spawnDef.id, kind: 'player', killed: true });
    expect(la.loot.at(-1)).toEqual({ mob: spawnDef.id, cash: MOBS.magma_slime.cash });
    expect(sa.cash).toBe(cash0 + MOBS.magma_slime.cash);
    expect(la.fossils.length).toBe(1);
    // It comes back after respawnMs.
    const base = Date.now();
    inner(room).timeSource = () => base + MOBS.magma_slime.respawnMs + 100;
    await wait(150);
    expect(room.state.mobs.get(spawnDef.id)).toMatchObject({ alive: true, hp: MOBS.magma_slime.hp });
    inner(room).timeSource = Date.now;
    await A.leave();
  });

  it('a squad fights a chasing mob on its own', async () => {
    const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
    room.autoDispose = false;
    const A = await join(room.roomId, 'Squad_Fan');
    const la = spy(A);
    const sa = room.state.players.get(A.sessionId)!;
    sa.dinos.set('stegosaurus', 1);
    A.send(C2S.SET_SQUAD, { ids: ['stegosaurus'] });
    await wait(100);
    const spawnDef = MOB_SPAWNS.find((m) => m.id === 'vm_slime_3')!;
    const mob = inner(room).mobs.get(spawnDef.id)!;
    inner(room).placePlayer(A.sessionId, 'volcano', plotLayout(0).spawnX, plotLayout(0).spawnZ);
    // Region matters for the squad range check: enter the mine properly.
    inner(room).placePlayer(A.sessionId, 'volcano_mine', mob.x + 4, mob.z);
    await wait(1500);
    expect(la.hits.some((h) => h.kind === 'squad' && h.dino === 'stegosaurus' && h.target === spawnDef.id)).toBe(true);
    await A.leave();
  });
});

describe('vault theft and borders (room)', () => {
  it('steals a share once per cooldown, protects plots with borders and pushes intruders out', async () => {
    const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
    room.autoDispose = false;
    const owner = await join(room.roomId, 'Vault_Owner');
    const thief = await join(room.roomId, 'Vault_Thief');
    const lo = spy(owner);
    const lt = spy(thief);
    const so = room.state.players.get(owner.sessionId)!;
    const st = room.state.players.get(thief.sessionId)!;
    const l = plotLayout(3);
    inner(room).placePlayer(owner.sessionId, 'volcano', l.spawnX, l.spawnZ);
    await wait(100);
    owner.send(C2S.CLAIM_PLOT, { plot: 3 });
    await wait(100);
    expect(so.plot).toBe(3);
    const plot = room.state.plots[3]!;
    plot.vault = 1000;
    const v = plotLocalToWorld(3, PLOT_SLOTS.vault!.x, PLOT_SLOTS.vault!.z);

    // Too far, then in range.
    thief.send(C2S.STEAL_VAULT, { plot: 3 });
    await wait(100);
    expect(lt.notices.at(-1)?.code).toBe('vault_steal_too_far');
    inner(room).placePlayer(thief.sessionId, 'volcano', v.x, v.z);
    await wait(100);
    // The owner hears about the intruder once the thief walks onto the plot.
    const motion = { x: v.x + 0.1, y: 0, z: v.z, rotY: 0 };
    thief.send(C2S.MOVE, motion);
    await wait(100);
    expect(lo.notices.some((n) => n.code === 'intruder')).toBe(true);
    const cash0 = st.cash;
    thief.send(C2S.STEAL_VAULT, { plot: 3 });
    await wait(150);
    expect(st.cash).toBe(cash0 + Math.floor(1000 * VAULT_THEFT_SHARE));
    expect(plot.vault).toBe(1000 - Math.floor(1000 * VAULT_THEFT_SHARE));
    expect(lo.notices.some((n) => n.code === 'vault_stolen_from_you')).toBe(true);
    // Cooldown.
    thief.send(C2S.STEAL_VAULT, { plot: 3 });
    await wait(100);
    expect(lt.notices.at(-1)?.code).toBe('vault_steal_cooldown');
    // You cannot rob yourself.
    const before = so.cash;
    owner.send(C2S.STEAL_VAULT, { plot: 3 });
    await wait(100);
    expect(so.cash).toBe(before);

    // Owner buys borders: the thief standing on the plot is pushed to its spawn point.
    plot.owned.push('dropper_gold');
    so.cash = 50_000;
    so.islands.push('jungle'); // borders need the Jungle (island-gated)
    inner(room).placePlayer(owner.sessionId, 'volcano', l.spawnX, l.spawnZ);
    await wait(100);
    owner.send(C2S.BUY, { id: 'borders' });
    await wait(150);
    expect([...plot.owned]).toContain('borders');
    expect(st.x).toBeCloseTo(l.spawnX, 1);
    expect(st.z).toBeCloseTo(l.spawnZ, 1);
    expect(lt.tele.at(-1)).toMatchObject({ region: 'volcano', x: l.spawnX });
    // And the thief cannot walk back in, or steal.
    thief.send(C2S.MOVE, { x: l.x, y: 0, z: l.z, rotY: 0 });
    await wait(150);
    expect(st.x).toBeCloseTo(l.spawnX, 1);
    expect(lt.notices.some((n) => n.code === 'plot_has_borders')).toBe(true);
    inner(room).vaultStolenAt.clear();
    inner(room).placePlayer(thief.sessionId, 'volcano', v.x, v.z);
    await wait(100);
    thief.send(C2S.STEAL_VAULT, { plot: 3 });
    await wait(100);
    expect(lt.notices.at(-1)?.code).toBe('vault_steal_protected');
    await owner.leave();
    await thief.leave();
  });
});
