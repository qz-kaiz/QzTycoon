import { Room, type AuthContext, type Client } from 'colyseus';
import {
  C2S,
  CLOSE_CODE,
  CLIENT_SEND_HZ,
  ISLAND_MAX_PLAYERS,
  PLAYER_COLORS,
  PLOT_COUNT,
  S2C,
  SERVER_TICK_HZ,
  SPAWN_RADIUS,
  plotLayout,
  type ChatMessage,
  type CorrectPositionMessage,
  type IslandAuthData,
  type NoticeCode,
  type NoticeMessage,
} from '@qztycoon/shared';
import type { AuthService } from '../auth/service.js';
import { IslandState, PlayerState, PlotState } from '../schema/IslandState.js';
import { ChatLimiter, ChatLog, prepareChat } from '../systems/chat.js';
import { PlotRegistry } from '../systems/plots.js';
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
  /** Limits one-off actions (claims, later purchases). */
  actionLimiter: RateLimiter;
  chatLimiter: ChatLimiter;
}

const NOTICE_TEXT: Record<NoticeCode, string> = {
  plot_claimed: 'This plot is yours! Your forge will be built here.',
  plot_restored: 'Welcome back! Your plot was kept for you.',
  plot_taken: 'Someone already owns that plot.',
  plot_too_far: 'Walk closer to the plot to claim it.',
  plot_already_own: 'You already have a plot.',
  plot_invalid: "That plot doesn't exist.",
  chat_slow: "You're sending messages too fast. Take a breath!",
};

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
  private plots!: PlotRegistry;
  private chat = new ChatLog();

  override onCreate(): void {
    this.state = new IslandState();
    for (let i = 0; i < PLOT_COUNT; i++) {
      const plot = new PlotState();
      plot.index = i;
      this.state.plots.push(plot);
    }
    this.plots = new PlotRegistry([...this.state.plots]);
    this.startedAt = Date.now();
    this.setSimulationInterval(() => {
      const now = Date.now();
      this.state.serverTime = now - this.startedAt;
      this.plots.expire(now);
    }, 1000 / SERVER_TICK_HZ);

    this.onMessage(C2S.MOVE, (client, message: unknown) => this.handleMove(client, message));
    this.onMessage(C2S.CLAIM_PLOT, (client, message: unknown) => this.handleClaim(client, message));
    this.onMessage(C2S.CHAT, (client, message: unknown) => this.handleChat(client, message));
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

    const color = PLAYER_COLORS[slot] ?? PLAYER_COLORS[0];
    const ring = spawnPosition(slot, ISLAND_MAX_PLAYERS, SPAWN_RADIUS);
    // A plot held for this account (reload, dropped connection) comes straight back.
    const restored = this.plots.restore({ sessionId: client.sessionId, accountId, name, color, plot: -1, x: 0, z: 0 });
    const spawn = restored >= 0 ? { x: plotLayout(restored).spawnX, y: 0, z: plotLayout(restored).spawnZ } : ring;
    // Face the volcano.
    const rotY = Math.atan2(-spawn.x, -spawn.z);

    const player = new PlayerState();
    player.id = client.sessionId;
    player.name = name;
    player.color = color;
    player.x = spawn.x;
    player.y = spawn.y;
    player.z = spawn.z;
    player.rotY = rotY;
    player.plot = restored;
    this.state.players.set(client.sessionId, player);

    this.runtime.set(client.sessionId, {
      accountId,
      motion: createMotion(spawn.x, spawn.y, spawn.z, rotY, Date.now()),
      limiter: new RateLimiter(CLIENT_SEND_HZ * 2),
      actionLimiter: new RateLimiter(4),
      chatLimiter: new ChatLimiter(),
    });
    if (restored >= 0) this.notify(client, 'plot_restored', false);
    client.send(S2C.CHAT_HISTORY, this.chat.recent());
    this.systemChat(`${name} arrived on the island.`);
  }

  override onLeave(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    const wasHere = this.runtime.has(client.sessionId);
    this.removePlayer(client.sessionId);
    if (player && wasHere) this.systemChat(`${player.name} left.`);
  }

  private removePlayer(sessionId: string): void {
    const rt = this.runtime.get(sessionId);
    if (rt) this.plots.release({ sessionId, accountId: rt.accountId }, Date.now());
    this.state.players.delete(sessionId);
    this.runtime.delete(sessionId);
  }

  private handleClaim(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player) return;
    if (!rt.actionLimiter.allow(Date.now())) return;
    const index = (message as { plot?: unknown } | null)?.plot;
    const result = this.plots.claim(
      {
        sessionId: client.sessionId,
        accountId: rt.accountId,
        name: player.name,
        color: player.color,
        plot: player.plot,
        x: rt.motion.x,
        z: rt.motion.z,
      },
      index,
    );
    if (!result.ok) {
      this.notify(client, result.code, true);
      return;
    }
    player.plot = result.plot;
    this.notify(client, 'plot_claimed', false);
    this.systemChat(`${player.name} claimed Plot ${result.plot + 1}!`);
  }

  private handleChat(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player) return;
    const text = prepareChat((message as { text?: unknown } | null)?.text);
    if (text === null) return;
    if (!rt.chatLimiter.allow(Date.now())) {
      this.notify(client, 'chat_slow', true);
      return;
    }
    const line = this.chat.add({ from: client.sessionId, name: player.name, color: player.color, text, system: false });
    this.broadcast(S2C.CHAT, line);
  }

  private systemChat(text: string): void {
    const line: ChatMessage = this.chat.add({ from: '', name: '', color: 0, text, system: true });
    this.broadcast(S2C.CHAT, line);
  }

  private notify(client: Client, code: NoticeCode, error: boolean): void {
    const msg: NoticeMessage = { code, error, text: NOTICE_TEXT[code] };
    client.send(S2C.NOTICE, msg);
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
