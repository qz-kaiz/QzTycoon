import { Callbacks, Client, ErrorCode, type Room } from '@colyseus/sdk';
import {
  C2S,
  CLIENT_SEND_HZ,
  CLOSE_CODE,
  INTERPOLATION_DELAY_MS,
  ROOM,
  S2C,
  type BoughtMessage,
  type BuyMessage,
  type ChatMessage,
  type ChatSendMessage,
  type CollectedMessage,
  type DinoGainedMessage,
  type DinoIdMessage,
  type FossilFoundMessage,
  type MineMessage,
  type MinedMessage,
  type OreId,
  type ClaimPlotMessage,
  type CorrectPositionMessage,
  type MoveMessage,
  type NoticeMessage,
  type PlayerStateShape,
  type PlotStateShape,
  type RockStateShape,
} from '@qztycoon/shared';
import { backoffMs } from './backoff';
import { SnapshotBuffer, type Pose } from './interpolation';
import { SERVER_WS_URL } from './serverUrl';

export type ConnectionStatus = 'connecting' | 'waking' | 'connected' | 'retrying';

export interface RemotePlayer {
  id: string;
  name: string;
  color: number;
  buffer: SnapshotBuffer;
}

export type OreRecord = Partial<Record<OreId, number>>;

/** The local player's own economy state. */
export interface SelfStats {
  cash: number;
  carried: OreRecord;
  mined: OreRecord;
}

/** The local player's dino collection (server-authoritative). */
export interface SelfInventory {
  dinos: Record<string, number>;
  fossils: Record<string, number>;
  boneDust: number;
  power: number;
  shopBought: string[];
}

export interface NetEvents {
  status(status: ConnectionStatus): void;
  playerCount(count: number): void;
  /** Own authoritative player state arrived (first time: spawn position). */
  selfSpawn(p: { name: string; color: number } & Pose): void;
  correctPosition(x: number, y: number, z: number): void;
  remoteAdded(p: RemotePlayer): void;
  remoteRemoved(id: string): void;
  /** The server refused our session token; the player must log in again. */
  authFailed(): void;
  /** The same account joined from somewhere else; this client stopped. */
  replaced(): void;
  /** A plot's ownership changed (also fires once per plot on join). */
  plotChanged(plot: PlotStateShape): void;
  /** The local player's plot index changed (-1 = none). */
  selfPlot(index: number): void;
  notice(msg: NoticeMessage): void;
  /** Own cash / backpack / mined counts changed. */
  selfStats(stats: SelfStats): void;
  /** A rock's hp or alive flag changed (also once per rock on join). */
  rockChanged(rock: RockStateShape): void;
  mined(msg: MinedMessage): void;
  bought(msg: BoughtMessage): void;
  collected(msg: CollectedMessage): void;
  chat(msg: ChatMessage): void;
  /** Own dinos, fossil pieces, bone dust, power or today's shop purchases changed. */
  selfInventory(inv: SelfInventory): void;
  /** Any player's dino collection changed (also once per player on join); drives the plot herds. */
  playerDinos(id: string, dinos: [string, number][]): void;
  /** Today's shop day key from the island state. */
  shopDay(day: string): void;
  fossilFound(msg: FossilFoundMessage): void;
  dinoGained(msg: DinoGainedMessage): void;
  /** Recent lines, once per join (replace what's shown). */
  chatHistory(lines: ChatMessage[]): void;
}

const WAKING_AFTER_MS = 3000;
const SEND_INTERVAL_MS = 1000 / CLIENT_SEND_HZ;

export class NetClient {
  readonly remotes = new Map<string, RemotePlayer>();
  private room: Room | null = null;
  private stopped = false;
  private attempt = 0;
  private wakeTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSent: MoveMessage | null = null;
  private lastSendAt = 0;
  private readonly plotKeys = new Map<number, string>();
  private readonly rockKeys = new Map<number, string>();
  private statsKey = '';
  private invKey = '';
  private shopDayKey = '';
  private readonly dinoKeys = new Map<string, string>();

  constructor(
    private readonly token: string,
    private readonly events: NetEvents,
  ) {}

  start(): void {
    void this.connect();
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    this.events.status('connecting');
    this.wakeTimer = setTimeout(() => {
      if (!this.room) this.events.status('waking');
    }, WAKING_AFTER_MS);
    try {
      const client = new Client(SERVER_WS_URL);
      client.auth.token = this.token;
      const room = await client.joinOrCreate(ROOM.ISLAND, {});
      if (this.stopped) {
        void room.leave();
        return;
      }
      this.clearWake();
      this.attempt = 0;
      this.attachRoom(room);
    } catch (err) {
      this.clearWake();
      if ((err as { code?: number }).code === ErrorCode.AUTH_FAILED) {
        this.stop();
        this.events.authFailed();
        return;
      }
      this.scheduleRetry();
    }
  }

  private clearWake(): void {
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    this.wakeTimer = null;
  }

  private scheduleRetry(): void {
    if (this.stopped) return;
    this.room = null;
    this.clearRemotes();
    this.events.status('retrying');
    this.retryTimer = setTimeout(() => void this.connect(), backoffMs(this.attempt++));
  }

  private clearRemotes(): void {
    for (const id of [...this.remotes.keys()]) this.removeRemote(id);
    this.events.playerCount(0);
  }

  private removeRemote(id: string): void {
    if (this.remotes.delete(id)) this.events.remoteRemoved(id);
  }

  private attachRoom(room: Room): void {
    this.room = room;
    this.lastSent = null;
    this.events.status('connected');

    const callbacks = Callbacks.get(room as never) as any;
    const countPlayers = () => this.events.playerCount((room.state as any).players?.size ?? 0);

    callbacks.onAdd('players', (p: PlayerStateShape, key: string) => {
      if (key === room.sessionId) {
        this.events.selfSpawn({ name: p.name, color: p.color, x: p.x, y: p.y, z: p.z, rotY: p.rotY });
        callbacks.listen(p, 'plot', (v: number) => this.events.selfPlot(v));
      } else {
        const buffer = new SnapshotBuffer(INTERPOLATION_DELAY_MS);
        const remote: RemotePlayer = { id: key, name: p.name, color: p.color, buffer };
        buffer.push(performance.now(), p.x, p.y, p.z, p.rotY);
        this.remotes.set(key, remote);
        this.events.remoteAdded(remote);
        callbacks.onChange(p, () => buffer.push(performance.now(), p.x, p.y, p.z, p.rotY));
      }
      countPlayers();
    });
    callbacks.onRemove('players', (_p: PlayerStateShape, key: string) => {
      this.removeRemote(key);
      countPlayers();
    });

    // Plots, rocks and own stats are read from the whole state on every patch and diffed, because
    // nested collections (owned, furnace, carried) do not trigger their parent's onChange.
    this.plotKeys.clear();
    this.rockKeys.clear();
    this.statsKey = '';
    this.invKey = '';
    this.shopDayKey = '';
    this.dinoKeys.clear();
    room.onStateChange((state) => this.syncState(state as unknown as SyncState, room.sessionId));

    room.onMessage(S2C.NOTICE, (m: NoticeMessage) => this.events.notice(m));
    room.onMessage(S2C.MINED, (m: MinedMessage) => this.events.mined(m));
    room.onMessage(S2C.BOUGHT, (m: BoughtMessage) => this.events.bought(m));
    room.onMessage(S2C.COLLECTED, (m: CollectedMessage) => this.events.collected(m));
    room.onMessage(S2C.FOSSIL_FOUND, (m: FossilFoundMessage) => this.events.fossilFound(m));
    room.onMessage(S2C.DINO_GAINED, (m: DinoGainedMessage) => this.events.dinoGained(m));
    room.onMessage(S2C.CHAT, (m: ChatMessage) => this.events.chat(m));
    room.onMessage(S2C.CHAT_HISTORY, (m: ChatMessage[]) => this.events.chatHistory(m));

    room.onMessage(S2C.CORRECT_POSITION, (m: CorrectPositionMessage) => {
      this.lastSent = null;
      this.events.correctPosition(m.x, m.y, m.z);
    });

    // The SDK auto-reconnects dropped sockets; mirror that in the status line.
    room.onDrop(() => this.events.status('retrying'));
    room.onReconnect(() => this.events.status('connected'));
    room.onError(() => {
      /* followed by onLeave */
    });
    room.onLeave((code: number) => {
      if (this.stopped) return;
      if (code === CLOSE_CODE.REPLACED) {
        this.stop();
        this.clearRemotes();
        this.events.replaced();
        return;
      }
      this.scheduleRetry();
    });
  }

  /** Call every frame with the predicted pose; sends at CLIENT_SEND_HZ, only when changed. */
  sendMove(now: number, x: number, y: number, z: number, rotY: number): void {
    if (!this.room || now - this.lastSendAt < SEND_INTERVAL_MS) return;
    const l = this.lastSent;
    if (l && l.x === x && l.y === y && l.z === z && l.rotY === rotY) return;
    const msg: MoveMessage = { x, y, z, rotY };
    this.room.send(C2S.MOVE, msg);
    this.lastSent = msg;
    this.lastSendAt = now;
  }

  /** Ask the server for a plot (it checks range and availability). */
  claimPlot(index: number): void {
    const msg: ClaimPlotMessage = { plot: index };
    this.room?.send(C2S.CLAIM_PLOT, msg);
  }

  /** Swing at rock `rock` (the server checks range, tool tier and the swing cooldown). */
  mine(rock: number): void {
    const msg: MineMessage = { rock };
    this.room?.send(C2S.MINE, msg);
  }

  deposit(): void {
    this.room?.send(C2S.DEPOSIT);
  }

  collect(): void {
    this.room?.send(C2S.COLLECT);
  }

  buy(id: string): void {
    const msg: BuyMessage = { id };
    this.room?.send(C2S.BUY, msg);
  }

  /** Fossil Lab: turn a full set of pieces into a dino (or a level). */
  revive(id: string): void {
    const msg: DinoIdMessage = { id };
    this.room?.send(C2S.REVIVE, msg);
  }

  /** Fossil Lab: craft one piece of a found species with bone dust. */
  craftPiece(id: string): void {
    const msg: DinoIdMessage = { id };
    this.room?.send(C2S.CRAFT_PIECE, msg);
  }

  /** Dino Shop: buy a dino from today's stock. */
  buyDino(id: string): void {
    const msg: DinoIdMessage = { id };
    this.room?.send(C2S.BUY_DINO, msg);
  }

  private syncState(state: SyncState, selfId: string): void {
    const plots = state.plots;
    for (let i = 0; plots && i < plots.length; i++) {
      const p = plots[i]!;
      const owned = toArray(p.owned);
      const furnace = toRecord(p.furnace);
      const key = `${p.ownerId}|${p.ownerName}|${p.ownerColor}|${p.reserved}|${owned.join(',')}|${p.vault}|${recordKey(furnace)}`;
      if (this.plotKeys.get(i) === key) continue;
      this.plotKeys.set(i, key);
      this.events.plotChanged({
        index: p.index,
        ownerId: p.ownerId,
        ownerName: p.ownerName,
        ownerColor: p.ownerColor,
        reserved: p.reserved,
        owned,
        vault: p.vault ?? 0,
        furnace: new Map(Object.entries(furnace)) as Map<string, number>,
      });
    }
    const rocks = state.rocks;
    for (let i = 0; rocks && i < rocks.length; i++) {
      const r = rocks[i]!;
      const key = `${r.hp}|${r.alive}`;
      if (this.rockKeys.get(i) === key) continue;
      this.rockKeys.set(i, key);
      this.events.rockChanged({ index: r.index, ore: r.ore, hp: r.hp, alive: r.alive });
    }
    if (state.shopDay && state.shopDay !== this.shopDayKey) {
      this.shopDayKey = state.shopDay;
      this.events.shopDay(state.shopDay);
    }
    const seen = new Set<string>();
    (state.players as unknown as { forEach?(cb: (p: SyncPlayer, key: string) => void): void } | undefined)?.forEach?.((p, key) => {
      seen.add(key);
      const dinos = toRecord(p.dinos) as Record<string, number>;
      const key2 = recordKey(dinos);
      if (this.dinoKeys.get(key) !== key2) {
        this.dinoKeys.set(key, key2);
        this.events.playerDinos(key, Object.entries(dinos));
      }
    });
    for (const k of [...this.dinoKeys.keys()]) if (!seen.has(k)) this.dinoKeys.delete(k);
    const me = state.players?.get(selfId);
    if (me) {
      const dinos = toRecord(me.dinos) as Record<string, number>;
      const fossils = toRecord(me.fossils) as Record<string, number>;
      const shopBought = toArray(me.shopBought);
      const invKey = `${recordKey(dinos)}|${recordKey(fossils)}|${me.boneDust}|${me.power}|${shopBought.join(',')}`;
      if (invKey !== this.invKey) {
        this.invKey = invKey;
        this.events.selfInventory({ dinos, fossils, boneDust: me.boneDust ?? 0, power: me.power ?? 0, shopBought });
      }
      const carried = toRecord(me.carried);
      const mined = toRecord(me.mined);
      const key = `${me.cash}|${recordKey(carried)}|${recordKey(mined)}`;
      if (key !== this.statsKey) {
        this.statsKey = key;
        this.events.selfStats({ cash: me.cash ?? 0, carried, mined });
      }
    }
  }

  sendChat(text: string): void {
    const msg: ChatSendMessage = { text };
    this.room?.send(C2S.CHAT, msg);
  }

  /** Session id of the current room connection, if any. */
  get sessionId(): string | null {
    return this.room?.sessionId ?? null;
  }

  stop(): void {
    this.stopped = true;
    this.clearWake();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    void this.room?.leave();
    this.room = null;
  }
}

/** The bits of the synced state this client reads. */
type SyncPlayer = PlayerStateShape & { carried?: unknown; mined?: unknown; dinos?: unknown; fossils?: unknown };
interface SyncState {
  shopDay?: string;
  players?: { get(id: string): SyncPlayer | undefined };
  plots?: ArrayLike<PlotStateShape>;
  rocks?: ArrayLike<RockStateShape>;
}

function toArray(a: ArrayLike<string> | undefined): string[] {
  return a ? Array.from(a) : [];
}

/** A schema MapSchema (or Map) of numbers as a plain record. */
function toRecord(m: unknown): OreRecord {
  const out: Record<string, number> = {};
  (m as { forEach?(cb: (v: number, k: string) => void): void } | undefined)?.forEach?.((v, k) => {
    out[k] = v;
  });
  return out as OreRecord;
}

function recordKey(r: Record<string, number | undefined>): string {
  return Object.keys(r)
    .sort()
    .map((k) => `${k}:${r[k]}`)
    .join(',');
}
