import { Room, type Client } from 'colyseus';
import {
  C2S,
  CLIENT_SEND_HZ,
  ISLAND_MAX_PLAYERS,
  PLAYER_COLORS,
  S2C,
  SERVER_TICK_HZ,
  SPAWN_RADIUS,
  isValidName,
  type CorrectPositionMessage,
  type IslandJoinOptions,
} from '@forgefall/shared';
import { IslandState, PlayerState } from '../schema/IslandState.js';
import {
  RateLimiter,
  applyMove,
  createMotion,
  spawnPosition,
  type MotionState,
} from '../systems/movement.js';

interface PlayerRuntime {
  motion: MotionState;
  limiter: RateLimiter;
}

export class IslandRoom extends Room<{ state: IslandState }> {
  override maxClients = ISLAND_MAX_PLAYERS;
  override patchRate = 1000 / SERVER_TICK_HZ;

  private runtime = new Map<string, PlayerRuntime>();
  private startedAt = Date.now();

  override onCreate(): void {
    this.state = new IslandState();
    this.startedAt = Date.now();
    this.setSimulationInterval(() => {
      this.state.serverTime = Date.now() - this.startedAt;
    }, 1000 / SERVER_TICK_HZ);

    this.onMessage(C2S.MOVE, (client, message: unknown) => this.handleMove(client, message));
  }

  override onJoin(client: Client, options?: IslandJoinOptions): void {
    const rawName = (options as { name?: unknown } | undefined)?.name;
    const name =
      typeof rawName === 'string' && isValidName(rawName) ? rawName : this.randomName();

    const used = new Set<number>();
    this.state.players.forEach((p) => used.add(p.color));
    let slot = PLAYER_COLORS.findIndex((c) => !used.has(c));
    if (slot < 0) slot = this.state.players.size % PLAYER_COLORS.length;

    const spawn = spawnPosition(slot, ISLAND_MAX_PLAYERS, SPAWN_RADIUS);
    const player = new PlayerState();
    player.id = client.sessionId;
    player.name = name;
    player.color = PLAYER_COLORS[slot] ?? PLAYER_COLORS[0];
    player.x = spawn.x;
    player.y = spawn.y;
    player.z = spawn.z;
    player.rotY = 0;
    this.state.players.set(client.sessionId, player);

    this.runtime.set(client.sessionId, {
      motion: createMotion(spawn.x, spawn.y, spawn.z, 0, Date.now()),
      limiter: new RateLimiter(CLIENT_SEND_HZ * 2),
    });
  }

  override onLeave(client: Client): void {
    this.state.players.delete(client.sessionId);
    this.runtime.delete(client.sessionId);
  }

  private handleMove(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player) return;
    const now = Date.now();
    if (!rt.limiter.allow(now)) return; // over rate: drop silently

    const result = applyMove(rt.motion, message, now);
    if (!result.ok) {
      const correction: CorrectPositionMessage = {
        x: rt.motion.x,
        y: rt.motion.y,
        z: rt.motion.z,
      };
      client.send(S2C.CORRECT_POSITION, correction);
      return;
    }
    player.x = result.x;
    player.y = result.y;
    player.z = result.z;
    player.rotY = result.rotY;
  }

  private randomName(): string {
    const taken = new Set<string>();
    this.state.players.forEach((p) => taken.add(p.name));
    for (let i = 0; i < 20; i++) {
      const n = `Dwarf${Math.floor(Math.random() * 10000)
        .toString()
        .padStart(4, '0')}`;
      if (!taken.has(n)) return n;
    }
    return `Dwarf${Date.now() % 10000}`;
  }
}
