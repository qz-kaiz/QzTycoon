import { Room, type AuthContext, type Client } from 'colyseus';
import {
  C2S,
  CLOSE_CODE,
  ORES,
  ROCK_COUNT,
  SAVE_INTERVAL_MS,
  rockLayout,
  UPGRADE_BY_ID,
  isUpgradeId,
  type BoughtMessage,
  type CollectedMessage,
  type OreId,
  type SaveData,
  type AttackMessage,
  type DinoGainedMessage,
  type HitMessage,
  type KnockoutMessage,
  type MobLootMessage,
  type TeleportMessage,
  type VaultStolenMessage,
  type RegionId,
  INTRUDER_ALERT_MS,
  MOBS,
  MOB_SPAWNS,
  WILD_SPAWNS,
  ISLANDS,
  ISLAND_REGIONS,
  type TravelMessage,
  type PartyInvitedMessage,
  type PartyRespondMessage,
  type LeaderboardMessage,
  type LeaderboardRequestMessage,
  type IslandId,
  PARTY_SHARE_RANGE,
  DOCK_RANGE,
  isLeaderboardId,
  isLeaderboardPeriod,
  splitCash,
  weekKey,
  PLAYER_RADIUS,
  REGIONS,
  RESPAWN_MS,
  SQUAD_RANGE,
  cleanSquad,
  hasBorders,
  maxHp,
  pickaxeDamage,
  BOMB_PRICE,
  MOUNT_SPEED_MULT,
  WEAPONS,
  bombDamage,
  hasSaddles,
  lineOfSight,
  weaponHitDamage,
  type BombMessage,
  type WeaponId,
  rockRespawnMs,
  squadAttackMs,
  squadHitDamage,
  squadPower as calcSquadPower,
  theftAllowed,
  type FossilFoundMessage,
  type DinoIdMessage,
  BUTTON_RANGE,
  DINO_BY_ID,
  DINO_MAX_LEVEL,
  DINO_SHOP_POS,
  shopDay,
  CLIENT_SEND_HZ,
  ATTACK_COOLDOWN_MS,
  ISLAND_MAX_PLAYERS,
  PLAYER_COLORS,
  PLOT_COUNT,
  S2C,
  SERVER_TICK_HZ,
  SPAWN_RADIUS,
  plotLayout,
  isOnPlot,
  type ChatMessage,
  type CorrectPositionMessage,
  type IslandAuthData,
  type NoticeCode,
  type NoticeMessage,
  CRATER_EXIT,
  eruptionOffsetFor,
  type EruptionPhase,
  type EmberItemMessage,
  type SetHatMessage,
  type ReforgedMessage,
  type WelcomeBackMessage,
  type IncomeSources,
  dropperSpeedMultiplier,
  fossilLuck,
  incomeMultiplier,
  isCraterRock,
  netWorth,
  rollWeek,
  type PlayerStats,
} from '@qztycoon/shared';
import type { AuthService } from '../auth/service.js';
import { IslandState, MobState, PlayerState, PlotState, RockState } from '../schema/IslandState.js';
import { SaveQueue, hasPlotData, type SaveStore } from '../saves/saveStore.js';
import { MemoryStore } from '../auth/store.js';
import {
  capacityOf,
  checkBuy,
  createPlotRuntime,
  depositOre,
  fillMap,
  mineRock,
  respawnRocks,
  totalOf,
  tickPlot,
  toRecord,
  type PlotRuntime,
} from '../systems/economy.js';
import { buyDino, craftPiece, findFossil, mobFossil, powerOf, reviveDino } from '../systems/dinos.js';
import { nearSlot, upgradeSlot } from '../systems/stations.js';
import { ChatLimiter, ChatLog, prepareChat } from '../systems/chat.js';
import { PlotRegistry } from '../systems/plots.js';
import {
  applyDamage,
  attackReady,
  borderBlocks,
  canHitMob,
  canHitPlayer,
  checkPortal,
  checkVaultSteal,
  inWeaponRange,
  plotAt,
  regenHp,
  scaleHp,
  stealDino,
  transferOre,
} from '../systems/combat.js';
import { createMob, createWildMob, damageMob, isWild, knockBackMob, tickMob, type Mob, type MobTarget } from '../systems/mobs.js';
import { checkBuyBombs, checkEquip, checkMount, checkThrow, inBlast, validWeapon, PLAYER_BLAST_RADIUS } from '../systems/weapons.js';
import { applyTame, tamerOfMob } from '../systems/wild.js';
import { planTravel } from '../systems/travel.js';
import { PartyBook, tamingPool } from '../systems/parties.js';
import { leaderboardCacheFor, type LeaderboardSource } from '../systems/leaderboards.js';
import { ERUPTION_CHAT, eruptionActions, eruptionNow } from '../systems/eruption.js';
import {
  addFound,
  checkEmberBuy,
  checkReforge,
  checkSetHat,
  islandCompleteChat,
  islandCompleteText,
  offlinePay,
  planReforge,
} from '../systems/endgame.js';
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
  attackLimiter: RateLimiter;
  /** Current combat target (mob id or session id) for squad attacks. */
  target: string;
  lastAttackAt: number;
  /** Cooldown of the weapon used for lastAttackAt (swapping weapons can't dodge it). */
  lastAttackCd: number;
  lastBombAt: number;
  lastBlockedNoticeAt: number;
  bombLimiter: RateLimiter;
  partyLimiter: RateLimiter;
  boardLimiter: RateLimiter;
  /** Next attack time per squad dino id (each dino fights on its own timer). */
  squadNext: Map<string, number>;
  /** Last time this player took or dealt damage (regen waits REGEN_DELAY_MS after it). */
  lastCombatAt: number;
  koAt: number;
  koBy: string;
  /** Surface spawn (plot or ring) used when respawning on the island. */
  spawn: { x: number; z: number };
  lastBordersNoticeAt: number;
  /** Last intruder alert per plot index. */
  intruderAt: Map<number, number>;
  /** Leaderboard stats (kept server-side, saved in v5). */
  earned: number;
  bestNetWorth: number;
  week: SaveData['week'];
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
  squad: string[];
  islands: string[];
  weapon: SaveData['weapon'];
  bombs: number;
  found: string[];
  embers: number;
  embersEarned: number;
  emberItems: string[];
  reforges: number;
  hat: string;
  earned: number;
  bestNetWorth: number;
  week: SaveData['week'];
}

/** First squad hit after a target appears, and the extra wait per squad slot (ms). */
const SQUAD_FIRST_HIT_MS = 250;
const SQUAD_STAGGER_MS = 150;

const FULL_NOTICE_MS = 3000;
const RARITY_RANK = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];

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
  attack_too_far: 'Too far away to hit that.',
  attack_no_pvp: "You can't fight here. Only the volcano mine and plots without borders allow PvP.",
  squad_in_mine: "You can't change your squad inside the mine.",
  squad_saved: 'Squad saved!',
  portal_too_far: 'Walk closer to the cave entrance.',
  knocked_out: 'You were knocked out!',
  dino_stolen: 'A dino of yours was taken!',
  dino_won: 'You won a dino!',
  vault_stolen_from_you: 'Someone stole from your vault! Buy Plot Borders to be safe.',
  vault_steal_too_far: 'Get closer to that vault.',
  vault_steal_protected: "That plot has borders. You can't steal from it.",
  vault_steal_cooldown: 'That vault was robbed recently. Try again later.',
  intruder: 'Someone is on your plot!',
  plot_has_borders: 'That plot has borders. Only its owner can enter.',
  buy_island_locked: 'Unlock that island first: sail there from the dock.',
  travel_not_at_dock: 'Walk to the dock to sail.',
  travel_same_island: "You're already on that island.",
  travel_need_power: 'Your dinos are not strong enough for that island yet.',
  travel_too_poor: "You can't afford the boat ticket yet.",
  island_unlocked: 'Welcome to a new island!',
  tamed: "You tamed a wild dino! It's waiting on your plot.",
  tamed_maxed: 'That dino is already at its top level. You got bone dust instead.',
  weapon_not_owned: "You don't own that weapon.",
  weapon_equipped: 'Weapon equipped.',
  target_blocked: 'Something is in the way.',
  bomb_none: 'You have no lava bombs.',
  bomb_too_far: 'Too far to throw.',
  bombs_locked: 'Buy the War Hammer first.',
  bombs_full: "You can't carry any more bombs.",
  bombs_too_poor: 'Not enough cash for bombs.',
  bombs_bought: 'Lava bombs forged!',
  mount_not_owned: "You don't own that dino.",
  mount_too_small: 'That dino is too small to ride.',
  mount_no_saddles: 'Build a Saddle Workshop first.',
  mount_not_here: "You can't ride here.",
  mounted: 'You hopped on!',
  dismounted: 'You hopped off.',
  crater_closed: 'The crack is sealed. It opens when the volcano erupts.',
  crater_sealed: 'The Crater Depths sealed! You were pulled back to the Volcano Mine.',
  reforge_locked: 'Build the Grand Forge first.',
  reforged: 'Reforged! Your forge starts over, faster than before.',
  ember_owned: 'You already have that.',
  ember_too_poor: 'Not enough Embers yet.',
  ember_bought: 'Yours, forever.',
  hat_locked: "You haven't unlocked that hat yet.",
  hat_set: 'Hat changed.',
  dex_island_complete: 'You found every dino of an island! +5% income forever.',
  party_invite_sent: 'Invite sent.',
  party_invite_failed: "Couldn't invite that player.",
  party_full: 'That party is full.',
  party_joined: 'You joined the party.',
  party_left: 'You left the party.',
  party_declined: 'They said no thanks.',
  party_expired: 'The party invite expired.',
  attack_party: "You can't hurt your party.",
  party_sailed: 'You sailed with your party.',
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
    protected override leaderboardSource: LeaderboardSource | null = auth.store;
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

/** `state.serverTime` is refreshed this often (and at once on a join or an eruption phase change). */
const SERVER_TIME_SYNC_MS = 250;

/** Plot production (droppers, furnace, auto-collector) runs on every this-many-th tick (4 Hz at 20 Hz). */
const PLOT_TICK_EVERY = 5;

export class IslandRoom extends Room<{ state: IslandState }> {
  override maxClients = ISLAND_MAX_PLAYERS;
  override patchRate = 1000 / SERVER_TICK_HZ;

  private runtime = new Map<string, PlayerRuntime>();
  private startedAt = Date.now();
  private plots!: PlotRegistry;
  private chat = new ChatLog();
  /** Replaced per server by createIslandRoom. */
  protected saveStore: SaveStore = new MemoryStore();
  /** Where leaderboard rows come from (the account store); null answers with empty boards. */
  protected leaderboardSource: LeaderboardSource | null = null;
  private parties = new PartyBook();
  private saveQueue!: SaveQueue;
  private plotRuntime = new Map<number, PlotRuntime>();
  private detached = new Map<string, Detached>();
  private rockRespawnAt: number[] = [];
  private mobs = new Map<string, Mob>();
  /** The same mobs grouped by region (fixed after onCreate). */
  private mobsByRegion = new Map<RegionId, Mob[]>();
  /** Regions that had a player last tick: their mobs run; the rest sleep (see tickCombat). */
  private awakeRegions = new Set<RegionId>();
  /** Players per region this tick (reused). */
  private regionCounts = new Map<RegionId, number>();
  /** Reused list of everyone a mob could target (objects are overwritten each tick). */
  private targetPool: MobTarget[] = [];
  private vaultStolenAt = new Map<number, number>();
  /** Clock (tests replace it to fast-forward). */
  timeSource: () => number = Date.now;
  private now(): number {
    return this.timeSource();
  }
  private lastTickAt = 0;
  private lastSaveSweepAt = 0;
  private lastPartySweepAt = 0;
  private lastPlotTickAt = 0;
  private tickNo = 0;
  private lastTimeSyncAt = -Infinity;
  private lastShopCheckAt = 0;
  /** Set when something changes who owns or powers a plot (an owner leaves): the next tick runs the plot pass. */
  private plotPassSoon = false;
  /** Random source for fossil finds (tests replace it). */
  rand: () => number = Math.random;
  /** Added to the clock to find the eruption phase (forceEruption sets it; tests and playtests only). */
  eruptionOffsetMs = 0;

  override onCreate(): void {
    this.state = new IslandState();
    this.state.shopDay = shopDay(this.now());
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
    this.startedAt = this.now();
    this.lastTickAt = this.startedAt;
    this.lastSaveSweepAt = this.startedAt;
    this.lastPlotTickAt = this.startedAt;
    for (const spawn of MOB_SPAWNS) {
      const mob = createMob(spawn);
      this.mobs.set(spawn.id, mob);
      const ms = new MobState();
      ms.id = mob.id;
      ms.kind = spawn.kind;
      ms.region = spawn.region;
      ms.x = mob.x;
      ms.z = mob.z;
      ms.hp = mob.hp;
      ms.maxHp = mob.maxHp;
      ms.alive = true;
      this.state.mobs.set(mob.id, ms);
    }
    for (const spawn of WILD_SPAWNS) {
      const mob = createWildMob(spawn, this.rand);
      this.mobs.set(spawn.id, mob);
      const ms = new MobState();
      ms.id = mob.id;
      ms.kind = 'wild_dino';
      ms.region = spawn.region;
      ms.x = mob.x;
      ms.z = mob.z;
      ms.alive = true;
      this.state.mobs.set(mob.id, ms);
      this.syncMob(mob);
    }
    for (const mob of this.mobs.values()) {
      const list = this.mobsByRegion.get(mob.region);
      if (list) list.push(mob);
      else this.mobsByRegion.set(mob.region, [mob]);
    }
    this.updateEruption(true);
    this.setSimulationInterval(() => this.tick(this.now()), 1000 / SERVER_TICK_HZ);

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
    this.onMessage(C2S.ATTACK, (client, message: unknown) => this.handleAttack(client, message));
    this.onMessage(C2S.SET_SQUAD, (client, message: unknown) => this.handleSetSquad(client, message));
    this.onMessage(C2S.ENTER_PORTAL, (client, message: unknown) => this.handlePortal(client, message));
    this.onMessage(C2S.TRAVEL, (client, message: unknown) => this.handleTravel(client, message));
    this.onMessage(C2S.STEAL_VAULT, (client, message: unknown) => this.handleStealVault(client, message));
    this.onMessage(C2S.EQUIP, (client, message: unknown) => this.handleEquip(client, message));
    this.onMessage(C2S.BUY_BOMBS, (client, message: unknown) => this.handleBuyBombs(client, message));
    this.onMessage(C2S.THROW_BOMB, (client, message: unknown) => this.handleThrowBomb(client, message));
    this.onMessage(C2S.MOUNT, (client, message: unknown) => this.handleMount(client, message));
    this.onMessage(C2S.REFORGE, (client) => this.handleReforge(client));
    this.onMessage(C2S.BUY_EMBER, (client, message: unknown) => this.handleBuyEmber(client, message));
    this.onMessage(C2S.SET_HAT, (client, message: unknown) => this.handleSetHat(client, message));
    this.onMessage(C2S.PARTY_INVITE, (client, message: unknown) => this.handlePartyInvite(client, message));
    this.onMessage(C2S.PARTY_RESPOND, (client, message: unknown) => this.handlePartyRespond(client, message));
    this.onMessage(C2S.PARTY_LEAVE, (client) => this.handlePartyLeave(client));
    this.onMessage(C2S.LEADERBOARD, (client, message: unknown) => this.handleLeaderboard(client, message));
  }

  override async onDispose(): Promise<void> {
    for (const sessionId of [...this.runtime.keys()]) this.removePlayer(sessionId);
    for (const [index, slot] of this.state.plots.entries()) {
      const accountId = this.plots.reservedFor(index);
      if (accountId && slot.reserved) this.saveDetached(index, accountId);
    }
    await this.saveQueue.flush();
  }

  private syncServerTime(now: number): void {
    this.lastTimeSyncAt = now;
    this.state.serverTime = now - this.startedAt;
  }

  /** Simulation step: rocks, production, saves, reservation expiry. */
  private tick(now: number): void {
    // The clock field changes at 4 Hz, not 20: a player who stands still then gets 4 patches a second,
    // not 20. Clients only use it to anchor the eruption countdown (they re-anchor after 400 ms of drift).
    if (now - this.lastTimeSyncAt >= SERVER_TIME_SYNC_MS || now < this.lastTimeSyncAt) this.syncServerTime(now);
    const dt = Math.min(Math.max((now - this.lastTickAt) / 1000, 0), 2);
    this.lastTickAt = now;

    this.updateEruption(false);
    respawnRocks(this.state.rocks, this.rockRespawnAt, now);
    this.tickCombat(now, dt);

    // The shop day only turns at midnight: look every 100 ms, not every tick (shopDay formats a date).
    if (now - this.lastShopCheckAt >= 100 || now < this.lastShopCheckAt) {
      this.lastShopCheckAt = now;
      const today = shopDay(now);
      if (today !== this.state.shopDay) {
        this.state.shopDay = today;
        this.state.players.forEach((p) => p.shopBought.clear());
      }
    }

    // Machines run at 4 Hz with the time they banked: the same income, a fifth of the work and patches.
    const plotDt = Math.min(Math.max((now - this.lastPlotTickAt) / 1000, 0), 2);
    const plotsDue = this.tickNo++ % PLOT_TICK_EVERY === 0 || this.plotPassSoon;
    this.plotPassSoon = false;
    if (plotsDue) this.lastPlotTickAt = now;
    for (const plot of this.state.plots) {
      if (!plotsDue) break;
      if (!plot.ownerId && !plot.reserved) continue;
      let rt = this.plotRuntime.get(plot.index);
      if (!rt) this.plotRuntime.set(plot.index, (rt = createPlotRuntime()));
      const src = this.ownerSources(plot);
      if (src) {
        rt.power = src.power;
        rt.incomeMult = incomeMultiplier(src);
        rt.dropperSpeed = dropperSpeedMultiplier(src.emberItems);
      }
      const { autoCollectDue } = tickPlot(plot, rt, plotDt);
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

    if (now - this.lastPartySweepAt >= 1000) {
      this.lastPartySweepAt = now;
      this.sweepInvites(now);
    }

    if (now - this.lastSaveSweepAt >= SAVE_INTERVAL_MS) {
      this.lastSaveSweepAt = now;
      for (const sessionId of this.runtime.keys()) this.savePlayer(sessionId);
    }
  }

  /**
   * What sets the plot owner's income: live while online, from the held copy while the plot is held
   * for them, or null (the plot keeps its last known multiplier).
   */
  private ownerSources(plot: PlotState): (IncomeSources & { emberItems: string[] }) | null {
    const player = plot.ownerId ? this.state.players.get(plot.ownerId) : undefined;
    if (player) return { power: player.power, found: player.found, embersEarned: player.embersEarned, emberItems: [...player.emberItems] };
    const accountId = this.plots.reservedFor(plot.index);
    const d = accountId ? this.detached.get(accountId) : undefined;
    if (!d) return null;
    return { power: powerOf(new Map(Object.entries(d.dinos))), found: d.found, embersEarned: d.embersEarned, emberItems: d.emberItems };
  }

  /** Cash earned by income (collects, loot, theft, offline pay): pocket plus the lifetime stat. */
  private earn(player: PlayerState, amount: number): void {
    player.cash += amount;
    const rt = this.runtime.get(player.id);
    if (rt) rt.earned += amount;
  }

  private autoCollect(plot: PlotState, rt: PlotRuntime, now: number): void {
    const amount = plot.vault;
    const player = plot.ownerId ? this.state.players.get(plot.ownerId) : undefined;
    if (player) {
      this.earn(player, amount);
    } else {
      const accountId = this.plots.reservedFor(plot.index);
      const d = accountId ? this.detached.get(accountId) : undefined;
      if (!d) return;
      d.cash += amount;
      d.earned += amount;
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

  private buildSave(p: Detached, plotIndex: number, plot: PlotData | null): SaveData {
    const now = this.now();
    const power = powerOf(new Map(Object.entries(p.dinos)));
    const bestNetWorth = Math.max(p.bestNetWorth, netWorth(p.cash, plot?.vault ?? 0, plot?.owned ?? []));
    const stats: PlayerStats = { power, species: p.found.length, bestNetWorth, earned: p.earned };
    return {
      v: 5,
      savedAt: now,
      found: [...p.found],
      embers: p.embers,
      embersEarned: p.embersEarned,
      emberItems: [...p.emberItems],
      reforges: p.reforges,
      hat: p.hat,
      power,
      earned: p.earned,
      bestNetWorth,
      week: rollWeek(p.week, now, stats),
      squad: [...p.squad],
      islands: [...p.islands],
      weapon: p.weapon,
      bombs: p.bombs,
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
    const save = this.buildSave(snap, plot ? plot.index : -1, plot ? this.plotData(plot) : rt.pending);
    rt.bestNetWorth = save.bestNetWorth;
    rt.week = save.week;
    this.saveQueue.enqueue(rt.accountId, save);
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
      squad: [...player.squad],
      islands: [...player.islands],
      weapon: player.weapon as SaveData['weapon'],
      bombs: player.bombs,
      found: [...player.found],
      embers: player.embers,
      embersEarned: player.embersEarned,
      emberItems: [...player.emberItems],
      reforges: player.reforges,
      hat: player.hat,
      earned: rt.earned,
      bestNetWorth: rt.bestNetWorth,
      week: rt.week,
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
    this.syncServerTime(this.now()); // the newcomer's first state carries a fresh clock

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
    let save: SaveData | null = null;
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
      for (const id of base.squad) player.squad.push(id);
      for (const id of base.islands) player.islands.push(id);
      const ownedNow = restored >= 0 ? [...this.state.plots[restored]!.owned] : (pending?.owned ?? []);
      player.weapon = validWeapon(base.weapon, ownedNow);
      player.bombs = base.bombs;
      for (const id of base.found) player.found.push(id);
      player.embers = base.embers;
      player.embersEarned = base.embersEarned;
      for (const id of base.emberItems) player.emberItems.push(id);
      player.reforges = base.reforges;
      player.hat = base.hat;
    }
    player.power = powerOf(player.dinos);
    // Machines kept working while the player was away (only for a save loaded from the database:
    // a held plot was already running in memory).
    let offline: WelcomeBackMessage | null = null;
    if (!held && save && hasPlotData(save)) {
      const pay = offlinePay({
        owned: save.owned, power: player.power, found: save.found, embersEarned: save.embersEarned,
        emberItems: save.emberItems, savedAt: save.savedAt, now: this.now(),
      });
      if (pay.cash > 0) {
        player.cash += pay.cash;
        offline = { awayMs: pay.awayMs, countedMs: pay.countedMs, cash: pay.cash };
      }
    }
    player.region = 'volcano';
    player.maxHp = maxHp(0);
    player.hp = player.maxHp;
    this.refreshSquad(player);
    player.hp = player.maxHp;
    this.state.players.set(client.sessionId, player);

    this.runtime.set(client.sessionId, {
      accountId,
      motion: createMotion(spawn.x, spawn.y, spawn.z, rotY, this.now()),
      limiter: new RateLimiter(CLIENT_SEND_HZ * 2),
      actionLimiter: new RateLimiter(4),
      chatLimiter: new ChatLimiter(),
      lastSwingAt: 0,
      lastFullNoticeAt: 0,
      pending,
      readOnly,
      sinceFossil: base?.sinceFossil ?? 0,
      attackLimiter: new RateLimiter(20),
      target: '',
      lastAttackAt: 0,
      lastAttackCd: ATTACK_COOLDOWN_MS,
      lastBombAt: 0,
      lastBlockedNoticeAt: 0,
      bombLimiter: new RateLimiter(5),
      partyLimiter: new RateLimiter(5),
      boardLimiter: new RateLimiter(1),
      squadNext: new Map(),
      lastCombatAt: 0,
      koAt: 0,
      koBy: '',
      spawn: { x: spawn.x, z: spawn.z },
      lastBordersNoticeAt: 0,
      intruderAt: new Map(),
      earned: (base?.earned ?? 0) + (offline?.cash ?? 0),
      bestNetWorth: base?.bestNetWorth ?? 0,
      week: base?.week ?? { id: '', power: 0, species: 0, earned: 0 },
    });
    {
      const rt = this.runtime.get(client.sessionId)!;
      rt.week = rollWeek(rt.week, this.now(), { power: player.power, species: player.found.length, bestNetWorth: rt.bestNetWorth, earned: rt.earned });
    }
    if (held && restored >= 0) this.notify(client, 'plot_restored', false);
    else if (save && (loadedPlotData || pending || save.cash > 0 || Object.keys(save.mined).length > 0)) {
      this.notify(client, 'progress_loaded', false);
    }
    if (offline) {
      client.send(S2C.WELCOME_BACK, offline);
      // Bank the pay and the new savedAt now: a crash before the next sweep must not pay the same away-time twice.
      this.savePlayer(client.sessionId);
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
      const index = this.plots.release({ sessionId, accountId: rt.accountId }, this.now());
      // A held plot keeps producing; its owner's other progress waits here until they return or it expires.
      if (index >= 0) this.detached.set(rt.accountId, this.snapshotPlayer(player, rt));
    }
    this.plotPassSoon = true;
    this.leavePartyOnExit(sessionId, player?.name ?? '');
    this.state.players.delete(sessionId);
    this.runtime.delete(sessionId);
  }

  // -------------------------------------------------------------------------------------------
  // Parties and leaderboards
  // -------------------------------------------------------------------------------------------

  private syncParty(ids: Iterable<string>): void {
    for (const id of ids) {
      const p = this.state.players.get(id);
      if (p) p.party = this.parties.partyOf(id);
    }
  }

  private noticeTo(id: string, code: NoticeCode, error: boolean, text?: string): void {
    const c = this.clients.getById(id);
    if (c) this.notify(c, code, error, text);
  }

  /** Someone left their party (or the room): tell those who stay, and the leaver if still here. */
  private announceLeave(res: { remaining: string[]; disbanded: boolean }, leaverId: string, name: string, tellLeaver: boolean): void {
    for (const id of res.remaining) this.noticeTo(id, 'party_left', false, `${name} left the party.`);
    if (tellLeaver) this.noticeTo(leaverId, 'party_left', false, 'You left the party.');
    this.syncParty([leaverId, ...res.remaining]);
  }

  private leavePartyOnExit(sessionId: string, name: string): void {
    const res = this.parties.removePlayer(sessionId);
    if (res) this.announceLeave(res, sessionId, name, false);
  }

  /** Invites nobody answered lapse: the inviter hears about it. */
  private sweepInvites(now: number): void {
    for (const { from, to } of this.parties.sweep(now)) {
      const target = this.state.players.get(to);
      if (target && this.state.players.has(from)) this.noticeTo(from, 'party_expired', false, `Your invite to ${target.name} ran out.`);
    }
  }

  private handlePartyInvite(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const me = this.state.players.get(client.sessionId);
    if (!rt || !me || !rt.partyLimiter.allow(this.now())) return;
    const targetId = (message as { target?: unknown } | null)?.target;
    if (typeof targetId !== 'string' || targetId.length > 64) return;
    const target = this.state.players.get(targetId);
    if (!target) return;
    const res = this.parties.invite(me.id, target.id, this.now());
    if (!res.ok) {
      if (res.code === 'party_invite_failed') this.notify(client, res.code, true, `${target.name} is already in a party.`);
      else if (res.code === 'party_full') this.notify(client, res.code, true);
      return;
    }
    const invited: PartyInvitedMessage = { from: me.id, name: me.name, expiresInMs: res.expiresInMs };
    this.clients.getById(target.id)?.send(S2C.PARTY_INVITE, invited);
    this.notify(client, 'party_invite_sent', false, `Invite sent to ${target.name}.`);
  }

  private handlePartyRespond(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const me = this.state.players.get(client.sessionId);
    if (!rt || !me || !rt.partyLimiter.allow(this.now())) return;
    const m = message as Partial<PartyRespondMessage> | null;
    if (typeof m?.from !== 'string' || m.from.length > 64 || typeof m.accept !== 'boolean') return;
    const res = this.parties.respond(me.id, m.from, m.accept, this.now());
    switch (res.kind) {
      case 'ignore':
        return;
      case 'expired':
        this.notify(client, 'party_expired', true);
        return;
      case 'busy':
        this.notify(client, 'party_invite_failed', true, 'Leave your party first.');
        return;
      case 'declined':
        this.noticeTo(res.inviter, 'party_declined', false, `${me.name} said no thanks.`);
        return;
      case 'full':
        this.notify(client, 'party_full', true);
        this.noticeTo(res.inviter, 'party_full', true);
        return;
      case 'joined':
        this.syncParty(res.members);
        for (const id of res.members) {
          this.noticeTo(id, 'party_joined', false, id === me.id ? 'You joined the party.' : `${me.name} joined the party.`);
        }
        return;
    }
  }

  private handlePartyLeave(client: Client): void {
    const rt = this.runtime.get(client.sessionId);
    const me = this.state.players.get(client.sessionId);
    if (!rt || !me || !rt.partyLimiter.allow(this.now())) return;
    const res = this.parties.leave(me.id);
    if (res) this.announceLeave(res, me.id, me.name, true);
  }

  private handleLeaderboard(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    if (!rt || !rt.boardLimiter.allow(this.now())) return;
    const m = message as Partial<LeaderboardRequestMessage> | null;
    if (!isLeaderboardId(m?.board) || !isLeaderboardPeriod(m?.period)) return;
    const board = m.board;
    const period = m.period;
    const accountId = rt.accountId;
    const now = this.now();
    const source = this.leaderboardSource;
    const reply = (msg: LeaderboardMessage) => {
      if (this.clients.getById(client.sessionId)) client.send(S2C.LEADERBOARD, msg);
    };
    if (!source) {
      reply({ board, period, week: weekKey(now), entries: [], me: null });
      return;
    }
    void leaderboardCacheFor(source).get(board, period, accountId, now).then(reply);
  }

  private handleClaim(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player) return;
    if (!rt.actionLimiter.allow(this.now())) return;
    if (!this.onSurface(player)) return;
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
    if (player.ko) return;
    const now = this.now();
    const plot = player.plot >= 0 ? this.state.plots[player.plot] : undefined;
    const out = mineRock({
      region: player.region as RegionId,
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
    if (out.broke) this.rockRespawnAt[out.msg.rock] = now + rockRespawnMs(out.msg.rock);
    client.send(S2C.MINED, out.msg);
    if (out.broke) {
      const found = findFossil(player, rt, out.msg.ore, this.rand, fossilLuck([...player.emberItems]));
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
    if (!rt.actionLimiter.allow(this.now())) return null;
    if (!this.onSurface(player)) {
      this.notify(client, 'station_too_far', true);
      return null;
    }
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
    this.earn(ctx.player, amount);
    const msg: CollectedMessage = { amount, auto: false };
    client.send(S2C.COLLECTED, msg);
  }

  private handleBuy(client: Client, message: unknown): void {
    const rawId = (message as { id?: unknown } | null)?.id;
    if (typeof rawId !== 'string' || !UPGRADE_BY_ID.has(rawId)) return;
    const ctx = this.stationCheck(client, () => upgradeSlot(rawId));
    if (!ctx) return;
    const { player, plot } = ctx;
    const check = checkBuy(rawId, new Set(plot.owned), toRecord(player.mined), player.cash, [...player.islands]);
    if (!check.ok) {
      if (check.code !== 'ignore') this.notify(client, check.code, true);
      return;
    }
    player.cash -= UPGRADE_BY_ID.get(check.id)!.price;
    plot.owned.push(check.id);
    const msg: BoughtMessage = { plot: plot.index, id: check.id };
    this.broadcast(S2C.BOUGHT, msg);
    if (UPGRADE_BY_ID.get(check.id)?.borders) this.pushOutIntruders(plot.index);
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
    this.refreshSquad(player);
    const msg: DinoGainedMessage = { player: client.sessionId, id, level, how };
    this.broadcast(S2C.DINO_GAINED, msg);
    const name = DINO_BY_ID.get(id)?.name ?? id;
    this.noteFound(player, id);
    const verb = how === 'revived' ? 'revived' : 'bought';
    this.systemChat(`${player.name} ${verb} a ${name}!${level > 1 ? ` (level ${level})` : ''}`);
  }

  /** Adds a species to the Dino-dex; completing an island tells the player and the room. */
  private noteFound(player: PlayerState, species: string): void {
    const client = this.clients.getById(player.id);
    for (const island of addFound(player.found, species)) {
      if (client) this.notify(client, 'dex_island_complete', false, islandCompleteText(island));
      this.systemChat(islandCompleteChat(player.name, island));
    }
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
    if (!rt.actionLimiter.allow(this.now())) return;
    if (!this.onSurface(player)) {
      this.notify(client, 'station_too_far', true);
      return;
    }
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
    if (!rt.chatLimiter.allow(this.now())) {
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

  private notify(client: Client, code: NoticeCode, error: boolean, text?: string): void {
    const msg: NoticeMessage = { code, error, text: text ?? NOTICE_TEXT[code] };
    client.send(S2C.NOTICE, msg);
  }

  private handleMove(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player) return;
    const now = this.now();
    if (!rt.limiter.allow(now)) return; // over rate: drop silently
    if (player.ko) return;

    const region = player.region as RegionId;
    let borderHit = false;
    const result = applyMove(rt.motion, message, now, region, (x, z) => {
      if (region !== 'volcano') return false;
      borderHit = borderBlocks(x, z, player.plot, (i) => this.plotHasBorders(i));
      return borderHit;
    }, player.mount ? MOUNT_SPEED_MULT : 1);
    if (!result.ok) {
      const correction: CorrectPositionMessage = {
        x: rt.motion.x,
        y: rt.motion.y,
        z: rt.motion.z,
      };
      client.send(S2C.CORRECT_POSITION, correction);
      if (borderHit && now - rt.lastBordersNoticeAt >= 3000) {
        rt.lastBordersNoticeAt = now;
        this.notify(client, 'plot_has_borders', true);
      }
      return;
    }
    player.x = result.x;
    player.y = result.y;
    player.z = result.z;
    player.rotY = result.rotY;
    if (region === 'volcano') this.checkIntruder(player, rt, now);
  }

  private plotHasBorders(index: number): boolean {
    const plot = this.state.plots[index];
    return !!plot && hasBorders(plot.owned);
  }

  private onSurface(player: PlayerState): boolean {
    return player.region === 'volcano' && !player.ko;
  }

  /** Tells a plot's online owner that someone stepped onto their unprotected plot. */
  private checkIntruder(player: PlayerState, rt: PlayerRuntime, now: number): void {
    const index = plotAt(player.x, player.z);
    if (index < 0 || index === player.plot) return;
    const plot = this.state.plots[index];
    if (!plot || !plot.ownerId || hasBorders(plot.owned)) return;
    if (now - (rt.intruderAt.get(index) ?? 0) < INTRUDER_ALERT_MS && rt.intruderAt.has(index)) return;
    rt.intruderAt.set(index, now);
    const owner = this.clients.getById(plot.ownerId);
    if (owner) this.notify(owner, 'intruder', true, `${player.name} is on your plot!`);
  }

  /** Players standing on a plot that just got borders are moved to its spawn point. */
  private pushOutIntruders(plotIndex: number): void {
    const layout = plotLayout(plotIndex);
    this.state.players.forEach((p) => {
      if (p.region !== 'volcano' || p.plot === plotIndex || !isOnPlot(plotIndex, p.x, p.z)) return;
      this.placePlayer(p.id, 'volcano', layout.spawnX, layout.spawnZ);
    });
  }

  /** Moves a player (portal, respawn, push-out): state, motion and a TELEPORT message. */
  private placePlayer(sessionId: string, region: RegionId, x: number, z: number, via?: TeleportMessage['via']): void {
    const rt = this.runtime.get(sessionId);
    const player = this.state.players.get(sessionId);
    if (!rt || !player) return;
    const oldRegion = player.region;
    player.region = region;
    player.x = x;
    player.y = 0;
    player.z = z;
    rt.motion = createMotion(x, 0, z, player.rotY, this.now());
    if (region !== oldRegion) {
      rt.target = '';
      rt.squadNext.clear();
    }
    if (REGIONS[region].kind === 'mine') this.dismount(player, false);
    const msg: TeleportMessage = { region, x, y: 0, z };
    if (via) msg.via = via;
    this.clients.getById(sessionId)?.send(S2C.TELEPORT, msg);
  }

  // -------------------------------------------------------------------------------------------
  // Squads, portals, combat
  // -------------------------------------------------------------------------------------------

  /** Recomputes the squad (owned dinos only), its power and max HP after anything changed. */
  private refreshSquad(player: PlayerState): void {
    const squad = cleanSquad([...player.squad], (id) => (player.dinos.get(id) ?? 0) > 0);
    player.squad.clear();
    for (const id of squad) player.squad.push(id);
    player.squadPower = calcSquadPower(squad, toIdRecord(player.dinos));
    // Dinos that stay keep their attack timers; new ones start fresh (no attacking early by swapping).
    const srt = this.runtime.get(player.id);
    if (srt) for (const id of [...srt.squadNext.keys()]) if (!squad.includes(id)) srt.squadNext.delete(id);
    const newMax = maxHp(player.squadPower);
    if (!player.ko) player.hp = scaleHp(player.hp, player.maxHp, newMax);
    player.maxHp = newMax;
  }

  private handleSetSquad(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player) return;
    if (!rt.actionLimiter.allow(this.now())) return;
    if (REGIONS[player.region as RegionId]?.kind === 'mine') {
      this.notify(client, 'squad_in_mine', true);
      return;
    }
    const ids = (message as { ids?: unknown } | null)?.ids;
    const squad = cleanSquad(ids, (id) => (player.dinos.get(id) ?? 0) > 0);
    player.squad.clear();
    for (const id of squad) player.squad.push(id);
    this.refreshSquad(player);
    this.notify(client, 'squad_saved', false);
  }

  private handlePortal(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player) return;
    if (!rt.actionLimiter.allow(this.now())) return;
    const res = checkPortal(
      { region: player.region as RegionId, x: rt.motion.x, z: rt.motion.z, ko: player.ko },
      (message as { id?: unknown } | null)?.id,
    );
    if (!res.ok) {
      if (res.code !== 'ignore') this.notify(client, res.code, true);
      return;
    }
    if (res.portal.eruptionOnly && this.state.eruptionPhase !== 'open') {
      this.notify(client, 'crater_closed', true);
      return;
    }
    rt.target = '';
    this.placePlayer(client.sessionId, res.portal.to, res.portal.toX, res.portal.toZ, 'portal');
  }

  private handleTravel(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player) return;
    if (!rt.actionLimiter.allow(this.now())) return;
    const plan = planTravel(
      { region: player.region as RegionId, x: rt.motion.x, z: rt.motion.z, ko: player.ko, islands: [...player.islands], power: player.power, cash: player.cash },
      (message as Partial<TravelMessage> | null)?.island,
    );
    if (!plan.ok) {
      if (plan.code !== 'ignore') this.notify(client, plan.code, true, plan.text);
      return;
    }
    const name = ISLANDS[plan.to].name;
    if (plan.willUnlock) {
      player.cash -= plan.ticket;
      player.islands.push(plan.to);
      this.notify(client, 'island_unlocked', false, `Welcome to ${name}!`);
      this.systemChat(`${player.name} sailed to ${name} for the first time!`);
    }
    const from = player.region as RegionId;
    this.placePlayer(client.sessionId, plan.region, plan.x, plan.z, 'boat');
    if (plan.willUnlock) this.savePlayer(client.sessionId);
    this.sailPartyAlong(player, from, plan.to);
  }

  /** Party members standing at the same dock who can sail without buying a ticket go along. */
  private sailPartyAlong(leader: PlayerState, from: RegionId, to: IslandId): void {
    for (const id of this.parties.membersOf(leader.id)) {
      if (id === leader.id) continue;
      const m = this.state.players.get(id);
      const mrt = this.runtime.get(id);
      if (!m || !mrt || m.ko || m.region !== from) continue;
      const plan = planTravel(
        { region: from, x: mrt.motion.x, z: mrt.motion.z, ko: m.ko, islands: [...m.islands], power: m.power, cash: m.cash },
        to,
      );
      if (!plan.ok || plan.willUnlock) continue;
      this.placePlayer(id, plan.region, plan.x, plan.z, 'boat');
      this.noticeTo(id, 'party_sailed', false, `You sailed with ${leader.name}.`);
    }
  }

  private combatant(p: PlayerState) {
    return { id: p.id, region: p.region as RegionId, x: p.x, z: p.z, ko: p.ko, party: p.party };
  }

  /** Resolves a target id to a live mob or player this attacker may hit right now (range not checked). */
  private resolveTarget(attacker: PlayerState, id: string): { mob: Mob } | { player: PlayerState } | { refused: 'attack_no_pvp' | 'attack_party' } | null {
    const mob = this.mobs.get(id);
    if (mob) return canHitMob(this.combatant(attacker), { region: mob.region, alive: mob.alive }) ? { mob } : null;
    const other = this.state.players.get(id);
    if (!other) return null;
    const ok = canHitPlayer(this.combatant(attacker), this.combatant(other), (i) => this.plotHasBorders(i));
    if (ok.ok) return { player: other };
    return ok.code === 'attack_no_pvp' || ok.code === 'attack_party' ? { refused: ok.code } : null;
  }

  private handleAttack(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player || player.ko) return;
    const now = this.now();
    if (!rt.attackLimiter.allow(now)) return;
    const id = (message as Partial<AttackMessage> | null)?.target;
    if (typeof id !== 'string' || id.length > 64) return;
    if (!attackReady(now, rt.lastAttackAt, rt.lastAttackCd)) return;
    const found = this.resolveTarget(player, id);
    if (!found) return;
    rt.lastAttackAt = now;
    const plot = player.plot >= 0 ? this.state.plots[player.plot] : undefined;
    const owned = plot ? [...plot.owned] : [];
    const weapon = validWeapon(player.weapon, owned);
    if (weapon !== player.weapon) player.weapon = weapon;
    rt.lastAttackCd = WEAPONS[weapon].cooldownMs;
    if ('refused' in found) {
      this.notify(client, found.refused, true);
      return;
    }
    const tx = 'mob' in found ? found.mob.x : found.player.x;
    const tz = 'mob' in found ? found.mob.z : found.player.z;
    const radius = 'mob' in found ? found.mob.def.radius : PLAYER_RADIUS;
    if (!inWeaponRange(weapon, Math.hypot(player.x - tx, player.z - tz), radius)) {
      this.notify(client, 'attack_too_far', true);
      return;
    }
    if (WEAPONS[weapon].ranged && !lineOfSight(player.region as RegionId, player.x, player.z, tx, tz)) {
      if (now - rt.lastBlockedNoticeAt >= 1500) {
        rt.lastBlockedNoticeAt = now;
        this.notify(client, 'target_blocked', true);
      }
      return;
    }
    rt.lastCombatAt = now;
    rt.target = id;
    const damage = weaponHitDamage(weapon, pickaxeDamage(owned), player.squadPower);
    this.strike(player, found, damage, 'player', undefined, now, weapon);
    if ('mob' in found && WEAPONS[weapon].knockback > 0) {
      if (knockBackMob(found.mob, player.x, player.z, WEAPONS[weapon].knockback, WEAPONS[weapon].stunMs, now)) this.syncMob(found.mob);
    }
  }

  /** Lands damage from a player (pickaxe or squad) on a mob or another player. */
  private strike(
    attacker: PlayerState,
    target: { mob: Mob } | { player: PlayerState },
    damage: number,
    kind: 'player' | 'squad' | 'bomb',
    dino: string | undefined,
    now: number,
    weapon?: WeaponId,
  ): void {
    if ('mob' in target) {
      const mob = target.mob;
      const killed = damageMob(mob, damage, attacker.id, now);
      this.syncMob(mob);
      this.sendHit({ attacker: attacker.id, target: mob.id, damage, kind, dino, weapon, hp: mob.hp, killed });
      if (killed) this.mobKilled(mob, attacker);
      return;
    }
    const victim = target.player;
    const vrt = this.runtime.get(victim.id);
    const res = applyDamage(victim.hp, damage);
    victim.hp = res.hp;
    if (vrt) {
      vrt.lastCombatAt = now;
      // Their squad fights back.
      if (!res.killed) vrt.target = attacker.id;
    }
    this.sendHit({ attacker: attacker.id, target: victim.id, damage, kind, dino, weapon, hp: res.hp, killed: res.killed });
    if (res.killed) this.knockOut(victim, attacker, attacker.id, now);
  }

  private sendHit(h: { attacker: string; target: string; damage: number; kind: HitMessage['kind']; dino?: string | undefined; weapon?: WeaponId | undefined; hp: number; killed: boolean }): void {
    const msg: HitMessage = { attacker: h.attacker, target: h.target, damage: h.damage, kind: h.kind, hp: Math.round(h.hp * 10) / 10, killed: h.killed };
    if (h.dino) msg.dino = h.dino;
    if (h.weapon) msg.weapon = h.weapon;
    this.broadcast(S2C.HIT, msg);
  }

  private syncMob(mob: Mob): void {
    const ms = this.state.mobs.get(mob.id);
    if (!ms) return;
    ms.x = mob.x;
    ms.z = mob.z;
    ms.rotY = Math.round(mob.rotY * 100) / 100;
    ms.hp = mob.hp;
    ms.maxHp = mob.maxHp;
    ms.species = mob.species;
    ms.alive = mob.alive;
    ms.target = mob.target;
  }

  private mobKilled(mob: Mob, killer: PlayerState): void {
    const def = mob.def;
    const rt0 = this.runtime.get(killer.id);
    if (rt0 && rt0.target === mob.id) rt0.target = '';
    if (isWild(mob)) {
      this.wildTamed(mob, killer);
      return;
    }
    const sharers = this.shareMembers(killer, mob);
    const cash = splitCash(def.cash, sharers.length);
    for (const p of sharers) {
      this.earn(p, cash);
      const c = this.clients.getById(p.id);
      const loot: MobLootMessage = { mob: mob.id, cash };
      c?.send(S2C.MOB_LOOT, loot);
      if (this.rand() < def.fossilChance) {
        const found = mobFossil(p, def.fossilOdds, this.rand);
        c?.send(S2C.FOSSIL_FOUND, found);
      }
    }
    if (def.boss) this.systemChat(`${killer.name} defeated the ${def.name}!`);
  }

  /** The killer's party members (the killer always) who are up, in the mob's region and within share range. */
  private shareMembers(killer: PlayerState, mob: Mob): PlayerState[] {
    const out: PlayerState[] = [killer];
    for (const id of this.parties.membersOf(killer.id)) {
      if (id === killer.id) continue;
      const p = this.state.players.get(id);
      if (p && !p.ko && p.region === mob.region && Math.hypot(p.x - mob.x, p.z - mob.z) <= PARTY_SHARE_RANGE) out.push(p);
    }
    return out;
  }

  /**
   * A wild dino was beaten: it joins the party (or solo player) that did the most damage. Every
   * member nearby tames a copy; the top damager's copy is the wild model itself (no cash, no fossil roll).
   */
  private wildTamed(mob: Mob, killer: PlayerState): void {
    const pool = tamingPool(mob.damageBy, killer.id, (id) => this.parties.partyOf(id));
    mob.damageBy.clear();
    const top = pool ? this.state.players.get(pool.topDamager) : undefined;
    if (!pool || !top) return;
    const tamers = this.shareMembers(top, mob);
    for (const t of tamers) this.tameFor(t, mob, t.id === top.id);
  }

  private tameFor(tamer: PlayerState, mob: Mob, wild: boolean): void {
    const res = applyTame(tamer, mob.species);
    const name = DINO_BY_ID.get(mob.species)?.name ?? 'dino';
    const client = this.clients.getById(tamer.id);
    this.noteFound(tamer, mob.species);
    tamer.power = powerOf(tamer.dinos);
    this.refreshSquad(tamer);
    const msg: DinoGainedMessage = { player: tamer.id, id: mob.species, level: res.kind === 'tamed' ? res.level : DINO_MAX_LEVEL, how: 'tamed' };
    if (wild) msg.wild = mob.id;
    if (res.kind === 'maxed') {
      msg.dust = res.dust;
      if (client) this.notify(client, 'tamed_maxed', false, `You tamed a wild ${name}, but it's already at top level. You got ${res.dust} bone dust instead.`);
    } else {
      if (client) this.notify(client, 'tamed', false, `You tamed a wild ${name}! It's waiting on your plot.`);
      const rarity = DINO_BY_ID.get(mob.species)?.rarity;
      if (rarity && RARITY_RANK.indexOf(rarity) >= RARITY_RANK.indexOf('epic')) {
        this.systemChat(`${tamer.name} tamed a wild ${rarity[0]!.toUpperCase()}${rarity.slice(1)} ${name}!`);
      }
    }
    this.broadcast(S2C.DINO_GAINED, msg);
    this.savePlayer(tamer.id);
  }

  /** A player ran out of HP: ore, dino theft, KNOCKOUT broadcast, respawn timer. */
  private knockOut(victim: PlayerState, killer: PlayerState | null, byId: string, now: number): void {
    const vrt = this.runtime.get(victim.id);
    if (!vrt || victim.ko) return;
    victim.ko = true;
    victim.hp = 0;
    this.dismount(victim, false);
    vrt.koAt = now;
    vrt.target = '';
    vrt.squadNext.clear();
    vrt.koBy = killer ? killer.name : (this.mobs.get(byId)?.def.name ?? 'A monster');
    const krt = killer ? this.runtime.get(killer.id) : undefined;
    if (krt) krt.target = '';

    const room = killer ? Math.max(0, capacityOf(this.plotOwned(killer)) - totalOf(killer.carried)) : 0;
    // Wild dinos on a surface don't steal: keep your ore. Mines (and PvP) take it as before.
    const keepOre = !killer && REGIONS[victim.region as RegionId].kind === 'surface';
    const lostOre = keepOre ? 0 : transferOre(victim.carried, killer ? killer.carried : null, room);

    const msg: KnockoutMessage = { victim: victim.id, by: byId, lostOre };
    // Only a player hit gets here (canHitPlayer already required a PvP context); the 3x rule decides theft.
    if (killer && theftAllowed(killer.squadPower, victim.squadPower, victim.squad.length)) {
      const squad = [...victim.squad];
      const theft = stealDino(victim.dinos, squad, killer.dinos, this.rand);
      if (theft) {
        victim.squad.clear();
        for (const id of squad) victim.squad.push(id);
        if (theft.dust > 0) killer.boneDust += theft.dust;
        victim.power = powerOf(victim.dinos);
        killer.power = powerOf(killer.dinos);
        this.refreshSquad(victim);
        this.refreshSquad(killer);
        this.noteFound(killer, theft.id);
        if (victim.mount === theft.id) this.dismount(victim, true);
        msg.stolenDino = theft.id;
        const name = DINO_BY_ID.get(theft.id)?.name ?? theft.id;
        const vc = this.clients.getById(victim.id);
        if (vc) this.notify(vc, 'dino_stolen', true, `${killer.name} took your ${name}!`);
        const kc = this.clients.getById(killer.id);
        if (kc) this.notify(kc, 'dino_won', false, `You won ${victim.name}'s ${name}!`);
        this.systemChat(`${killer.name} took ${victim.name}'s ${name}!`);
      }
    }
    this.broadcast(S2C.KNOCKOUT, msg);
  }

  private plotOwned(p: PlayerState): string[] {
    const plot = p.plot >= 0 ? this.state.plots[p.plot] : undefined;
    return plot ? [...plot.owned] : [];
  }

  /**
   * Per-tick combat: mobs, squad attacks, respawns and regeneration.
   *
   * Mobs only run in regions that have a player (knocked out ones count: they respawn there). When
   * the last player leaves a region its mobs go to sleep: every live mob is put back at its spot at
   * full health with no target (as if it had walked home and healed), dead ones keep their respawn
   * clock, and nothing moves or attacks until someone arrives. The first tick after a wake-up runs
   * the normal AI, so overdue respawns happen then.
   */
  private tickCombat(now: number, dt: number): void {
    const targets = this.targetPool;
    const counts = this.regionCounts;
    counts.clear();
    let n = 0;
    this.state.players.forEach((p) => {
      let t = targets[n];
      if (!t) targets[n] = t = { id: '', region: 'volcano', x: 0, z: 0, ko: false };
      t.id = p.id;
      t.region = p.region as RegionId;
      t.x = p.x;
      t.z = p.z;
      t.ko = p.ko;
      n++;
      counts.set(t.region, (counts.get(t.region) ?? 0) + 1);
    });
    targets.length = n;
    for (const [region, mobs] of this.mobsByRegion) {
      if (!counts.has(region)) {
        if (this.awakeRegions.delete(region)) this.sleepRegion(mobs);
        continue;
      }
      this.awakeRegions.add(region);
      for (const mob of mobs) {
        const events = tickMob(mob, targets, now, dt, this.rand);
        for (const ev of events) {
          if (ev.kind !== 'attack') continue;
          const victim = this.state.players.get(ev.target);
          if (!victim || victim.ko) continue;
          const vrt = this.runtime.get(victim.id);
          const res = applyDamage(victim.hp, ev.damage);
          victim.hp = res.hp;
          if (vrt) vrt.lastCombatAt = now;
          this.sendHit({ attacker: mob.id, target: victim.id, damage: ev.damage, kind: 'mob', hp: res.hp, killed: res.killed });
          if (res.killed) this.knockOut(victim, null, mob.id, now);
        }
        this.syncMob(mob);
      }
    }

    this.runtime.forEach((rt, sessionId) => {
      const player = this.state.players.get(sessionId);
      if (!player) return;
      if (player.ko) {
        if (now - rt.koAt >= RESPAWN_MS) this.respawn(player, rt, now);
        return;
      }
      player.hp = regenHp(player.hp, player.maxHp, rt.lastCombatAt, now, dt);
      this.squadAttack(player, rt, now);
    });
  }

  /** A region emptied: its live mobs return home at full health, forgetting who hit them. */
  private sleepRegion(mobs: readonly Mob[]): void {
    for (const mob of mobs) {
      if (!mob.alive) continue;
      mob.x = mob.homeX;
      mob.z = mob.homeZ;
      mob.hp = mob.maxHp;
      mob.target = '';
      mob.returning = false;
      mob.damageBy.clear();
      mob.wanderX = mob.homeX;
      mob.wanderZ = mob.homeZ;
      this.syncMob(mob);
    }
  }

  private squadAttack(player: PlayerState, rt: PlayerRuntime, now: number): void {
    if (player.squad.length === 0) return;
    const dist = (t: { x: number; z: number }) => Math.hypot(player.x - t.x, player.z - t.z);
    let target: { mob: Mob } | { player: PlayerState } | null = null;
    if (rt.target) {
      const found = this.resolveTarget(player, rt.target);
      if (found && !('refused' in found) && dist('mob' in found ? found.mob : found.player) <= SQUAD_RANGE) target = found;
      else rt.target = '';
    }
    if (!target) {
      let best = Infinity;
      for (const mob of this.mobsByRegion.get(player.region as RegionId) ?? []) {
        if (mob.target !== player.id || !canHitMob(this.combatant(player), { region: mob.region, alive: mob.alive })) continue;
        const d = dist(mob);
        if (d <= SQUAD_RANGE && d < best) {
          best = d;
          target = { mob };
        }
      }
      if (target) rt.target = target.mob.id;
    }
    if (!target) return;
    rt.lastCombatAt = now;
    // Each dino strikes on its own timer; a new dino waits a little (staggered by slot) before its first hit.
    for (let slot = 0; slot < player.squad.length; slot++) {
      const dino = player.squad[slot]!;
      let next = rt.squadNext.get(dino);
      if (next === undefined) {
        next = now + SQUAD_FIRST_HIT_MS + slot * SQUAD_STAGGER_MS;
        rt.squadNext.set(dino, next);
      }
      if (now < next) continue;
      const ms = squadAttackMs(dino);
      rt.squadNext.set(dino, (now - next > ms ? now : next) + ms);
      this.strike(player, target, squadHitDamage(dino, player.dinos.get(dino) ?? 1), 'squad', dino, now);
      // The target fell (or the owner got knocked out): the rest wait for the next one.
      if ('mob' in target ? !target.mob.alive : target.player.ko) break;
    }
  }

  private respawn(player: PlayerState, rt: PlayerRuntime, now: number): void {
    player.ko = false;
    player.hp = player.maxHp;
    rt.lastCombatAt = now;
    const region = player.region as RegionId;
    const def = REGIONS[region];
    let x: number;
    let z: number;
    let to: RegionId = region;
    if (def.kind === 'mine') {
      x = def.spawn.x;
      z = def.spawn.z;
    } else if (def.island !== 'volcano') {
      x = ISLANDS[def.island].arrive.x;
      z = ISLANDS[def.island].arrive.z;
    } else {
      to = 'volcano';
      const plot = player.plot >= 0 ? plotLayout(player.plot) : null;
      x = plot ? plot.spawnX : rt.spawn.x;
      z = plot ? plot.spawnZ : rt.spawn.z;
    }
    this.placePlayer(player.id, to, x, z, 'respawn');
    const client = this.clients.getById(player.id);
    if (client) this.notify(client, 'knocked_out', true, `${rt.koBy} knocked you out! You are back on your feet.`);
  }

  // -------------------------------------------------------------------------------------------
  // Weapons, lava bombs, riding
  // -------------------------------------------------------------------------------------------

  private handleEquip(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player || !rt.actionLimiter.allow(this.now())) return;
    const res = checkEquip((message as { weapon?: unknown } | null)?.weapon, this.plotOwned(player));
    if (!res.ok) {
      if (res.code !== 'ignore') this.notify(client, res.code, true);
      return;
    }
    player.weapon = res.weapon;
    this.notify(client, 'weapon_equipped', false, `${WEAPONS[res.weapon].name} ready.`);
    this.savePlayer(client.sessionId);
  }

  private handleBuyBombs(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player || !rt.actionLimiter.allow(this.now())) return;
    if (!this.onSurface(player)) {
      this.notify(client, 'station_too_far', true);
      return;
    }
    const res = checkBuyBombs({
      count: (message as { count?: unknown } | null)?.count,
      owned: this.plotOwned(player),
      bombs: player.bombs,
      cash: player.cash,
      x: rt.motion.x,
      z: rt.motion.z,
      plot: player.plot,
    });
    if (!res.ok) {
      if (res.code !== 'ignore') this.notify(client, res.code, true);
      return;
    }
    player.cash -= res.cost;
    player.bombs += res.n;
    this.notify(client, 'bombs_bought', false, `Forged ${res.n} lava bomb${res.n === 1 ? '' : 's'} (${BOMB_PRICE.toLocaleString('en-US')} each).`);
    this.savePlayer(client.sessionId);
  }

  private handleThrowBomb(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player || player.ko) return;
    const now = this.now();
    if (!rt.bombLimiter.allow(now)) return;
    const m = (message ?? {}) as { x?: unknown; z?: unknown };
    const res = checkThrow({
      x: m.x, z: m.z, region: player.region as RegionId, px: player.x, pz: player.z,
      ko: player.ko, bombs: player.bombs, now, lastBombAt: rt.lastBombAt,
    });
    if (!res.ok) {
      if (res.code !== 'ignore') this.notify(client, res.code, true);
      return;
    }
    rt.lastBombAt = now;
    rt.lastCombatAt = now;
    player.bombs -= 1;
    const region = player.region as RegionId;
    const bomb: BombMessage = { thrower: player.id, region, x: res.x, z: res.z };
    this.broadcast(S2C.BOMB, bomb);
    const damage = bombDamage(pickaxeDamage(this.plotOwned(player)), player.squadPower);
    for (const mob of [...this.mobs.values()]) {
      if (mob.region !== region || !mob.alive || !inBlast(res.x, res.z, mob.x, mob.z, mob.def.radius)) continue;
      this.strike(player, { mob }, damage, 'bomb', undefined, now);
    }
    for (const other of [...this.state.players.values()]) {
      if (other.id === player.id || other.ko || other.region !== region) continue;
      if (!inBlast(res.x, res.z, other.x, other.z, PLAYER_BLAST_RADIUS)) continue;
      if (!canHitPlayer(this.combatant(player), this.combatant(other), (i) => this.plotHasBorders(i)).ok) continue;
      this.strike(player, { player: other }, damage, 'bomb', undefined, now);
    }
  }

  private handleMount(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player || !rt.actionLimiter.allow(this.now())) return;
    const id = (message as { id?: unknown } | null)?.id;
    if (id === '') {
      if (player.mount) this.dismount(player, true);
      return;
    }
    const surface = REGIONS[player.region as RegionId].kind === 'surface' && !player.ko;
    const res = checkMount(id, typeof id === 'string' ? (player.dinos.get(id) ?? 0) : 0, hasSaddles(this.plotOwned(player)), surface);
    if (!res.ok) {
      if (res.code !== 'ignore') this.notify(client, res.code, true);
      return;
    }
    player.mount = res.id;
    this.notify(client, 'mounted', false, `You hopped on your ${DINO_BY_ID.get(res.id)?.name ?? 'dino'}!`);
  }

  /** Gets a player off their dino; `tell` sends them the notice. */
  private dismount(player: PlayerState, tell: boolean): void {
    if (!player.mount) return;
    player.mount = '';
    const client = tell ? this.clients.getById(player.id) : undefined;
    if (client) this.notify(client, 'dismounted', false);
  }

  // -------------------------------------------------------------------------------------------
  // Eruptions, Reforge, Embers, hats
  // -------------------------------------------------------------------------------------------

  /** Follows the eruption clock: sets the synced fields and, on a phase change, runs its effects. */
  private updateEruption(silent: boolean): void {
    const st = eruptionNow(this.now(), this.eruptionOffsetMs);
    const serverTime = this.now() - this.startedAt;
    this.state.eruptionCycle = st.cycle;
    const endsAt = serverTime + st.endsInMs;
    if (Math.abs(endsAt - this.state.eruptionEndsAt) >= 1) {
      this.state.eruptionEndsAt = endsAt;
      this.syncServerTime(this.now()); // the clock and the end time must reach clients together
    }
    const prev = this.state.eruptionPhase as EruptionPhase;
    if (st.phase === prev) return;
    this.state.eruptionPhase = st.phase;
    if (silent) return;
    for (const action of eruptionActions(prev, st.phase)) {
      if (action === 'seal') {
        this.sealCrater();
        this.systemChat(ERUPTION_CHAT.seal);
      } else if (action === 'warn') {
        this.systemChat(ERUPTION_CHAT.warn);
      } else {
        this.state.rocks.forEach((rock, i) => {
          if (!isCraterRock(i)) return;
          rock.hp = ORES[rock.ore as OreId].rockHp;
          rock.alive = true;
          this.rockRespawnAt[i] = 0;
        });
        this.systemChat(ERUPTION_CHAT.open);
      }
    }
  }

  /** The crater closes: everyone inside (knocked out too) lands in the Volcano Mine, keeping their ore. */
  private sealCrater(): void {
    for (const p of [...this.state.players.values()]) {
      if (p.region !== 'crater') continue;
      this.placePlayer(p.id, 'volcano_mine', CRATER_EXIT.x, CRATER_EXIT.z, 'portal');
      const client = this.clients.getById(p.id);
      if (client) this.notify(client, 'crater_sealed', false);
    }
  }

  /** Jumps the eruption clock so `phase` begins now and applies it at once (tests, playtest servers). */
  forceEruption(phase: EruptionPhase): void {
    this.eruptionOffsetMs = eruptionOffsetFor(phase, this.now());
    this.updateEruption(false);
  }

  private handleReforge(client: Client): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player || !rt.actionLimiter.allow(this.now())) return;
    const plot = player.plot >= 0 ? this.state.plots[player.plot] : undefined;
    const owned = plot ? [...plot.owned] : [];
    const check = checkReforge({ region: player.region as RegionId, ko: player.ko, plot: player.plot, owned, x: rt.motion.x, z: rt.motion.z });
    if (!check.ok) {
      this.notify(client, check.code, true);
      return;
    }
    if (!plot) return;
    const plan = planReforge({
      cash: player.cash, vault: plot.vault, owned, mined: toRecord(player.mined),
      emberItems: [...player.emberItems], bestNetWorth: rt.bestNetWorth,
    });
    rt.bestNetWorth = plan.bestNetWorth;
    player.embers += plan.gained;
    player.embersEarned += plan.gained;
    player.reforges += 1;
    plot.owned.clear();
    for (const id of plan.owned) plot.owned.push(id);
    plot.vault = 0;
    plot.furnace.clear();
    this.plotRuntime.delete(plot.index);
    player.carried.clear();
    player.cash = plan.cash;
    fillMap(player.mined, plan.mined);
    player.weapon = validWeapon(player.weapon, plan.owned);
    this.dismount(player, false);
    const msg: ReforgedMessage = { player: player.id, embers: plan.gained, embersEarned: player.embersEarned, reforges: player.reforges };
    this.broadcast(S2C.REFORGED, msg);
    this.notify(client, 'reforged', false, `Reforged! +${plan.gained} Embers. Your forge starts over, faster than before.`);
    this.systemChat(`${player.name} reforged the Grand Forge and earned ${plan.gained} Embers!`);
    this.savePlayer(client.sessionId);
  }

  private handleBuyEmber(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player || !rt.actionLimiter.allow(this.now())) return;
    const res = checkEmberBuy((message as Partial<EmberItemMessage> | null)?.id, [...player.emberItems], player.embers);
    if (!res.ok) {
      if (res.code !== 'ignore') this.notify(client, res.code, true);
      return;
    }
    player.embers -= res.price;
    player.emberItems.push(res.id);
    this.notify(client, 'ember_bought', false, `${res.name} is yours, forever.`);
    this.savePlayer(client.sessionId);
  }

  private handleSetHat(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player || !rt.actionLimiter.allow(this.now())) return;
    const res = checkSetHat((message as Partial<SetHatMessage> | null)?.id, player.found, [...player.emberItems]);
    if (!res.ok) {
      if (res.code !== 'ignore') this.notify(client, res.code, true, res.text);
      return;
    }
    player.hat = res.id;
    this.notify(client, 'hat_set', false, res.id ? `Now wearing the ${res.name}.` : 'Back to the plain cap.');
    this.savePlayer(client.sessionId);
  }

  private handleStealVault(client: Client, message: unknown): void {
    const rt = this.runtime.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!rt || !player) return;
    const now = this.now();
    if (!rt.actionLimiter.allow(now)) return;
    const res = checkVaultSteal({
      region: player.region as RegionId,
      ko: player.ko,
      x: rt.motion.x,
      z: rt.motion.z,
      thiefPlot: player.plot,
      plot: (message as { plot?: unknown } | null)?.plot,
      hasOwner: (i) => !!this.state.plots[i]?.ownerId || !!this.plots.reservedFor(i),
      owned: (i) => this.state.plots[i]?.owned ?? [],
      vault: (i) => this.state.plots[i]?.vault ?? 0,
      lastStolenAt: (i) => this.vaultStolenAt.get(i) ?? 0,
      now,
    });
    if (!res.ok) {
      if (res.code !== 'ignore') this.notify(client, res.code, true);
      return;
    }
    const plot = this.state.plots[res.plot]!;
    plot.vault -= res.amount;
    this.earn(player, res.amount);
    this.vaultStolenAt.set(res.plot, now);
    const stolen: VaultStolenMessage = { plot: res.plot, thief: client.sessionId, amount: res.amount };
    this.broadcast(S2C.VAULT_STOLEN, stolen);
    const owner = plot.ownerId ? this.clients.getById(plot.ownerId) : undefined;
    if (owner) this.notify(owner, 'vault_stolen_from_you', true, `${player.name} stole ${Math.floor(res.amount)} from your vault! Buy Plot Borders to be safe.`);
    this.systemChat(`${player.name} stole from ${plot.ownerName || 'someone'}'s vault!`);
  }
}
