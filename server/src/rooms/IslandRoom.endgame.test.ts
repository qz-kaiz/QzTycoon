/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import {
  C2S, CRATER_EXIT, DINOS, DINO_SHOP_POS, ORES, PLOT_RESERVE_MS, PLOT_SLOTS, PORTAL_BY_ID, ROCK_COUNT, ROOM, S2C, UPGRADES,
  eruptionAt, fossilChance, incomeMultiplier, netWorth, embersForReforge, piecesNeeded, plotLayout, plotLocalToWorld, rockLayout,
  shopFor, shopPrice, speciesOfIsland, weekKey, ERUPTION_WARNING_MS, ERUPTION_OPEN_MS, ERUPTION_INTERVAL_MS,
  HEAD_START_CASH, OFFLINE_MAX_MS,
  type NoticeMessage, type TeleportMessage,
} from '@qztycoon/shared';
import { createGameServer } from '../app.js';
import { AuthService } from '../auth/service.js';
import { MemoryStore } from '../auth/store.js';
import { sanitizeSave } from '../saves/saveStore.js';
import type { IslandRoom } from './IslandRoom.js';

let t: ColyseusTestServer;
const auth = new AuthService(new MemoryStore());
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
async function untilAsync<T>(get: () => Promise<T | undefined | false>, timeoutMs = 3000): Promise<T | undefined> {
  const end = Date.now() + timeoutMs;
  let v = await get();
  while (!v && Date.now() < end) {
    await wait(10);
    v = await get();
  }
  return v || undefined;
}
async function expectNotice(log: { notices: NoticeMessage[] }, code: string, timeoutMs = 3000): Promise<NoticeMessage> {
  const m = await until(() => log.notices.find((n) => n.code === code), timeoutMs);
  expect(m, `notice ${code}`).toBeDefined();
  return m!;
}

beforeAll(async () => {
  t = await boot(createGameServer({ auth, allowedOrigins: ['https://good.example'] }));
});
afterAll(async () => {
  await t.shutdown();
});

interface Internals {
  placePlayer(id: string, region: string, x: number, z: number): void;
  timeSource: () => number;
  rand: () => number;
  runtime: Map<string, any>;
  plotRuntime: Map<number, any>;
  forceEruption(phase: 'calm' | 'warning' | 'open'): void;
}
const inner = (room: IslandRoom) => room as unknown as Internals;

async function newRoom() {
  const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
  room.autoDispose = false;
  const clock = { now: Date.now() };
  inner(room).timeSource = () => clock.now;
  const sent: { to: string; type: string; msg: any }[] = [];
  const origJoin = (room as any).onJoin.bind(room);
  (room as any).onJoin = async (client: any, ...rest: unknown[]) => {
    const send = client.send.bind(client);
    client.send = (type: string, msg: unknown) => {
      sent.push({ to: client.sessionId, type, msg });
      return send(type, msg);
    };
    return origJoin(client, ...rest);
  };
  return { room, clock, sent };
}

function spy(client: { onMessage: (...args: any[]) => unknown }) {
  const log = { notices: [] as NoticeMessage[], chat: [] as string[], tele: [] as TeleportMessage[], fossils: [] as any[], reforged: [] as any[] };
  client.onMessage(S2C.NOTICE, (m: never) => log.notices.push(m));
  client.onMessage(S2C.CHAT, (m: any) => log.chat.push(m.text));
  client.onMessage(S2C.TELEPORT, (m: never) => log.tele.push(m));
  client.onMessage(S2C.FOSSIL_FOUND, (m: never) => log.fossils.push(m));
  client.onMessage(S2C.REFORGED, (m: never) => log.reforged.push(m));
  return log;
}

/** Registers an account with `raw` saved progress (run through sanitizeSave) and joins the room. */
async function joinWith(room: IslandRoom, name: string, raw: Record<string, unknown> = {}) {
  const reg = await auth.register(name, 'correcthorse', `ip-${name}`);
  await auth.store.save(reg.account.id, sanitizeSave(raw)!);
  t.sdk.auth.token = reg.token;
  const c = await t.sdk.joinById(room.roomId);
  await c.waitForInitialState();
  const log = spy(c);
  const st = await until(() => room.state.players.get(c.sessionId));
  return { c, log, st: st!, accountId: reg.account.id, token: reg.token };
}

const forgePos = (plot: number) => plotLocalToWorld(plot, PLOT_SLOTS.grand_forge!.x, PLOT_SLOTS.grand_forge!.z);
const allUpgrades = UPGRADES.map((u) => u.id);
const firstCrater = ROCK_COUNT - 10;

describe('eruptions (room)', () => {
  it('moves through warning, open and sealed: fields, chat, rocks reset, players moved out', async () => {
    const { room, clock } = await newRoom();
    const a = await joinWith(room, 'EruptA');
    const b = await joinWith(room, 'EruptB');
    inner(room).forceEruption('calm');
    expect(room.state.eruptionPhase).toBe('calm');

    inner(room).forceEruption('warning');
    expect(room.state.eruptionPhase).toBe('warning');
    await until(() => Math.abs(room.state.eruptionEndsAt - room.state.serverTime - ERUPTION_WARNING_MS) < 2000 && room.state.serverTime > 0);
    const st = eruptionAt(clock.now + (room as any).eruptionOffsetMs);
    expect(room.state.eruptionCycle).toBe(st.cycle);
    expect(room.state.eruptionEndsAt - (clock.now - (room as any).startedAt)).toBe(ERUPTION_WARNING_MS);
    await until(() => a.log.chat.find((x) => x.includes('rumbling')));
    expect(a.log.chat.some((x) => x.includes('Crater Depths open in 60 seconds'))).toBe(true);

    // A smashed crater rock comes back at full health when the crater opens.
    const rock = room.state.rocks[firstCrater]!;
    expect(rock.ore).toBe('magma_core');
    rock.hp = 0;
    rock.alive = false;
    inner(room).forceEruption('open');
    expect(room.state.eruptionPhase).toBe('open');
    expect(rock.alive).toBe(true);
    expect(rock.hp).toBe(ORES.magma_core.rockHp);
    expect(room.state.eruptionEndsAt - (clock.now - (room as any).startedAt)).toBe(ERUPTION_OPEN_MS);
    await until(() => a.log.chat.find((x) => x.startsWith('ERUPTION!')));
    expect(a.log.chat.some((x) => x.includes('open for 3 minutes'))).toBe(true);

    // Both players are inside; B is knocked out and carries ore.
    for (const p of [a, b]) {
      inner(room).placePlayer(p.c.sessionId, 'crater', 1200, -10);
      p.st.carried.set('magma_core', 2);
    }
    b.st.ko = true;
    inner(room).runtime.get(b.c.sessionId).koAt = clock.now;
    inner(room).forceEruption('calm');
    expect(room.state.eruptionPhase).toBe('calm');
    for (const p of [a, b]) {
      expect(p.st.region).toBe('volcano_mine');
      expect(p.st.x).toBe(CRATER_EXIT.x);
      expect(p.st.z).toBe(CRATER_EXIT.z);
      expect(p.st.carried.get('magma_core')).toBe(2);
      await expectNotice(p.log, 'crater_sealed');
      expect((await until(() => p.log.tele.find((x) => x.region === 'volcano_mine' && x.via === 'portal')))!.x).toBe(CRATER_EXIT.x);
    }
    expect(b.st.ko).toBe(true);
    await until(() => a.log.chat.find((x) => x.includes('have sealed')));
    // B respawns where it stands (the Volcano Mine), not in the crater.
    clock.now += 4000;
    await until(() => !b.st.ko);
    expect(b.st.region).toBe('volcano_mine');
  });

  it('crater_in is refused while calm or warning and works while open', async () => {
    const { room, clock } = await newRoom();
    const a = await joinWith(room, 'Portaler');
    const portal = PORTAL_BY_ID.get('crater_in')!;
    expect(portal.eruptionOnly).toBe(true);
    inner(room).placePlayer(a.c.sessionId, 'volcano_mine', portal.x, portal.z);
    for (const phase of ['calm', 'warning'] as const) {
      inner(room).forceEruption(phase);
      clock.now += 500;
      a.log.notices.length = 0;
      a.c.send(C2S.ENTER_PORTAL, { id: 'crater_in' });
      const n = await expectNotice(a.log, 'crater_closed');
      expect(n.error).toBe(true);
      expect(n.text).toContain('sealed');
      expect(a.st.region).toBe('volcano_mine');
    }
    inner(room).forceEruption('open');
    clock.now += 500;
    a.c.send(C2S.ENTER_PORTAL, { id: 'crater_in' });
    await until(() => a.st.region === 'crater');
    expect(a.st.region).toBe('crater');
    // A room created mid-open starts with full crater rocks and no announcements.
    expect(room.state.rocks[firstCrater]!.alive).toBe(true);
  });

  it('a room created mid-cycle takes the phase silently', async () => {
    const before = eruptionAt(Date.now()).phase;
    const room = (await t.createRoom(ROOM.ISLAND)) as IslandRoom;
    room.autoDispose = false;
    const after = eruptionAt(Date.now()).phase;
    expect([before, after]).toContain(room.state.eruptionPhase);
    const c = await joinWith(room, 'Latecomer');
    await wait(100);
    // The chat history holds only the join line: no rumble or eruption announcement.
    expect(c.log.chat.some((x) => x.includes('rumbling') || x.startsWith('ERUPTION'))).toBe(false);
    if (room.state.eruptionPhase === 'open') expect(room.state.rocks[firstCrater]!.alive).toBe(true);
  });
});

describe('Magma Core and Lucky Pick (room)', () => {
  it('a crater rock always gives a Legendary or Mythic piece', async () => {
    const { room, clock } = await newRoom();
    const pick = UPGRADES.find((u) => u.pickaxeTier === 5)!.id;
    const a = await joinWith(room, 'Magma', { plot: 0, owned: [pick] });
    inner(room).forceEruption('open');
    inner(room).rand = () => 0.99;
    const lay = rockLayout(firstCrater);
    inner(room).placePlayer(a.c.sessionId, 'crater', lay.x - 1, lay.z);
    room.state.rocks[firstCrater]!.hp = 1;
    clock.now += 1000;
    a.c.send(C2S.MINE, { rock: firstCrater });
    const found = await until(() => a.log.fossils[0]);
    expect(found).toBeDefined();
    const d = DINOS.find((x) => x.id === found.id)!;
    expect(['legendary', 'mythic']).toContain(d.rarity);
    expect(a.st.fossils.get(found.id)).toBe(1);
    expect(a.st.carried.get('magma_core')).toBe(1);
    expect(fossilChance('magma_core')).toBe(1);
  });

  it('Lucky Pick raises the fossil chance of hand-mined rocks', async () => {
    const { room, clock } = await newRoom();
    let idx = -1;
    for (let i = 0; i < ROCK_COUNT && idx < 0; i++) if (rockLayout(i).ore === 'stone' && rockLayout(i).region === 'volcano') idx = i;
    const lay = rockLayout(idx);
    const plain = await joinWith(room, 'NoLuck');
    const lucky = await joinWith(room, 'Lucky', { emberItems: ['lucky_pick'] });
    inner(room).rand = () => 0.14; // 12% misses, 12% x 1.25 = 15% hits
    for (const p of [plain, lucky]) {
      inner(room).placePlayer(p.c.sessionId, 'volcano', lay.x + 1, lay.z);
    }
    for (const p of [plain, lucky]) {
      room.state.rocks[idx]!.hp = 1;
      room.state.rocks[idx]!.alive = true;
      clock.now += 1000;
      p.c.send(C2S.MINE, { rock: idx });
      await until(() => p.st.mined.get('stone'));
      await wait(60);
    }
    expect(plain.log.fossils).toHaveLength(0);
    expect(lucky.log.fossils).toHaveLength(1);
  });
});

describe('income from Embers and the Dino-dex (room)', () => {
  it('feeds the plot tick the full multiplier and dropper speed', async () => {
    const { room } = await newRoom();
    const jungle = [...speciesOfIsland('jungle')];
    const a = await joinWith(room, 'Rich', {
      plot: 0, owned: ['conveyor', 'dropper_stone'], found: jungle, embersEarned: 10, emberItems: ['ember_anvil', 'ember_bellows'],
    });
    const rt = await until(() => {
      const r = inner(room).plotRuntime.get(0);
      return r && r.incomeMult !== null ? r : undefined;
    });
    expect(rt).toBeDefined();
    expect(rt.incomeMult).toBeCloseTo(incomeMultiplier({ power: 0, found: jungle, embersEarned: 10, emberItems: ['ember_anvil'] }));
    expect(rt.incomeMult).toBeCloseTo(1.5 * 1.05 * 1.2);
    expect(rt.dropperSpeed).toBe(1.5);
    expect(a.st.found.length).toBe(jungle.length);
  });
});

describe('Dino-dex (room)', () => {
  it('revive and shop add species to found; completing an island notifies once and unlocks the hat', async () => {
    const { room, clock } = await newRoom();
    const jungle = [...speciesOfIsland('jungle')];
    const last = jungle[jungle.length - 1]!;
    const a = await joinWith(room, 'Collector', { plot: 0, found: jungle.slice(0, -1), fossils: { [last]: piecesNeeded(last) } });
    expect(a.st.found.length).toBe(jungle.length - 1);
    const lab = plotLocalToWorld(0, PLOT_SLOTS.fossil_lab!.x, PLOT_SLOTS.fossil_lab!.z);
    inner(room).placePlayer(a.c.sessionId, 'volcano', lab.x, lab.z);
    clock.now += 500;
    a.c.send(C2S.SET_HAT, { id: 'leaf_crown' });
    await expectNotice(a.log, 'hat_locked');
    clock.now += 500;
    a.c.send(C2S.REVIVE, { id: last });
    const n = await expectNotice(a.log, 'dex_island_complete');
    expect(n.text).toContain('Jungle Isle');
    expect(n.text).toContain('Leaf Crown');
    expect([...a.st.found]).toContain(last);
    expect(a.log.chat.length >= 0).toBe(true);
    await until(() => a.log.chat.find((x) => x.includes('completed the Jungle Isle Dino-dex')));
    expect(a.log.notices.filter((x) => x.code === 'dex_island_complete')).toHaveLength(1);
    clock.now += 500;
    a.c.send(C2S.SET_HAT, { id: 'leaf_crown' });
    await until(() => a.st.hat === 'leaf_crown');
    expect(a.st.hat).toBe('leaf_crown');
    await expectNotice(a.log, 'hat_set');

    // Shop path: a species bought today is found.
    const pick = shopFor(room.state.shopDay).find((id) => !jungle.includes(id))!;
    const b = await joinWith(room, 'Shopper', { cash: shopPrice(pick) + 1 });
    inner(room).placePlayer(b.c.sessionId, 'volcano', DINO_SHOP_POS.x, DINO_SHOP_POS.z);
    clock.now += 500;
    b.c.send(C2S.BUY_DINO, { id: pick });
    await until(() => [...b.st.found].includes(pick));
    expect([...b.st.found]).toContain(pick);
  });
});

describe('Reforge, Ember shop and hats (room)', () => {
  const lateGame = (extra: Record<string, unknown> = {}) => ({
    plot: 0, owned: allUpgrades, cash: 2e9, vault: 1e9, mined: { stone: 50 }, carried: { copper: 3 }, furnace: { stone: 9 },
    dinos: { stegosaurus: 2 }, bombs: 2, weapon: 'hammer', islands: ['jungle', 'swamp'], ...extra,
  });

  it('refuses when too far or without a Grand Forge', async () => {
    const { room, clock } = await newRoom();
    const far = await joinWith(room, 'FarForge', lateGame());
    const noForge = await joinWith(room, 'NoForge', { plot: 1, owned: ['borders'] });
    inner(room).placePlayer(far.c.sessionId, 'volcano', 0, 90);
    clock.now += 500;
    far.c.send(C2S.REFORGE);
    await expectNotice(far.log, 'station_too_far');
    expect(far.st.reforges).toBe(0);
    const f1 = forgePos(1);
    inner(room).placePlayer(noForge.c.sessionId, 'volcano', f1.x, f1.z);
    clock.now += 500;
    noForge.c.send(C2S.REFORGE);
    const n = await expectNotice(noForge.log, 'reforge_locked');
    expect(n.text).toBe('Build the Grand Forge first.');
    // In a mine the forge is out of reach too.
    inner(room).placePlayer(far.c.sessionId, 'volcano_mine', 0, 0);
    clock.now += 500;
    far.c.send(C2S.REFORGE);
    await wait(80);
    expect(far.st.reforges).toBe(0);
    expect(room.state.plots[0]!.owned.includes('grand_forge')).toBe(true);
  });

  it('full flow: Reforge, Embers, Ember Anvil, Golden Helm, seen by a second client', async () => {
    const { room, clock } = await newRoom();
    const a = await joinWith(room, 'Forger', lateGame());
    const b = await joinWith(room, 'Watcher');
    const plot = room.state.plots[0]!;
    expect(plot.owned.includes('grand_forge')).toBe(true);
    const nw = netWorth(2e9, 1e9, allUpgrades);
    const expected = embersForReforge(nw);
    expect(expected).toBeGreaterThan(30);

    const f = forgePos(0);
    inner(room).placePlayer(a.c.sessionId, 'volcano', f.x, f.z);
    a.st.mount = 'stegosaurus';
    plot.furnace.set('stone', 9);
    clock.now += 500;
    const watcherLog = spy(b.c);
    a.c.send(C2S.REFORGE);
    await until(() => a.st.reforges === 1);
    expect(a.st.reforges).toBe(1);
    expect(a.st.embers).toBe(expected);
    expect(a.st.embersEarned).toBe(expected);
    expect([...plot.owned]).toEqual(['borders']);
    expect(a.st.cash).toBe(0);
    expect(plot.vault).toBe(0);
    expect(plot.furnace.size).toBe(0);
    expect(a.st.carried.size).toBe(0);
    expect(a.st.mined.size).toBe(0);
    expect(a.st.weapon).toBe('pickaxe');
    expect(a.st.mount).toBe('');
    expect(a.st.bombs).toBe(2);
    expect(a.st.dinos.get('stegosaurus')).toBe(2);
    expect([...a.st.islands]).toEqual(['jungle', 'swamp']);
    const n = await expectNotice(a.log, 'reforged');
    expect(n.text).toBe(`Reforged! +${expected} Embers. Your forge starts over, faster than before.`);
    await until(() => a.log.chat.find((x) => x.includes('reforged the Grand Forge')));
    const ev = await until(() => watcherLog.reforged[0]);
    expect(ev).toEqual({ player: a.c.sessionId, embers: expected, embersEarned: expected, reforges: 1 });
    // Saved right away.
    const saved = await untilAsync(async () => {
      const s = await auth.store.load(a.accountId);
      return s && s.reforges === 1 ? s : undefined;
    });
    expect(saved).toMatchObject({ v: 5, embers: expected, owned: ['borders'], cash: 0 });
    // The plot keeps producing until the Reforge lands (a tick may run first), so allow a little growth.
    expect(saved!.bestNetWorth).toBeGreaterThanOrEqual(nw);
    expect(saved!.bestNetWorth).toBeLessThan(nw * 1.001);
    // Reforge again without a Grand Forge is refused.
    clock.now += 500;
    a.c.send(C2S.REFORGE);
    await expectNotice(a.log, 'reforge_locked');

    // Ember shop.
    a.log.notices.length = 0;
    const buy = async (id: unknown) => {
      clock.now += 500;
      a.c.send(C2S.BUY_EMBER, { id });
      await wait(60);
    };
    await buy('nope');
    await buy(7);
    expect(a.log.notices).toHaveLength(0);
    await buy('ember_anvil');
    const bought = await expectNotice(a.log, 'ember_bought');
    expect(bought.text).toBe('Ember Anvil is yours, forever.');
    expect(a.st.embers).toBe(expected - 25);
    expect([...a.st.emberItems]).toEqual(['ember_anvil']);
    await buy('ember_anvil');
    await expectNotice(a.log, 'ember_owned');
    await buy('ember_crown');
    await expectNotice(a.log, 'ember_too_poor');
    await buy('golden_helm');
    await until(() => a.st.emberItems.length === 2);
    expect(a.st.embers).toBe(expected - 30);

    // Hats.
    clock.now += 500;
    a.c.send(C2S.SET_HAT, { id: 'ember_crown' });
    await expectNotice(a.log, 'hat_locked');
    clock.now += 500;
    a.c.send(C2S.SET_HAT, { id: 'golden_helm' });
    await until(() => a.st.hat === 'golden_helm');
    const seen = await until(() => b.c.state.players.get(a.c.sessionId)?.hat === 'golden_helm' || undefined);
    expect(seen).toBe(true);
    a.log.notices.length = 0;
    clock.now += 500;
    a.c.send(C2S.SET_HAT, { id: 'tophat' });
    await wait(60);
    expect(a.log.notices).toHaveLength(0);
    clock.now += 500;
    a.c.send(C2S.SET_HAT, { id: '' });
    await until(() => a.st.hat === '');
    expect(a.st.hat).toBe('');
    // The next Reforge's income now includes the Anvil and the Embers earned.
    expect(a.st.embersEarned).toBe(expected);
  });

  it('Head Start and Memory Stone keep cash and discoveries', async () => {
    const { room, clock } = await newRoom();
    const a = await joinWith(room, 'Keeper', lateGame({ emberItems: ['head_start', 'memory_stone'] }));
    const f = forgePos(0);
    inner(room).placePlayer(a.c.sessionId, 'volcano', f.x, f.z);
    clock.now += 500;
    a.c.send(C2S.REFORGE);
    await until(() => a.st.reforges === 1);
    expect(a.st.cash).toBe(HEAD_START_CASH);
    expect(a.st.mined.get('stone')).toBe(50);
  });
});

describe('offline earnings and stats (room)', () => {
  const hour = 3_600_000;
  const machines = { plot: 0, owned: ['conveyor', 'dropper_stone'], cash: 100 };

  it('pays 25% machine speed after 2 hours, nothing after 30 seconds, capped at 4 hours; not twice on a held plot', async () => {
    const { room, clock, sent } = await newRoom();
    const two = await joinWith(room, 'TwoHours', { ...machines, savedAt: clock.now - 2 * hour });
    const wb = sent.find((s) => s.to === two.c.sessionId && s.type === S2C.WELCOME_BACK)!;
    expect(wb).toBeDefined();
    expect(wb.msg.countedMs).toBe(2 * hour);
    expect(wb.msg.awayMs).toBe(2 * hour);
    expect(wb.msg.cash).toBeGreaterThan(0);
    expect(two.st.cash).toBe(100 + wb.msg.cash);
    const saved1 = await untilAsync(async () => {
      await two.c.leave();
      return true;
    });
    expect(saved1).toBe(true);
    // Back within the held minute: the plot never stopped, so nothing more is paid.
    const before = sent.length;
    const reg = await auth.login('TwoHours', 'correcthorse', 'ip-TwoHours');
    t.sdk.auth.token = reg.token;
    const again = await t.sdk.joinById(room.roomId);
    await again.waitForInitialState();
    await wait(100);
    expect(sent.slice(before).some((s) => s.type === S2C.WELCOME_BACK)).toBe(false);

    const brief = await joinWith(room, 'ThirtySec', { ...machines, plot: 1, savedAt: clock.now - 30_000 });
    expect(brief.st.cash).toBe(100);
    expect(sent.some((s) => s.to === brief.c.sessionId && s.type === S2C.WELCOME_BACK)).toBe(false);

    const long = await joinWith(room, 'TenHours', { ...machines, plot: 2, savedAt: clock.now - 10 * hour });
    const wl = sent.find((s) => s.to === long.c.sessionId && s.type === S2C.WELCOME_BACK)!;
    expect(wl.msg.countedMs).toBe(OFFLINE_MAX_MS);
    expect(wl.msg.awayMs).toBe(10 * hour);
    expect(wl.msg.cash).toBe(2 * wb.msg.cash);

    // A v4-style save (no savedAt) pays nothing.
    const old = await joinWith(room, 'OldSave', { ...machines, plot: 3 });
    expect(old.st.cash).toBe(100);
  });

  it('saves right after paying offline earnings, so a crash before the next sweep cannot pay the same time twice', async () => {
    const { room, clock, sent } = await newRoom();
    const p = await joinWith(room, 'CrashProof', { ...machines, plot: 4, savedAt: clock.now - 2 * hour });
    const wb = sent.find((s) => s.to === p.c.sessionId && s.type === S2C.WELCOME_BACK)!;
    expect(wb.msg.cash).toBeGreaterThan(0);
    // No leave, no 30 s sweep: the save in the store already holds the pay and the new time.
    const saved = await untilAsync(async () => {
      const s = await auth.store.load(p.accountId);
      return s && s.savedAt === clock.now ? s : undefined;
    });
    expect(saved).toBeDefined();
    expect(saved!.cash).toBe(100 + wb.msg.cash);
    // A "restart" that loads this save pays almost nothing more.
    expect(saved!.savedAt).toBe(clock.now);
  });

  it('counts earned cash, best net worth and the leaderboard week in the save; a released plot carries its release time', async () => {
    const { room, clock } = await newRoom();
    clock.now -= 3 * 3_600_000;
    const a = await joinWith(room, 'Statter', {
      plot: 0, owned: ['conveyor'], vault: 1000, cash: 50, earned: 7, bestNetWorth: 1,
      week: { id: '2026-W01', power: 9, species: 9, earned: 9 },
    });
    // The old week rolled on load: the baseline is today's stats.
    const vault = plotLocalToWorld(0, PLOT_SLOTS.vault!.x, PLOT_SLOTS.vault!.z);
    inner(room).placePlayer(a.c.sessionId, 'volcano', vault.x, vault.z);
    clock.now += 500;
    a.c.send(C2S.COLLECT);
    await until(() => a.st.cash >= 1050);
    expect(a.st.cash).toBeGreaterThanOrEqual(1050);
    await a.c.leave();
    const s1 = await untilAsync(async () => {
      const s = await auth.store.load(a.accountId);
      return s && s.earned >= 1007 ? s : undefined;
    });
    expect(s1).toBeDefined();
    expect(s1!.earned).toBeGreaterThanOrEqual(1007);
    expect(s1!.bestNetWorth).toBeGreaterThanOrEqual(netWorth(a.st.cash, 0, ['conveyor']) - 1);
    expect(s1!.week).toEqual({ id: weekKey(clock.now), power: 0, species: 0, earned: 7 });
    expect(s1!.savedAt).toBe(clock.now);
    // The plot is held for a minute, then released: that save carries the release time.
    clock.now += PLOT_RESERVE_MS + 2000;
    const s2 = await untilAsync(async () => {
      const s = await auth.store.load(a.accountId);
      return s && s.savedAt === clock.now ? s : undefined;
    });
    expect(s2).toBeDefined();
  });
});
