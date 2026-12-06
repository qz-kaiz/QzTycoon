import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import { C2S, PLAYER_COLORS, ROOM, S2C } from '@forgefall/shared';
import { createGameServer } from '../app.js';

let t: ColyseusTestServer;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  t = await boot(createGameServer());
});
afterAll(async () => {
  await t.shutdown();
});

describe('IslandRoom', () => {
  it('syncs joins, names, colors, moves and corrections', async () => {
    const room = await t.createRoom(ROOM.ISLAND);
    const a = await t.connectTo(room, { name: 'Alice' });
    const b = await t.connectTo(room, { name: 'x' }); // invalid name -> Dwarf####
    await wait(150);

    const sa = room.state.players.get(a.sessionId)!;
    const sb = room.state.players.get(b.sessionId)!;
    expect(room.state.players.size).toBe(2);
    expect(sa.name).toBe('Alice');
    expect(sb.name).toMatch(/^Dwarf\d{4}$/);
    expect(sa.color).toBe(PLAYER_COLORS[0]);
    expect(sb.color).toBe(PLAYER_COLORS[1]);

    const startX = sa.x;
    a.send(C2S.MOVE, { x: startX + 0.3, y: 0, z: sa.z, rotY: 0.5 });
    await wait(200);
    // client b sees a's new position through synced state
    const seen = b.state.players.get(a.sessionId)!;
    expect(seen.x).toBeCloseTo(startX + 0.3, 3);

    let correction: { x: number; z: number } | undefined;
    a.onMessage(S2C.CORRECT_POSITION, (m: { x: number; z: number }) => (correction = m));
    a.send(C2S.MOVE, { x: 55, y: 0, z: 55, rotY: 0 });
    await wait(200);
    expect(correction).toBeDefined();
    expect(correction!.x).toBeCloseTo(startX + 0.3, 3);
    expect(sa.x).toBeCloseTo(startX + 0.3, 3);

    expect(room.state.serverTime).toBeGreaterThan(0);

    await b.leave();
    await wait(150);
    expect(room.state.players.size).toBe(1);
  });
});
