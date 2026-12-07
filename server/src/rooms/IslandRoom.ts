import { Room, type AuthContext, type Client } from 'colyseus';
import {
  C2S,
  CLOSE_CODE,
  ORES,
  ROCK_COUNT,
  ROCK_RESPAWN_MS,
  SAVE_INTERVAL_MS,
  rockLayout,
  UPGRADE_BY_ID,
  isUpgradeId,
  type BoughtMessage,
  type CollectedMessage,
  type OreId,
  type SaveDataV2,
  type DinoGainedMessage,
  type FossilFoundMessage,
  type DinoIdMessage,
  BUTTON_RANGE,
  DINO_BY_ID,
  DINO_SHOP_POS,
  shopDay,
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
import { IslandState, PlayerState, PlotState, RockState } from '../schema/IslandState.js';
import { SaveQueue, hasPlotData, type SaveStore } from '../saves/saveStore.js';
import { MemoryStore } from '../auth/store.js';
import {
  addTo,
  checkBuy,
  createPlotRuntime,
  depositOre,
  fillMap,
  mineRock,
  respawnRocks,
  tickPlot,
  toRecord,
  type PlotRuntime,
} from '../systems/economy.js';
import { buyDino, craftPiece, findFossil, powerOf, reviveDino } from '../systems/dinos.js';
import { nearSlot, upgradeSlot } from '../systems/stations.js';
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
  lastSwingAt: number;
  lastFullNoticeAt: number;
  /** Saved plot contents waiting for a free plot (none was free on join). */
  pending: PlotData | null;
  /** Load failed: never overwrite this account's save during this session. */
  readOnly: boolean;
  /** Rocks broken by hand since the last fossil piece. */
  sinceFossil: number;
}

interface PlotData {
  owned: string[];
  vault: number;
  furnace: Partial<Record<OreId, number>>;
}

/** Progress of an account whose plot is being held for them after they left. */
interface Detached {
  cash: number;
  mined: Partial<Record<OreId, number>>;
  carried: Partial<Record<OreId, number>>;
  readOnly: boolean;
  dinos: Record<string, number>;
  fossils: Record<string, number>;
  boneDust: number;
  sinceFossil: number;
  shopDay: string;
  shopBought: string[];
}

const FULL_NOTICE_MS = 3000;

function toIdRecord(m: { forEach(cb: (v: number, k: string) => void): void }): Record<string, number> {
  const out: Record<string, number> = {};
  m.forEach((v, k) => {
    if (v > 0) out[k] = v;
  });
  return out;
}

function fillIdMap(m: { clear(): void; set(k: string, v: number): unknown }, rec: Record<string, number>): void {
  m.clear();
  for (const [k, v] of Object.entries(rec)) if (v > 0) m.set(k, v);
}

const NOTICE_TEXT: Record<NoticeCode, string> = {
  plot_claimed: 'This plot is yours! Your forge will be built here.',
  plot_restored: 'Welcome back! Your plot was kept for you.',
  plot_taken: 'Someone already owns that plot.',
  plot_too_far: 'Walk closer to the plot to claim it.',
  plot_already_own: 'You already have a plot.',
  plot_invalid: "That plot doesn't exist.",
  chat_slow: "You're sending messages too fast. Take a breath!",
  mine_too_far: 'Get closer to the rock to mine it.',
  mine_weak_pickaxe: 'Your pickaxe is too weak for this rock. Upgrade it!',
  backpack_full: 'Your backpack is full! Empty it into your furnace.',
  need_plot: 'Claim a plot first.',
  station_too_far: 'Walk closer to use that.',
  nothing_to_deposit: 'Your backpack is empty.',
  furnace_full: 'Your furnace is full. Let it smelt a bit.',
  vault_empty: 'The vault is empty. Smelt some ore first!',
  buy_locked: 'Buy the earlier upgrade first.',
  buy_not_discovered: "You haven't mined enough of that ore by hand yet.",
  buy_too_poor: 'Not enough cash yet.',
  buy_owned: 'You already have that.',
  progress_loaded: 'Welcome back! Your progress was loaded.',
  dino_not_enough_pieces: "You don't have a full set of fossil pieces yet.",
  dino_max_level: 'That dino is already at its top level!',
  dino_not_found_yet: "You haven't found any fossil of that dino yet.",
  dino_too_little_dust: 'Not enough bone dust.',
  shop_not_in_shop: "That dino isn't in today's shop.",
  shop_already_bought: "You already bought that today. Come back tomorrow!",
  shop_too_poor: 'Not enough cash for that dino.',
};

/**
 * Binds the room to an auth service: only clients with a valid session token (and, from a browser,
 * an allowed Origin) get a seat. The resolved account becomes `client.auth`.
 */
export function createIslandRoom(
  auth: AuthService,
  originOk: (origin: string | null) => boolean,
  saves: SaveStore = auth.store,
) {
  return class AuthedIslandRoom extends IslandRoom {
    protected override saveStore: SaveStore = saves;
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
  /** Replaced per server by createIslandRoom. */
  protected saveStore: SaveStore = new MemoryStore();
  private saveQueue!: SaveQueue;
  private plotRuntime = new Map<number, PlotRuntime>();
  private detached = new Map<string, Detached>();
  private rockRespawnAt: number[] = [];
  private lastTickAt = 0;
  private lastSaveSweepAt = 0;
  /** Random source for fossil finds (tests replace it). */
  rand: () => number = Math.random;

  override onCreate(): void {
    this.state = new IslandState();
    this.state.shopDay = shopDay(Date.now());
    this.saveQueue = new SaveQueue(this.saveStore);
    for (let i = 0; i < ROCK_COUNT; i++) {
      const rock = new RockState();
      rock.index = i;
      rock.ore = rockLayout(i).ore;
      rock.hp = ORES[rockLayout(i).ore].rockHp;
      rock.alive = true;
      this.state.rocks.push(rock);
      this.rockRespawnAt.push(0);
    }
    for (let i = 0; i < PLOT_COUNT; i++) {
      const plot = new PlotState();
      plot.index = i;
      this.state.plots.push(plot);
    }
    this.plots = new PlotRegistry([...this.state.plots]);
    this.startedAt = Date.now();
    this.lastTickAt = this.startedAt;
    this.lastSaveSweepAt = this.startedAt;
    this.setSimulationInterval(() => this.tick(Date.now()), 1000 / SERVER_TICK_HZ);

    this.onMessage(C2S.MOVE, (client, message: unknown) => this.handleMove(client, message));
    this.onMessage(C2S.CLAIM_PLOT, (client, message: unknown) => this.handleClaim(client, message));
    this.onMessage(C2S.CHAT, (client, message: unknown) => this.handleChat(client, message));
    this.onMessage(C2S.MINE, (client, message: unknown) => this.handleMine(client, message));
    this.onMessage(C2S.DEPOSIT, (client) => this.handleDeposit(client));
    this.onMessage(C2S.COLLECT, (client) => this.handleCollect(client));
    this.onMessage(C2S.BUY, (client, message: unknown) => this.handleBuy(client, message));
    this.onMessage(C2S.REVIVE, (client, message: unknown) => this.handleRevive(client, message));
    this.onMessage(C2S.CRAFT_PIECE, (client, message: unknown) => this.handleCraft(client, message));
    this.onMessage(C2S.BUY_DINO, (client, message: unknown) => this.handleBuyDino(client, message));
  }

  override async onDispose(): Promise<void> {
    for (const sessionId of [...this.runtime.keys()]) this.removePlayer(sessionId);
    for (const [index, slot] of this.state.plots.entries()) {
      const accountId = this.plots.reservedFor(index);
      if (accountId && slot.reserved) this.saveDetached(index, accountId);
    }
    await this.saveQueue.flush();
  }

  /** Simulation step: rocks, production, saves, reservation expiry. */
  private tick(now: number): void {
    this.state.serverTime = now - this.startedAt;
    const dt = Math.min(Math.max((now - this.lastTickAt) / 1000, 0), 2);
    this.lastTickAt = now;

    respawnRocks(this.state.rocks, this.rockRespawnAt, now);

    const today = shopDay(now);
    if (today !== this.state.shopDay) {
      this.state.shopDay = today;
      this.state.players.forEach((p) => p.shopBought.clear());
    }

    for (const plot of this.state.plots) {
      if (!plot.ownerId && !plot.reserved) continue;
      let rt = this.plotRuntime.get(plot.index);
      if (!rt) this.plotRuntime.set(plot.index, (rt = createPlotRuntime()));
      rt.power = this.ownerPower(plot);
      const { autoCollectDue } = tickPlot(plot, rt, dt);
      if (autoCollectDue && plot.vault > 0) this.autoCollect(plot, rt, now);
      if (rt.autoPending > 0 && now - rt.autoNotifiedAt >= 5000) {
        const client = plot.ownerId ? this.clients.getById(plot.ownerId) : undefined;
        if (client) {
          const msg: CollectedMessage = { amount: rt.autoPending, auto: true };
          client.send(S2C.COLLECTED, msg);
        }
        rt.autoPending = 0;
        rt.autoNotifiedAt = now;
      }
    }

    const freed = this.plots.expire(now, (index, accountId) => this.saveDetached(index, accountId));
    for (const index of freed) {
      this.clearPlot(this.state.plots[index]!);
      this.plotRuntime.delete(index);
    }

    if (now - this.lastSaveSweepAt >= SAVE_INTERVAL_MS) {
      this.lastSaveSweepAt = now;
      for (const sessionId of this.runtime.keys()) this.savePlayer(sessionId);
    }
  }

  /** Owner's power: live while online, last known while the plot is held for them. */
  private ownerPower(plot: PlotState): number {
    const player = plot.ownerId ? this.state.players.get(plot.ownerId) : undefined;
    if (player) return player.power;
    const accountId = this.plots.reservedFor(plot.index);
    const d = accountId ? this.detached.get(accountId) : undefined;
    return d ? powerOf(new Map(Object.entries(d.dinos))) : (this.plotRuntime.get(plot.index)?.power ?? 0);
  }

  private autoCollect(plot: PlotState, rt: PlotRuntime, now: number): void {
    const amount = plot.vault;
    const player = plot.ownerId ? this.state.players.get(plot.ownerId) : undefined;
    if (player) {
      player.cash += amount;
    } else {
      const accountId = this.plots.reservedFor(plot.index);
      const d = accountId ? this.detached.get(accountId) : undefined;
      if (!d) return;
      d.cash += amount;
    }
    plot.vault = 0;
    rt.autoPending += amount;
    if (rt.autoNotifiedAt === 0) rt.autoNotifiedAt = now;
  }

  // -------------------------------------------------------------------------------------------
  // Saves
  // -------------------------------------------------------------------------------------------

  private plotData(plot: PlotState): PlotData {
    return { owned: [...plot.owned], vault: plot.vault, furnace: toRecord(plot.furnace) };
  }

  private applyPlotData(plot: PlotState, data: PlotData): void {
    plot.owned.clear();
    for (const id of data.owned) if (isUpgradeId(id)) plot.owned.push(id);
    plot.vault = data.vault;
    fillMap(plot.furnace, data.furnace);
    this.plotRuntime.delete(plot.index);
  }

  private clearPlot(plot: PlotState): void {
    plot.owned.clear();
    plot.vault = 0;
    plot.furnace.clear();
  }

  private buildSave(p: Detached, plotIndex: number, plot: PlotData | null): SaveDataV2 {
    return {
      v: 2,
      cash: p.cash,
      owned: plot?.owned ?? [],
      mined: { ...p.mined },
      carried: { ...p.carried },
      vault: plot?.vault ?? 0,
      furnace: plot ? { ...plot.furnace } : {},
      plot: plotIndex,
      dinos: { ...p.dinos },
      fossils: { ...p.fossils },
      boneDust: p.boneDust,
      sinceFossil: p.sinceFossil,
      shopDay: p.shopDay,
      shopBought: [...p.shopBought],
    };
  }

  /** Snapshot of an online player's progress, queued for writing. Safe to call any time. */
  private savePlayer(sessionId: string): void {
    const rt = this.runtime.get(sessionId);
    const player = this.state.players.get(sessionId);
    if (!rt || !player || rt.readOnly) return;
    const plot = player.plot >= 0 ? this.state.plots[player.plot] : undefined;
    const snap = this.snapshotPlayer(player, rt);
    this.saveQueue.enqueue(rt.accountId, this.buildSave(snap, plot ? plot.index : -1, plot ? this.plotData(plot) : rt.pending));
  }

  private snapshotPlayer(player: PlayerState, rt: PlayerRuntime): Detached {
    return {
      cash: player.cash,
      mined: toRecord(player.mined),
      carried: toRecord(player.carried),
      readOnly: rt.readOnly,
      dinos: toIdRecord(player.dinos),
      fossils: toIdRecord(player.fossils),
      boneDust: player.boneDust,
      sinceFossil: rt.sinceFossil,
      shopDay: this.state.shopDay,
      shopBought: [...player.shopBought],
    };
  }

  /** A held plot's reservation ran out: write the owner's progress before the plot is cleared. */
  private saveDetached(index: number, accountId: string): void {
    const d = this.detached.get(accountId);
    this.detached.delete(accountId);
    if (!d || d.readOnly) return;
    this.saveQueue.enqueue(accountId, this.buildSave(d, index, this.plotData(this.state.plots[index]!)));
  }
  override async onJoin(client: Client): Promise<void> {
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

    // Progress: fresher copy from a held plot, else the database.
    const held = this.detached.get(accountId);
    this.detached.delete(accountId);
    let save: SaveDataV2 | null = null;
    let readOnly = false;
    if (held) {
      readOnly = held.readOnly;
    } else {
      try {
        await this.saveQueue.settled(accountId);
        save = await this.saveStore.load(accountId);
      } catch (err) {
        readOnly = true;
        console.error('[saves] load failed; this session will not be saved:', err instanceof Error ? err.message : 'unknown error');
      }
    }
    if (!this.clients.getById(client.sessionId)) {
      // Left while loading.
      if (held) this.detached.set(accountId, held);
      return;
    }

    const used = new Set<number>();
    this.state.players.forEach((p) => used.add(p.color));
    let slot = PLAYER_COLORS.findIndex((c) => !used.has(c));
    if (slot < 0) slot = this.state.players.size % PLAYER_COLORS.length;

    const color = PLAYER_COLORS[slot] ?? PLAYER_COLORS[0];
    const ring = spawnPosition(slot, ISLAND_MAX_PLAYERS, SPAWN_RADIUS);
    // A plot held for this account (reload, dropped connection) comes straight back.
    const claimant = { sessionId: client.sessionId, accountId, name, color, plot: -1, x: 0, z: 0 };
    let restored = this.plots.restore(claimant);
    let pending: PlotData | null = null;
    let loadedPlotData = false;
    if (restored < 0 && save && hasPlotData(save)) {
      const data: PlotData = { owned: save.owned, vault: save.vault, furnace: save.furnace };
      restored = this.plots.autoAssign(claimant, save.plot);
      if (restored >= 0) {
        this.applyPlotData(this.state.plots[restored]!, data);
        loadedPlotData = true;
      } else {
        pending = data;
      }
    }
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
    const base: Detached | null = held ?? (save ? { ...save, readOnly } : null);
    if (base) {
      player.cash = base.cash;
      fillMap(player.mined, base.mined);
      fillMap(player.carried, base.carried);
      fillIdMap(player.dinos, base.dinos);
      fillIdMap(player.fossils, base.fossils);
      player.boneDust = base.boneDust;
      if (base.shopDay === this.state.shopDay) for (const id of base.shopBought) player.shopBought.push(id);
    }
    player.power = powerOf(player.dinos);
    this.state.players.set(client.sessionId, player);

    this.runtime.set(client.sessionId, {
      accountId,
      motion: createMotion(spawn.x, spawn.y, spawn.z, rotY, Date.now()),
      limiter: new RateLimiter(CLIENT_SEND_HZ * 2),
      actionLimiter: new RateLimiter(4),
      chatLimiter: new ChatLimiter(),
      lastSwingAt: 0,
      lastFullNoticeAt: 0,
      pending,
      readOnly,
      sinceFossil: base?.sinceFossil ?? 0,
    });
    if (held && restored >= 0) this.notify(client, 'plot_restored', false);
    else if (save && (loadedPlotData || pending || save.cash > 0 || Object.keys(save.mined).length > 0)) {
      this.notify(client, 'progress_loaded', false);
    }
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
    const player = this.state.players.get(sessionId);
    if (rt && player) {
      this.savePlayer(sessionId);
      const index = this.plots.release({ sessionId, accountId: rt.accountId }, Date.now());
      // A held plot keeps producing; its owner's other progress waits here until they return or it expires.
      if (index >= 0) this.detached.set(rt.accountId, this.snapshotPlayer(player, rt));
    }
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
    if (rt.pending) {
      this.applyPlotData(this.state.plots[result.plot]!, rt.pending);
      rt.pending = null;
      this.notify(client, 'progress_loaded', false);
    }
    this.notify(client, 'plot_claimed', false);
    this.systemChat(`${player.name} claimed Plot ${result.plot + 1}!`);
  }

  private handleMine(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player) return;
    const now = Date.now();
    const plot = player.plot >= 0 ? this.state.plots[player.plot] : undefined;
    const out = mineRock({
      rock: (message as { rock?: unknown } | null)?.rock,
      x: rt.motion.x,
      z: rt.motion.z,
      owned: plot ? plot.owned : [],
      rocks: this.state.rocks,
      carried: player.carried,
      mined: player.mined,
      lastSwingAt: rt.lastSwingAt,
      now,
    });
    if (out.kind === 'ignored') return;
    rt.lastSwingAt = now;
    if (out.kind === 'refused') {
      this.notify(client, out.code, true);
      return;
    }
    if (out.broke) this.rockRespawnAt[out.msg.rock] = now + ROCK_RESPAWN_MS;
    client.send(S2C.MINED, out.msg);
    if (out.broke) {
      const found = findFossil(player, rt, out.msg.ore, this.rand);
      if (found) client.send(S2C.FOSSIL_FOUND, found);
    }
    if (out.backpackFull && now - rt.lastFullNoticeAt >= FULL_NOTICE_MS) {
      rt.lastFullNoticeAt = now;
      this.notify(client, 'backpack_full', true);
    }
  }

  /** Common checks for deposit/collect/buy: rate limit, own plot, near the station. */
  private stationCheck(client: Client, slotId: (() => string | null) | string): { player: PlayerState; plot: PlotState; rt: PlayerRuntime } | null {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player) return null;
    if (!rt.actionLimiter.allow(Date.now())) return null;
    const plot = player.plot >= 0 ? this.state.plots[player.plot] : undefined;
    if (!plot) {
      this.notify(client, 'need_plot', true);
      return null;
    }
    const slot = typeof slotId === 'string' ? slotId : slotId();
    if (!slot) return null;
    if (!nearSlot(plot.index, slot, rt.motion.x, rt.motion.z)) {
      this.notify(client, 'station_too_far', true);
      return null;
    }
    return { player, plot, rt };
  }

  private handleDeposit(client: Client): void {
    const ctx = this.stationCheck(client, 'furnace');
    if (!ctx) return;
    const res = depositOre(ctx.player.carried, ctx.plot.furnace);
    if (!res.ok) this.notify(client, res.code, true);
  }

  private handleCollect(client: Client): void {
    const ctx = this.stationCheck(client, 'vault');
    if (!ctx) return;
    if (!(ctx.plot.vault > 0)) {
      this.notify(client, 'vault_empty', true);
      return;
    }
    const amount = ctx.plot.vault;
    ctx.plot.vault = 0;
    ctx.player.cash += amount;
    const msg: CollectedMessage = { amount, auto: false };
    client.send(S2C.COLLECTED, msg);
  }

  private handleBuy(client: Client, message: unknown): void {
    const rawId = (message as { id?: unknown } | null)?.id;
    if (typeof rawId !== 'string' || !UPGRADE_BY_ID.has(rawId)) return;
    const ctx = this.stationCheck(client, () => upgradeSlot(rawId));
    if (!ctx) return;
    const { player, plot } = ctx;
    const check = checkBuy(rawId, new Set(plot.owned), toRecord(player.mined), player.cash);
    if (!check.ok) {
      if (check.code !== 'ignore') this.notify(client, check.code, true);
      return;
    }
    player.cash -= UPGRADE_BY_ID.get(check.id)!.price;
    plot.owned.push(check.id);
    const msg: BoughtMessage = { plot: plot.index, id: check.id };
    this.broadcast(S2C.BOUGHT, msg);
  }

  /** Revive/craft: rate limit, own plot, near the Fossil Lab. */
  private labCheck(client: Client): { player: PlayerState } | null {
    const ctx = this.stationCheck(client, 'fossil_lab');
    return ctx ? { player: ctx.player } : null;
  }

  private dinoRefused(client: Client, code: NoticeCode | 'ignore'): void {
    if (code !== 'ignore') this.notify(client, code, true);
  }

  private announceDino(client: Client, player: PlayerState, id: string, level: number, how: DinoGainedMessage['how']): void {
    player.power = powerOf(player.dinos);
    const msg: DinoGainedMessage = { player: client.sessionId, id, level, how };
    this.broadcast(S2C.DINO_GAINED, msg);
    const name = DINO_BY_ID.get(id)?.name ?? id;
    const verb = how === 'revived' ? 'revived' : 'bought';
    this.systemChat(`${player.name} ${verb} a ${name}!${level > 1 ? ` (level ${level})` : ''}`);
  }

  private handleRevive(client: Client, message: unknown): void {
    const ctx = this.labCheck(client);
    if (!ctx) return;
    const id = (message as Partial<DinoIdMessage> | null)?.id;
    const res = reviveDino(ctx.player, id);
    if (!res.ok) return this.dinoRefused(client, res.code);
    this.announceDino(client, ctx.player, id as string, res.value, 'revived');
  }

  private handleCraft(client: Client, message: unknown): void {
    const ctx = this.labCheck(client);
    if (!ctx) return;
    const res = craftPiece(ctx.player, (message as Partial<DinoIdMessage> | null)?.id);
    if (!res.ok) return this.dinoRefused(client, res.code);
    const found: FossilFoundMessage = res.value;
    client.send(S2C.FOSSIL_FOUND, found);
  }

  private handleBuyDino(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player) return;
    if (!rt.actionLimiter.allow(Date.now())) return;
    if (Math.hypot(rt.motion.x - DINO_SHOP_POS.x, rt.motion.z - DINO_SHOP_POS.z) > BUTTON_RANGE) {
      this.notify(client, 'station_too_far', true);
      return;
    }
    const id = (message as Partial<DinoIdMessage> | null)?.id;
    const bought = [...player.shopBought];
    const res = buyDino(player, player.cash, bought, id, this.state.shopDay);
    if (!res.ok) return this.dinoRefused(client, res.code);
    player.cash -= res.value.price;
    player.shopBought.push(id as string);
    this.announceDino(client, player, id as string, res.value.level, 'bought');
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
