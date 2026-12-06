import { Room, type AuthContext, type Client } from 'colyseus';
import {
  C2S,
  CLOSE_CODE,
  CLIENT_SEND_HZ,
  ISLAND_MAX_PLAYERS,
  PLAYER_COLORS,
  S2C,
  SERVER_TICK_HZ,
  SPAWN_RADIUS,
  type CorrectPositionMessage,
  type IslandAuthData,
} from '@qztycoon/shared';
import type { AuthService } from '../auth/service.js';
import { IslandState, PlayerState } from '../schema/IslandState.js';
import {
  RateLimiter,
  applyMove,
  createMotion,
  spawnPosition,
  type MotionState,
} from '../systems/movement.js';

interface PlayerRuntime {
  accountId: string;
  motion: MotionState;
  limiter: RateLimiter;
}

/**
 * Binds the room to an auth service: only clients with a valid session token (and, from a browser,
 * an allowed Origin) get a seat. The resolved account becomes `client.auth`.
 */
export function createIslandRoom(auth: AuthService, originOk: (origin: string | null) => boolean) {
  return class AuthedIslandRoom extends IslandRoom {
    static override async onAuth(token: string, _options: unknown, context: AuthContext): Promise<IslandAuthData | false> {
      if (!originOk(context.headers.get('origin'))) return false;
      try {
        const me = await auth.authenticate(token);
        return { accountId: me.account.id, name: me.account.name };
      } catch {
        return false;
      }
    }
  };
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

  override onJoin(client: Client): void {
    const authData = client.auth as IslandAuthData | undefined;
    if (!authData) throw new Error('unauthenticated');
    const { accountId, name } = authData;

    // One avatar per account: a newer tab/device replaces the older connection.
    for (const [sessionId, rt] of this.runtime) {
      if (rt.accountId !== accountId) continue;
      const old = this.clients.getById(sessionId);
      this.removePlayer(sessionId);
      old?.leave(CLOSE_CODE.REPLACED);
    }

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
      accountId,
      motion: createMotion(spawn.x, spawn.y, spawn.z, 0, Date.now()),
      limiter: new RateLimiter(CLIENT_SEND_HZ * 2),
    });
  }

  override onLeave(client: Client): void {
    this.removePlayer(client.sessionId);
  }

  private removePlayer(sessionId: string): void {
    this.state.players.delete(sessionId);
    this.runtime.delete(sessionId);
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
}
