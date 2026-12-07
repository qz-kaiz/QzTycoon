/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import {
  BOMB_COOLDOWN_MS, C2S, ISLANDS, MOB_SPAWNS, REGIONS, ROOM, S2C, WILD_SPAWNS, pickaxeDamage, playerHitDamage, splitCash, weekKey,
  PARTY_INVITE_MS,
  type DinoGainedMessage, type HitMessage, type LeaderboardMessage, type MobLootMessage, type NoticeMessage, type PartyInvitedMessage,
} from '@qztycoon/shared';
import { createGameServer } from '../app.js';
import { AuthService } from '../auth/service.js';
import { MemoryStore } from '../auth/store.js';
import { sanitizeSave } from '../saves/saveStore.js';
import type { IslandRoom } from './IslandRoom.js';

let t: ColyseusTestServer;
const store = new MemoryStore();
const auth = new AuthService(store);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until<T>(get: () => T | undefined | false, timeoutMs = 3000): Promise<T | undefined> {
  const end = Date.now() + timeoutMs;
  let v = get();
  while (!v && Date.now() < end) {
    await wait(10);
    v = get();
  }
  return v || undefined;
}
async function expectNotice(log: { notices: NoticeMessage[] }, code: string, from = 0, timeoutMs = 3000): Promise<NoticeMessage> {
  const m = await until(() => log.notices.slice(from).find((n) => n.code === code), timeoutMs);
  expect(m, `notice ${code}`).toBeDefined();
  return m!;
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

interface MobInner { x: number; z: number; hp: number; maxHp: number; alive: boolean; species: string; damageBy: Map<string, number>; region: string; def: { cash: number } }
interface Internals {
  placePlayer(id: string, region: string, x: number, z: number): void;
  mobs: Map<string, MobInner>;
  runtime: Map<string, { earned: number }>;
  timeSource: () => number;
  rand: () => number;
}
const inner = (room: IslandRoom) => room as unknown as Internals;

function spy(client: { onMessage: (...args: any[]) => unknown }) {
  const log = {
    notices: [] as NoticeMessage[], hits: [] as HitMessage[], invites: [] as PartyInvitedMessage[], loot: [] as MobLootMessage[],
    fossils: [] as { id: string }[], gained: [] as DinoGainedMessage[], boards: [] as LeaderboardMessage[], bombs: 0,
  };
  client.onMessage(S2C.NOTICE, (m: never) => log.notices.push(m));
  client.onMessage(S2C.HIT, (m: never) => log.hits.push(m));
  client.onMessage(S2C.PARTY_INVITE, (m: never) => log.invites.push(m));
  client.onMessage(S2C.MOB_LOOT, (m: never) => log.loot.push(m));
  client.onMessage(S2C.FOSSIL_FOUND, (m: never) => log.fossils.push(m));
  client.onMessage(S2C.DINO_GAINED, (m: never) => log.gained.push(m));
  client.onMessage(S2C.LEADERBOARD, (m: never) => log.boards.push(m));
  client.onMessage(S2C.BOMB, () => log.bombs++);
  return log;
}

async function newRoom() {
  const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
  room.autoDispose = false;
  const clock = { now: Date.now() };
  inner(room).timeSource = () => clock.now;
  return { room, clock };
}

async function member(room: IslandRoom, name: string) {
  const c = await join(room.roomId, name);
  const log = spy(c);
  const st = await until(() => room.state.players.get(c.sessionId));
  return { c, log, st: st! };
}
type M = Awaited<ReturnType<typeof member>>;

/** `a` invites `b` and `b` accepts. */
async function form(clock: { now: number }, a: M, b: M) {
  clock.now += 2000;
  const seen = b.log.invites.length;
  a.c.send(C2S.PARTY_INVITE, { target: b.c.sessionId });
  await until(() => b.log.invites.length > seen);
  b.c.send(C2S.PARTY_RESPOND, { from: a.c.sessionId, accept: true });
  await until(() => b.st.party !== '' && a.st.party === b.st.party);
  expect(a.st.party).not.toBe('');
  expect(b.st.party).toBe(a.st.party);
}

const slimes = MOB_SPAWNS.filter((s) => s.region === 'volcano_mine' && s.kind === 'magma_slime');
const mineSpawn = REGIONS.volcano_mine.spawn;

describe('party invite lapse (room)', () => {
  it('tells the inviter once, within about a second, when an invite runs out unanswered', async () => {
    const { room, clock } = await newRoom();
    const A = await member(room, 'Lapse_A');
    const B = await member(room, 'Lapse_B');
    clock.now += 2000;
    A.c.send(C2S.PARTY_INVITE, { target: B.c.sessionId });
    await until(() => B.log.invites.length === 1);
    await expectNotice(A.log, 'party_invite_sent');
    // Not yet lapsed: no notice.
    clock.now += PARTY_INVITE_MS - 2000;
    await wait(150);
    expect(A.log.notices.some((n) => n.code === 'party_expired')).toBe(false);
    clock.now += 3000;
    const n = await expectNotice(A.log, 'party_expired');
    expect(n.text).toBe('Your invite to Lapse_B ran out.');
    await wait(200);
    expect(A.log.notices.filter((x) => x.code === 'party_expired')).toHaveLength(1);
    expect(B.log.notices.some((x) => x.code === 'party_expired')).toBe(false);
  });
});

describe('parties (room)', () => {
  it('invite, decline, expire, accept, full flow with notices and the party state', async () => {
    const { room, clock } = await newRoom();
    const A = await member(room, 'Pa_Alma');
    const B = await member(room, 'Pa_Brokk');
    const C = await member(room, 'Pa_Cinder');

    // Garbage and unknown targets do nothing.
    A.c.send(C2S.PARTY_INVITE, { target: 123 });
    A.c.send(C2S.PARTY_INVITE, { target: 'nobody' });
    A.c.send(C2S.PARTY_INVITE, { target: A.c.sessionId });
    A.c.send(C2S.PARTY_INVITE, null);
    A.c.send(C2S.PARTY_RESPOND, { from: 5, accept: 'yes' });
    await wait(150);
    expect(A.log.notices.filter((n) => n.code.startsWith('party'))).toEqual([]);
    expect(B.log.invites).toEqual([]);

    // No invite to answer.
    B.c.send(C2S.PARTY_RESPOND, { from: A.c.sessionId, accept: true });
    await expectNotice(B.log, 'party_expired');

    // Invite then decline.
    clock.now += 2000;
    A.c.send(C2S.PARTY_INVITE, { target: B.c.sessionId });
    const inv = await until(() => B.log.invites[0]);
    expect(inv).toEqual({ from: A.c.sessionId, name: 'Pa_Alma', expiresInMs: PARTY_INVITE_MS });
    expect((await expectNotice(A.log, 'party_invite_sent')).text).toBe('Invite sent to Pa_Brokk.');
    B.c.send(C2S.PARTY_RESPOND, { from: A.c.sessionId, accept: false });
    expect((await expectNotice(A.log, 'party_declined')).text).toBe('Pa_Brokk said no thanks.');
    expect(B.st.party).toBe('');

    // Invite then let it lapse.
    clock.now += 2000;
    A.c.send(C2S.PARTY_INVITE, { target: B.c.sessionId });
    await until(() => B.log.invites.length === 2);
    clock.now += PARTY_INVITE_MS + 1000;
    const before = B.log.notices.length;
    B.c.send(C2S.PARTY_RESPOND, { from: A.c.sessionId, accept: true });
    await expectNotice(B.log, 'party_expired', before);
    expect(B.st.party).toBe('');

    // Accept.
    await form(clock, A, B);
    expect((await expectNotice(A.log, 'party_joined')).text).toBe('Pa_Brokk joined the party.');
    expect((await expectNotice(B.log, 'party_joined')).text).toBe('You joined the party.');

    // C cannot invite someone who is in a party; C can be invited by a member.
    clock.now += 2000;
    C.c.send(C2S.PARTY_INVITE, { target: B.c.sessionId });
    expect((await expectNotice(C.log, 'party_invite_failed')).text).toBe('Pa_Brokk is already in a party.');
    await form(clock, B, C);
    expect(new Set([A.st.party, B.st.party, C.st.party]).size).toBe(1);

    // B leaves: the others hear it, the party survives.
    const bn = B.log.notices.length;
    B.c.send(C2S.PARTY_LEAVE);
    expect((await expectNotice(B.log, 'party_left', bn)).text).toBe('You left the party.');
    expect((await expectNotice(A.log, 'party_left')).text).toBe('Pa_Brokk left the party.');
    await until(() => B.st.party === '');
    expect(A.st.party).not.toBe('');
    expect(A.st.party).toBe(C.st.party);

    // C leaves: A is alone, so the party disbands.
    C.c.send(C2S.PARTY_LEAVE);
    await until(() => A.st.party === '' && C.st.party === '');
    expect(A.st.party).toBe('');
    expect(C.st.party).toBe('');
    for (const m of [A, B, C]) await m.c.leave();
  });

  it('a party holds four: the fifth is refused with party_full', async () => {
    const { room, clock } = await newRoom();
    const A = await member(room, 'Pf_Alma');
    const others = [await member(room, 'Pf_B'), await member(room, 'Pf_C'), await member(room, 'Pf_D')];
    const E = await member(room, 'Pf_E');
    for (const o of others) await form(clock, A, o);
    clock.now += 2000;
    A.c.send(C2S.PARTY_INVITE, { target: E.c.sessionId });
    await expectNotice(A.log, 'party_full');
    expect(E.log.invites).toEqual([]);
    for (const m of [A, ...others, E]) await m.c.leave();
  });

  it('a disconnect leaves the party and disbands a party of two', async () => {
    const { room, clock } = await newRoom();
    const A = await member(room, 'Pd_Alma');
    const B = await member(room, 'Pd_Brokk');
    await form(clock, A, B);
    await B.c.leave();
    expect((await expectNotice(A.log, 'party_left')).text).toBe('Pd_Brokk left the party.');
    await until(() => A.st.party === '');
    expect(A.st.party).toBe('');
    await A.c.leave();
  });
});

describe('party combat (room)', () => {
  it('members cannot attack or bomb each other in a mine, but others can be bombed', async () => {
    const { room, clock } = await newRoom();
    const A = await member(room, 'Pc_Alma');
    const B = await member(room, 'Pc_Brokk');
    const C = await member(room, 'Pc_Cinder');
    await form(clock, A, B);
    inner(room).placePlayer(A.c.sessionId, 'volcano_mine', mineSpawn.x, mineSpawn.z);
    inner(room).placePlayer(B.c.sessionId, 'volcano_mine', mineSpawn.x + 1, mineSpawn.z);
    inner(room).placePlayer(C.c.sessionId, 'volcano_mine', mineSpawn.x + 1.5, mineSpawn.z);
    await until(() => A.st.region === 'volcano_mine' && B.st.region === 'volcano_mine' && C.st.region === 'volcano_mine');
    A.st.bombs = 5;
    const hpB = B.st.hp;
    const hpC = C.st.hp;

    clock.now += 2000;
    A.c.send(C2S.ATTACK, { target: B.c.sessionId });
    expect((await expectNotice(A.log, 'attack_party')).text).toBe("You can't hurt your party.");
    expect(B.st.hp).toBe(hpB);
    expect(B.st.ko).toBe(false);

    // A bomb on B's spot also catches C (not in the party): C is hurt, B is not.
    clock.now += 2000;
    A.c.send(C2S.THROW_BOMB, { x: B.st.x, z: B.st.z });
    await until(() => C.st.hp < hpC);
    expect(C.st.hp).toBeLessThan(hpC);
    expect(B.st.hp).toBe(hpB);
    expect(A.log.hits.some((h) => h.target === B.c.sessionId)).toBe(false);
    expect(A.log.hits.some((h) => h.target === C.c.sessionId && h.kind === 'bomb')).toBe(true);

    // And C can still attack B (no party), proving only the party blocks it.
    clock.now += BOMB_COOLDOWN_MS + 2000;
    C.c.send(C2S.ATTACK, { target: B.c.sessionId });
    await until(() => B.st.hp < hpB);
    expect(B.st.hp).toBeLessThan(hpB);
    for (const m of [A, B, C]) await m.c.leave();
  });

  it('a slime kill splits its cash between party members nearby; a far member gets nothing', async () => {
    const { room, clock } = await newRoom();
    inner(room).rand = () => 0; // every fossil roll succeeds
    const A = await member(room, 'Ps_Alma');
    const B = await member(room, 'Ps_Brokk');
    const C = await member(room, 'Ps_Cinder');
    await form(clock, A, B);
    await form(clock, A, C);
    const slime = inner(room).mobs.get(slimes[0]!.id)!;
    slime.hp = slime.maxHp = 1;
    inner(room).placePlayer(A.c.sessionId, 'volcano_mine', slime.x - 1.5, slime.z);
    inner(room).placePlayer(B.c.sessionId, 'volcano_mine', slime.x - 3, slime.z);
    inner(room).placePlayer(C.c.sessionId, 'volcano_mine', slime.x + 60, slime.z);
    await until(() => A.st.region === 'volcano_mine' && B.st.region === 'volcano_mine' && C.st.region === 'volcano_mine');
    const cash = slime.def.cash;
    const share = splitCash(cash, 2);
    expect(share).toBeLessThan(cash / 2 + 1);
    clock.now += 2000;
    A.c.send(C2S.ATTACK, { target: slime.hp > 0 ? slimes[0]!.id : '' });
    await until(() => A.log.loot.length > 0 && B.log.loot.length > 0);
    expect(A.log.loot[0]).toEqual({ mob: slimes[0]!.id, cash: share });
    expect(B.log.loot[0]).toEqual({ mob: slimes[0]!.id, cash: share });
    expect(A.st.cash).toBe(share);
    expect(B.st.cash).toBe(share);
    expect(inner(room).runtime.get(B.c.sessionId)!.earned).toBe(share);
    await until(() => A.log.fossils.length > 0 && B.log.fossils.length > 0);
    expect(A.log.fossils).toHaveLength(1);
    expect(B.log.fossils).toHaveLength(1);
    await wait(200);
    expect(C.log.loot).toEqual([]);
    expect(C.log.fossils).toEqual([]);
    expect(C.st.cash).toBe(0);
    for (const m of [A, B, C]) await m.c.leave();
  });

  it('both party members tame a beaten wild dino; the top damager gets the wild model', async () => {
    const { room, clock } = await newRoom();
    const A = await member(room, 'Pw_Alma');
    const B = await member(room, 'Pw_Brokk');
    const C = await member(room, 'Pw_Cinder'); // far away, same party
    await form(clock, A, B);
    await form(clock, A, C);
    const spawn = WILD_SPAWNS.find((s) => s.region === 'volcano')!;
    const mob = inner(room).mobs.get(spawn.id)!;
    const dmg = playerHitDamage(pickaxeDamage([]), 0);
    inner(room).placePlayer(A.c.sessionId, 'volcano', mob.x + 1.5, mob.z);
    inner(room).placePlayer(B.c.sessionId, 'volcano', mob.x - 1.5, mob.z);
    inner(room).placePlayer(C.c.sessionId, 'volcano', mob.x + 100, mob.z);
    await until(() => A.st.x !== 0 && Math.abs(B.st.x - (mob.x - 1.5)) < 0.1 && Math.abs(C.st.x - (mob.x + 100)) < 0.1);
    const species = mob.species;
    mob.hp = dmg * 2 - 1;
    clock.now += 2000;
    B.c.send(C2S.ATTACK, { target: spawn.id }); // B deals a full hit first
    await until(() => B.log.hits.some((h) => h.attacker === B.c.sessionId && h.target === spawn.id));
    clock.now += 2000;
    A.c.send(C2S.ATTACK, { target: spawn.id }); // A finishes it (less damage dealt)
    await until(() => A.log.gained.length > 0 && B.log.gained.length > 0);
    expect(A.st.dinos.get(species)).toBe(1);
    expect(B.st.dinos.get(species)).toBe(1);
    expect(C.st.dinos.get(species) ?? 0).toBe(0);
    const gotA = A.log.gained.find((g) => g.player === A.c.sessionId)!;
    const gotB = A.log.gained.find((g) => g.player === B.c.sessionId)!;
    expect(gotB).toMatchObject({ id: species, how: 'tamed', wild: spawn.id });
    expect(gotA).toMatchObject({ id: species, how: 'tamed' });
    expect(gotA.wild).toBeUndefined();
    expect(A.st.found.length).toBe(1);
    expect(B.st.found.length).toBe(1);
    for (const m of [A, B, C]) await m.c.leave();
  });
});

describe('party boat trips (room)', () => {
  it('members at the dock who can sail free go along; a ticketless member and an outsider stay', async () => {
    const { room, clock } = await newRoom();
    const A = await member(room, 'Pb_Alma');
    const B = await member(room, 'Pb_Brokk');
    const C = await member(room, 'Pb_Cinder'); // no ticket yet
    const D = await member(room, 'Pb_Dolf'); // not in the party, has the ticket
    await form(clock, A, B);
    await form(clock, A, C);
    for (const m of [A, B, D]) m.st.islands.push('jungle');
    const dock = ISLANDS.volcano.dock;
    for (const m of [A, B, C, D]) inner(room).placePlayer(m.c.sessionId, 'volcano', dock.x, dock.z);
    await until(() => [A, B, C, D].every((m) => Math.hypot(m.st.x - dock.x, m.st.z - dock.z) < 0.5));
    clock.now += 2000;
    A.c.send(C2S.TRAVEL, { island: 'jungle' });
    await until(() => A.st.region === 'jungle' && B.st.region === 'jungle');
    expect(A.st.region).toBe('jungle');
    expect(B.st.region).toBe('jungle');
    expect((await expectNotice(B.log, 'party_sailed')).text).toBe('You sailed with Pb_Alma.');
    await wait(150);
    expect(C.st.region).toBe('volcano');
    expect(D.st.region).toBe('volcano');
    expect(C.log.notices.some((n) => n.code === 'party_sailed')).toBe(false);
    for (const m of [A, B, C, D]) await m.c.leave();
  });
});

describe('leaderboards (room)', () => {
  async function seed(name: string, stats: { power: number; bestNetWorth: number; earned: number; species: number; week?: { power: number; species: number; earned: number } }) {
    const reg = await auth.register(name, 'correcthorse', `ip-${name}`);
    const found = Array.from({ length: stats.species }, (_, i) => ['triceratops', 'stegosaurus', 'allosaurus', 'raptor', 'ankylosaurus'][i % 5]!);
    const data = sanitizeSave({
      power: stats.power, bestNetWorth: stats.bestNetWorth, earned: stats.earned, found: [...new Set(found)],
      week: { id: weekKey(Date.now()), power: stats.week?.power ?? 0, species: stats.week?.species ?? 0, earned: stats.week?.earned ?? 0 },
    })!;
    // sanitizeSave recomputes power from dinos, so write the stats on after it.
    data.power = stats.power;
    data.bestNetWorth = stats.bestNetWorth;
    data.earned = stats.earned;
    data.week = { id: weekKey(Date.now()), power: stats.week?.power ?? 0, species: stats.week?.species ?? 0, earned: stats.week?.earned ?? 0 };
    await store.save(reg.account.id, data);
    return reg;
  }

  it('answers each board with ranks and the requester\'s own row; ignores bad requests', async () => {
    await seed('Lb_Rich', { power: 100, bestNetWorth: 9000, earned: 5000, species: 1, week: { power: 0, species: 0, earned: 1000 } });
    await seed('Lb_Mighty', { power: 900, bestNetWorth: 500, earned: 100, species: 3, week: { power: 0, species: 2, earned: 100 } });
    await seed('Lb_Nobody', { power: 0, bestNetWorth: 0, earned: 0, species: 0 });
    const { room } = await newRoom();
    inner(room).timeSource = Date.now; // real time: the 1/s limit needs it
    const Me = await member(room, 'Lb_Rich2');
    // The requester has a save too (she is the Richest-board runner-up).
    const reg = await auth.login('Lb_Rich2', 'correcthorse', 'ip-lb');
    const d = sanitizeSave({})!;
    d.bestNetWorth = 7000;
    d.power = 50;
    d.week = { id: weekKey(Date.now()), power: 0, species: 0, earned: 0 };
    await store.save(reg.account.id, d);

    Me.c.send(C2S.LEADERBOARD, { board: 'richest', period: 'all' });
    const richest = await until(() => Me.log.boards[0]);
    expect(richest).toBeDefined();
    expect(richest!.board).toBe('richest');
    expect(richest!.week).toBe(weekKey(Date.now()));
    expect(richest!.entries.filter((e) => e.name.startsWith('Lb_')).map((e) => [e.rank, e.name, e.value])).toEqual([
      [1, 'Lb_Rich', 9000], [2, 'Lb_Rich2', 7000], [3, 'Lb_Mighty', 500],
    ]);
    expect(richest!.me).toEqual({ rank: 2, name: 'Lb_Rich2', value: 7000 });

    await wait(1100); // one request per second
    Me.c.send(C2S.LEADERBOARD, { board: 'power', period: 'week' });
    const week = await until(() => Me.log.boards[1]);
    expect(week!.entries.filter((e) => e.name.startsWith('Lb_')).map((e) => [e.name, e.value])).toEqual([['Lb_Mighty', 900], ['Lb_Rich', 100], ['Lb_Rich2', 50]]);
    expect(week!.me).toMatchObject({ name: 'Lb_Rich2', value: 50 });

    await wait(1100);
    Me.c.send(C2S.LEADERBOARD, { board: 'species', period: 'all' });
    const species = await until(() => Me.log.boards[2]);
    expect(species!.entries[0]).toMatchObject({ rank: 1, name: 'Lb_Mighty', value: 3 });
    expect(species!.me).toBeNull(); // no species yet: not listed, no own row

    // Bad payloads and a request inside the same second get no answer.
    Me.c.send(C2S.LEADERBOARD, { board: 'bogus', period: 'all' });
    Me.c.send(C2S.LEADERBOARD, { board: 'power', period: 'forever' });
    Me.c.send(C2S.LEADERBOARD, null);
    await wait(1100);
    Me.c.send(C2S.LEADERBOARD, { board: 'power', period: 'all' });
    Me.c.send(C2S.LEADERBOARD, { board: 'power', period: 'all' });
    await until(() => Me.log.boards.length >= 4);
    await wait(200);
    expect(Me.log.boards).toHaveLength(4);
    await Me.c.leave();
  });
});
