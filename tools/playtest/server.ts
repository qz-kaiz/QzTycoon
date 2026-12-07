/**
 * Playtest server (coordinator tool, never deployed): the real game server on port 2567 with
 * in-memory accounts and saves, plus a localhost-only admin API on port 2599 that edits a live
 * player so a scripted browser playtest can jump ahead (cash, dinos, islands, upgrades, teleport).
 *
 *   npx tsx tools/playtest/server.ts
 *   curl -s -X POST localhost:2599/grant -d '{"name":"Kaiz","cash":1e6,"dinos":{"tyrannosaurus":3}}'
 *
 * Fields of /grant (all optional): cash, dinos {id: copies}, squad [ids], islands [ids],
 * owned [upgrade ids] (added to the player's plot), mined {ore: n}, bombs, hp,
 * teleport {region, x, z}. Responds with the player's resulting cash/power/islands/region.
 */
import http from 'node:http';
import { matchMaker } from 'colyseus';
import { DEFAULT_SERVER_PORT, type RegionId } from '@qztycoon/shared';
import { createGameServer } from '../../server/src/app.js';
import { AuthService } from '../../server/src/auth/service.js';
import { MemoryStore } from '../../server/src/auth/store.js';

const server = createGameServer({ auth: new AuthService(new MemoryStore()) });
await server.listen(DEFAULT_SERVER_PORT);
console.log(`[playtest] game server on ${DEFAULT_SERVER_PORT}, admin on 127.0.0.1:2599`);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRoom = any;
async function islandRoom(): Promise<AnyRoom | null> {
  const list = await matchMaker.query({ name: 'island' });
  return list[0] ? matchMaker.getLocalRoomById(list[0].roomId) : null;
}

const admin = http.createServer(async (req, res) => {
  const send = (code: number, body: unknown) => {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  try {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const room = await islandRoom();
    if (!room) return send(404, { error: 'no room' });
    let player: AnyRoom = null;
    room.state.players.forEach((p: AnyRoom) => {
      if (p.name.toLowerCase() === String(body.name ?? '').toLowerCase()) player = p;
    });
    if (!player) return send(404, { error: 'no such player' });
    if (req.url === '/grant') {
      if (typeof body.cash === 'number') player.cash = body.cash;
      if (body.dinos) for (const [id, n] of Object.entries(body.dinos)) player.dinos.set(id, n as number);
      if (body.mined) for (const [ore, n] of Object.entries(body.mined)) player.mined.set(ore, n as number);
      if (Array.isArray(body.islands)) for (const i of body.islands) if (!player.islands.includes(i)) player.islands.push(i);
      if (typeof body.bombs === 'number') player.bombs = body.bombs;
      const notes: string[] = [];
      if (Array.isArray(body.owned)) {
        const plot = player.plot >= 0 ? room.state.plots[player.plot] : null;
        if (!plot) notes.push('owned skipped: player has no plot');
        else for (const id of body.owned) if (!plot.owned.includes(id)) plot.owned.push(id);
      }
      if (Array.isArray(body.squad)) {
        player.squad.clear();
        for (const id of body.squad) player.squad.push(id);
      }
      // Recompute what the room derives from dinos and squad.
      const { powerOf } = await import('../../server/src/systems/dinos.js');
      player.power = powerOf(player.dinos);
      room.refreshSquad(player);
      if (typeof body.hp === 'number') player.hp = Math.min(player.maxHp, body.hp);
      if (body.teleport) room.placePlayer(player.id, body.teleport.region as RegionId, body.teleport.x, body.teleport.z, 'portal');
      return send(200, { notes, cash: player.cash, power: player.power, squadPower: player.squadPower, maxHp: player.maxHp, islands: [...player.islands], region: player.region, plot: player.plot });
    }
    return send(404, { error: 'unknown endpoint' });
  } catch (e) {
    return send(500, { error: String(e) });
  }
});
admin.listen(2599, '127.0.0.1');
