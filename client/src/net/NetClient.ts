import { Callbacks, Client, ErrorCode, type Room } from '@colyseus/sdk';
import {
  C2S,
  CLIENT_SEND_HZ,
  CLOSE_CODE,
  INTERPOLATION_DELAY_MS,
  ROOM,
  S2C,
  type AttackMessage,
  type BoughtMessage,
  type BuyMessage,
  type HitMessage,
  type KnockoutMessage,
  type MobLootMessage,
  type MobStateShape,
  type PortalMessage,
  type SetSquadMessage,
  type StealVaultMessage,
  type TeleportMessage,
  type TravelMessage,
  type VaultStolenMessage,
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
  type BombMessage,
  type EquipMessage,
  type ThrowBombMessage,
  type BuyBombsMessage,
  type MountMessage,
  type MoveMessage,
  type NoticeMessage,
  type PlayerStateShape,
  type PlotStateShape,
  type RockStateShape,
  type WelcomeBackMessage,
  type ReforgedMessage,
  type EmberItemMessage,
  type SetHatMessage,
  type PartyInvitedMessage,
  type PartyInviteMessage,
  type PartyRespondMessage,
  type LeaderboardMessage,
  type LeaderboardRequestMessage,
  type LeaderboardId,
  type LeaderboardPeriod,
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

/** A player's combat-related state (everyone's, from the synced state). */
export interface CombatState {
  region: string;
  hp: number;
  maxHp: number;
  ko: boolean;
  squad: string[];
  squadPower: number;
  /** Phase 5: equipped weapon (WeaponId) and the dino being ridden ('' = on foot). */
  weapon: string;
  mount: string;
  /** Phase 6 wave 2: party id ('' = none) and dino power (player card). */
  party: string;
  power: number;
}

/** A mob with its interpolation buffer and the last synced fields. */
export interface MobTrack {
  id: string;
  kind: string;
  region: string;
  buffer: SnapshotBuffer;
  hp: number;
  maxHp: number;
  alive: boolean;
  target: string;
  /** For kind 'wild_dino': the species (dino id); '' for monsters. */
  species: string;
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
  /** Phase 5: islands unlocked by boat ticket, equipped weapon, bombs, ridden dino. */
  islands: string[];
  weapon: string;
  bombs: number;
  mount: string;
}

/** The local player's endgame state (Phase 6); fields a server without Phase 6 lacks come as empty/0. */
export interface SelfEndgame {
  found: string[];
  embers: number;
  embersEarned: number;
  emberItems: string[];
  reforges: number;
  hat: string;
}

/** What everyone's dwarf shows (Phase 6): the hat, the species ever owned (for badges) and Ember items (plot machines). */
export interface PlayerLook {
  hat: string;
  found: string[];
  emberItems: string[];
}

/** Eruption fields of the island state (undefined from a server without Phase 6). */
export interface EruptionState {
  phase: unknown;
  endsAt: unknown;
  serverTime: unknown;
  cycle: unknown;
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
  /** Any player's region / hp / ko / squad changed (also once per player on join). `self` is true for us. */
  playerCombat(id: string, st: CombatState, self: boolean): void;
  /** A mob appeared or one of its synced fields changed (hp, alive, target). */
  mobChanged(mob: MobTrack): void;
  mobRemoved(id: string): void;
  teleport(msg: TeleportMessage): void;
  hit(msg: HitMessage): void;
  /** A lava bomb landed (anyone's, in any region: check `region`). */
  bomb(msg: BombMessage): void;
  knockout(msg: KnockoutMessage): void;
  mobLoot(msg: MobLootMessage): void;
  vaultStolen(msg: VaultStolenMessage): void;
  /** Phase 6: eruption fields, every state patch. */
  eruption(e: EruptionState): void;
  /** Phase 6: own embers, found species, Ember items, hat. */
  selfEndgame(e: SelfEndgame): void;
  /** Phase 6: any player's hat, found species and Ember items changed (also once per player on join). */
  playerLook(id: string, look: PlayerLook, self: boolean): void;
  welcomeBack(msg: WelcomeBackMessage): void;
  reforged(msg: ReforgedMessage): void;
  /** Phase 6 wave 2: someone invited you to their party. */
  partyInvite(msg: PartyInvitedMessage): void;
  /** Phase 6 wave 2: a leaderboard reply. */
  leaderboard(msg: LeaderboardMessage): void;
}

const WAKING_AFTER_MS = 3000;
const SEND_INTERVAL_MS = 1000 / CLIENT_SEND_HZ;

export class NetClient {
  readonly remotes = new Map<string, RemotePlayer>();
  readonly mobs = new Map<string, MobTrack>();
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
  private readonly combatKeys = new Map<string, string>();
  private readonly mobKeys = new Map<string, string>();
  private readonly lookKeys = new Map<string, string>();
  private endgameKey = '';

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
    this.combatKeys.clear();
    this.mobKeys.clear();
    this.lookKeys.clear();
    this.endgameKey = '';
    for (const id of [...this.mobs.keys()]) this.removeMob(id);
    room.onStateChange((state) => this.syncState(state as unknown as SyncState, room.sessionId));

    room.onMessage(S2C.NOTICE, (m: NoticeMessage) => this.events.notice(m));
    room.onMessage(S2C.MINED, (m: MinedMessage) => this.events.mined(m));
    room.onMessage(S2C.BOUGHT, (m: BoughtMessage) => this.events.bought(m));
    room.onMessage(S2C.COLLECTED, (m: CollectedMessage) => this.events.collected(m));
    room.onMessage(S2C.FOSSIL_FOUND, (m: FossilFoundMessage) => this.events.fossilFound(m));
    room.onMessage(S2C.DINO_GAINED, (m: DinoGainedMessage) => this.events.dinoGained(m));
    room.onMessage(S2C.TELEPORT, (m: TeleportMessage) => {
      this.lastSent = null;
      this.events.teleport(m);
    });
    room.onMessage(S2C.HIT, (m: HitMessage) => this.events.hit(m));
    room.onMessage(S2C.KNOCKOUT, (m: KnockoutMessage) => this.events.knockout(m));
    room.onMessage(S2C.MOB_LOOT, (m: MobLootMessage) => this.events.mobLoot(m));
    room.onMessage(S2C.BOMB, (m: BombMessage) => this.events.bomb(m));
    room.onMessage(S2C.VAULT_STOLEN, (m: VaultStolenMessage) => this.events.vaultStolen(m));
    room.onMessage(S2C.WELCOME_BACK, (m: WelcomeBackMessage) => this.events.welcomeBack(m));
    room.onMessage(S2C.REFORGED, (m: ReforgedMessage) => this.events.reforged(m));
    room.onMessage(S2C.PARTY_INVITE, (m: PartyInvitedMessage) => this.events.partyInvite(m));
    room.onMessage(S2C.LEADERBOARD, (m: LeaderboardMessage) => this.events.leaderboard(m));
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

  /** Hit a mob (id) or player (session id) with the pickaxe. */
  attack(target: string): void {
    const msg: AttackMessage = { target };
    this.room?.send(C2S.ATTACK, msg);
  }

  setSquad(ids: string[]): void {
    const msg: SetSquadMessage = { ids };
    this.room?.send(C2S.SET_SQUAD, msg);
  }

  enterPortal(id: string): void {
    const msg: PortalMessage = { id };
    this.room?.send(C2S.ENTER_PORTAL, msg);
  }

  /** Phase 5: sail to another island from a dock (the server checks range, power and the ticket price). */
  travel(island: string): void {
    const msg: TravelMessage = { island: island as TravelMessage['island'] };
    this.room?.send(C2S.TRAVEL, msg);
  }

  /** Phase 5: switch weapon (must be owned). */
  equip(weapon: string): void {
    const msg: EquipMessage = { weapon: weapon as EquipMessage['weapon'] };
    this.room?.send(C2S.EQUIP, msg);
  }

  /** Phase 5: lob a lava bomb at a spot on the ground. */
  throwBomb(x: number, z: number): void {
    const msg: ThrowBombMessage = { x, z };
    this.room?.send(C2S.THROW_BOMB, msg);
  }

  /** Phase 5: forge lava bombs at the weapon rack. */
  buyBombs(count: number): void {
    const msg: BuyBombsMessage = { count };
    this.room?.send(C2S.BUY_BOMBS, msg);
  }

  /** Phase 5: ride one of your dinos, or '' to get off. */
  mount(id: string): void {
    const msg: MountMessage = { id };
    this.room?.send(C2S.MOUNT, msg);
  }

  /** Phase 6: Reforge at the Grand Forge. */
  reforge(): void {
    this.room?.send(C2S.REFORGE);
  }

  /** Phase 6: buy an Ember shop item. */
  buyEmber(id: string): void {
    const msg: EmberItemMessage = { id };
    this.room?.send(C2S.BUY_EMBER, msg);
  }

  /** Phase 6: wear a hat ('' = the plain cap). */
  setHat(id: string): void {
    const msg: SetHatMessage = { id };
    this.room?.send(C2S.SET_HAT, msg);
  }

  /** Phase 6 wave 2: invite a player (session id) to your party. */
  partyInvite(target: string): void {
    const msg: PartyInviteMessage = { target };
    this.room?.send(C2S.PARTY_INVITE, msg);
  }

  partyRespond(from: string, accept: boolean): void {
    const msg: PartyRespondMessage = { from, accept };
    this.room?.send(C2S.PARTY_RESPOND, msg);
  }

  partyLeave(): void {
    this.room?.send(C2S.PARTY_LEAVE);
  }

  leaderboard(board: LeaderboardId, period: LeaderboardPeriod): void {
    const msg: LeaderboardRequestMessage = { board, period };
    this.room?.send(C2S.LEADERBOARD, msg);
  }

  stealVault(plot: number): void {
    const msg: StealVaultMessage = { plot };
    this.room?.send(C2S.STEAL_VAULT, msg);
  }

  private removeMob(id: string): void {
    if (this.mobs.delete(id)) this.events.mobRemoved(id);
    this.mobKeys.delete(id);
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
    this.events.eruption({ phase: state.eruptionPhase, endsAt: state.eruptionEndsAt, serverTime: state.serverTime, cycle: state.eruptionCycle });
    const seen = new Set<string>();
    (state.players as unknown as { forEach?(cb: (p: SyncPlayer, key: string) => void): void } | undefined)?.forEach?.((p, key) => {
      seen.add(key);
      const dinos = toRecord(p.dinos) as Record<string, number>;
      const key2 = recordKey(dinos);
      if (this.dinoKeys.get(key) !== key2) {
        this.dinoKeys.set(key, key2);
        this.events.playerDinos(key, Object.entries(dinos));
      }
      const found = toArray(p.found);
      const emberItems = toArray(p.emberItems);
      const lk = `${p.hat ?? ''}|${found.length}|${emberItems.join(',')}`;
      if (this.lookKeys.get(key) !== lk) {
        this.lookKeys.set(key, lk);
        this.events.playerLook(key, { hat: p.hat ?? '', found, emberItems }, key === selfId);
      }
      const squad = toArray(p.squad);
      const ck = `${p.region}|${p.hp}|${p.maxHp}|${p.ko}|${p.squadPower}|${squad.join(',')}|${p.weapon}|${p.mount}|${p.party ?? ''}|${p.power ?? 0}`;
      if (this.combatKeys.get(key) !== ck) {
        this.combatKeys.set(key, ck);
        this.events.playerCombat(
          key,
          { region: p.region || 'volcano', hp: p.hp ?? 0, maxHp: p.maxHp ?? 0, ko: !!p.ko, squad, squadPower: p.squadPower ?? 0, weapon: p.weapon || 'pickaxe', mount: p.mount ?? '', party: p.party ?? '', power: p.power ?? 0 },
          key === selfId,
        );
      }
    });
    for (const k of [...this.dinoKeys.keys()]) if (!seen.has(k)) this.dinoKeys.delete(k);
    for (const k of [...this.combatKeys.keys()]) if (!seen.has(k)) this.combatKeys.delete(k);
    for (const k of [...this.lookKeys.keys()]) if (!seen.has(k)) this.lookKeys.delete(k);
    this.syncMobs(state);
    const me = state.players?.get(selfId);
    if (me) {
      const dinos = toRecord(me.dinos) as Record<string, number>;
      const fossils = toRecord(me.fossils) as Record<string, number>;
      const shopBought = toArray(me.shopBought);
      const islands = toArray(me.islands);
      const invKey = `${recordKey(dinos)}|${recordKey(fossils)}|${me.boneDust}|${me.power}|${shopBought.join(',')}|${islands.join(',')}|${me.weapon}|${me.bombs}|${me.mount}`;
      if (invKey !== this.invKey) {
        this.invKey = invKey;
        this.events.selfInventory({ dinos, fossils, boneDust: me.boneDust ?? 0, power: me.power ?? 0, shopBought, islands, weapon: me.weapon || 'pickaxe', bombs: me.bombs ?? 0, mount: me.mount ?? '' });
      }
      const egKey = `${me.embers}|${me.embersEarned}|${me.reforges}|${me.hat}|${toArray(me.emberItems).join(',')}|${toArray(me.found).length}`;
      if (egKey !== this.endgameKey) {
        this.endgameKey = egKey;
        this.events.selfEndgame({ found: toArray(me.found), embers: me.embers ?? 0, embersEarned: me.embersEarned ?? 0, emberItems: toArray(me.emberItems), reforges: me.reforges ?? 0, hat: me.hat ?? '' });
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

  private syncMobs(state: SyncState): void {
    const mobs = state.mobs as unknown as { forEach?(cb: (m: MobStateShape, key: string) => void): void } | undefined;
    if (!mobs?.forEach) return;
    const now = performance.now();
    const seen = new Set<string>();
    mobs.forEach((m, key) => {
      seen.add(key);
      let t = this.mobs.get(key);
      if (!t) {
        t = { id: key, kind: m.kind, region: m.region, buffer: new SnapshotBuffer(INTERPOLATION_DELAY_MS), hp: m.hp, maxHp: m.maxHp, alive: m.alive, target: m.target, species: m.species ?? '' };
        this.mobs.set(key, t);
      }
      t.buffer.push(now, m.x, 0, m.z, m.rotY);
      const k = `${m.kind}|${m.region}|${m.hp}|${m.maxHp}|${m.alive}|${m.target}|${m.species ?? ''}`;
      if (this.mobKeys.get(key) === k) return;
      this.mobKeys.set(key, k);
      t.kind = m.kind;
      t.region = m.region;
      t.hp = m.hp;
      t.maxHp = m.maxHp;
      t.alive = m.alive;
      t.target = m.target;
      t.species = m.species ?? '';
      this.events.mobChanged(t);
    });
    for (const id of [...this.mobs.keys()]) if (!seen.has(id)) this.removeMob(id);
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
  mobs?: unknown;
  players?: { get(id: string): SyncPlayer | undefined };
  plots?: ArrayLike<PlotStateShape>;
  rocks?: ArrayLike<RockStateShape>;
  serverTime?: number;
  eruptionPhase?: string;
  eruptionEndsAt?: number;
  eruptionCycle?: number;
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
