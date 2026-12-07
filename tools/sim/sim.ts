/**
 * The simulated player. One instance plays one save from a fresh account: sessions on a daily
 * schedule, offline earnings in between, and inside a session a loop of "visit the plot (deposit,
 * collect, Fossil Lab, buy) → go on a trip (mine, fight, tame) → come back".
 *
 * Real rules are imported wherever they are pure: shared/ for every number and formula, and the
 * server's own systems for the plot tick (tickPlot: droppers, furnace queue, auto-collector),
 * deposits, fossil rolls, revive/craft, the dino shop, taming, offline pay and Reforge.
 * Everything that needs a room (movement, fights, other players) is approximated here; see the
 * APPROXIMATION notes in world.ts, combat.ts and below.
 */
import {
  CRATER_ROCK_RESPAWN_MS,
  DISCOVER_COUNT,
  DINO_BY_ID,
  DINO_MAX_LEVEL,
  EMBER_ITEM_BY_ID,
  EMBER_SCALE,
  ERUPTION_INTERVAL_MS,
  ERUPTION_OPEN_MS,
  ISLANDS,
  MOBS,
  MOB_SPAWNS,
  OFFLINE_MAX_MS,
  OFFLINE_MIN_MS,
  OFFLINE_RATE,
  ORES,
  PLOT_RESERVE_MS,
  POWER_INCOME_CAP,
  POWER_INCOME_PER_POINT,
  REGEN_DELAY_MS,
  REGEN_PER_S,
  REGIONS,
  RESPAWN_MS,
  ROCK_COUNT,
  SQUAD_SIZE,
  TAME_MAXED_DUST_PIECES,
  UPGRADES,
  UPGRADE_BY_ID,
  WILD_RESPAWN_MS,
  WILD_SPAWNS,
  backpackCapacity,
  buyRefusal,
  canRide,
  dinoPower,
  dropperSpeedMultiplier,
  dustForPiece,
  dustPrice,
  emberRefusal,
  fossilLuck,
  hasAutoCollect,
  hasGrandForge,
  hasSaddles,
  incomeMultiplier,
  ingotValue,
  isDiscovered,
  islandUnlocked,
  machineIncomePerSecond,
  netWorth,
  pickaxeDamage,
  pickaxeTier,
  piecesNeeded,
  powerIncomeMultiplier,
  rockLayout,
  rockRespawnMs,
  rollWildSpecies,
  shopDay,
  shopFor,
  shopPrice,
  totalPower,
  valueMultiplier,
  wildDinoDef,
  type IslandId,
  type MobDef,
  type OreId,
  type Rarity,
  type UpgradeDef,
  seededRandom,
} from '@qztycoon/shared';
import { createPlotRuntime, depositOre, tickPlot, totalOf, type PlotRuntime } from '../../server/src/systems/economy.js';
import { buyDino, craftPiece, findFossil, mobFossil, reviveDino } from '../../server/src/systems/dinos.js';
import { applyTame } from '../../server/src/systems/wild.js';
import { offlinePay, planReforge } from '../../server/src/systems/endgame.js';
import { combatStats, fight, RISK, safeFight, type CombatStats, type FightResult } from './combat.js';
import {
  TIMING,
  estimateArea,
  initEstimates,
  mobFossilPower,
  plotIncome,
  powerPerDust,
  rockAccessible,
  rockFossilPower,
  walkSpeed,
  type AreaEstimate,
  type Tools,
} from './estimate.js';
import { applyKnobs, type Knobs } from './knobs.js';
import {
  APPROACH,
  AREA_IDS,
  AREA_NAMES,
  CRATER_ROCKS,
  POINTS,
  buildAreas,
  homePoint,
  rockPt,
  walkDist,
  wildPt,
  type AreaDef,
  type AreaId,
  type Pt,
} from './world.js';

/** Day 1 00:00 of the simulated week (UTC; the eruption clock and the daily dino shop use real dates). */
export const EPOCH_MS = Date.UTC(2026, 11, 7);
const DAY_S = 86_400;

// ---------------------------------------------------------------------------------------------
// Player policy (ASSUMPTIONS, see README)
// ---------------------------------------------------------------------------------------------

export const POLICY = {
  /** Power's worth for income: what +1 power adds per second (POWER_INCOME_PER_POINT), over this many seconds of play. */
  powerIncomeHorizon: 3600,
  /** While the next island's power gate isn't met, reaching it is worth this many seconds of income. */
  gateHorizon: 1800,
  /** ...but one power point is never worth more than this many seconds of income. */
  maxPowerValue: 120,
  /**
   * Power is always worth at least this many seconds of income per point (a stronger squad, the
   * leaderboard), also once the income bonus is capped and every island is open.
   */
  powerFloor: 0.05,
  /** A species never owned before (Dino-dex) is worth this many seconds of income on top of its power. */
  newSpecies: 120,
  /**
   * Discovering an ore (mining DISCOVER_COUNT by hand) that an upgrade needs, when everything else
   * about that upgrade is in place and it costs at most `discoverWithin` seconds of income (or the
   * cash in hand), is worth this many seconds of income.
   */
  discoverBonus: 300,
  discoverWithin: 1800,
  /** Comfort items (borders, auto-collector, weapons, saddles) are bought once they cost at most this many seconds of income... */
  utilitySeconds: 120,
  /** ...and at most this share of cash. Same cash cap for dino shop purchases. */
  cashShare: 0.5,
  /** Ember shop: buy in this order, skipping what can't be afforded: income first (hats are cosmetic and skipped). */
  emberOrder: ['ember_anvil', 'ember_bellows', 'head_start', 'memory_stone', 'lucky_pick'] as string[],
};

/** Mean seconds one other player takes to tame a wild dino standing on its spot (see Sim.claimDelay). */
export const WILD_CLAIM_S = 600;

const UTILITY = new Set(['borders', 'auto_collector', 'war_hammer', 'crossbow', 'saddle_workshop']);
const DROPPERS = UPGRADES.filter((u) => u.dropperOre).map((u) => u.id);

// ---------------------------------------------------------------------------------------------
// Output records
// ---------------------------------------------------------------------------------------------

export type PowerSource = 'fossil' | 'tame' | 'shop';
export type PowerBreakdown = Record<PowerSource, number>;

export interface Milestone {
  key: string;
  run: number;
  /** Seconds since Day 1 00:00. */
  t: number;
  /** Seconds of play so far (all runs). */
  play: number;
  /** Seconds of play so far on that day. */
  dayPlay: number;
  day: number;
  /** Cash in hand at that moment. */
  cash: number;
}

export interface DayRow {
  day: number;
  run: number;
  cash: number;
  vault: number;
  /** What the machines make per second at full speed (droppers through the furnace, all multipliers). */
  machinePerSec: number;
  /** Cash earned per second of play that day (hand mining, machines, loot; offline pay not included). */
  earnedPerPlaySec: number;
  offline: number;
  netWorth: number;
  power: number;
  species: number;
  copies: number;
  found: number;
  /** Embers ever earned. */
  embers: number;
  playHours: number;
}

export interface SimOptions {
  knobs: Knobs;
  seed: number;
  plot: number;
  /** Session start times, in hours after midnight, every day. */
  starts: number[];
  /** Stop the first run after this many days without a Grand Forge. */
  maxDays: number;
  /** Days the second run (after the first Reforge) lasts. */
  days2: number;
  emberOrder: string[];
  trace: boolean;
}

export interface SimResult {
  milestones: Map<string, Milestone>;
  milestones2: Map<string, Milestone>;
  days: DayRow[];
  spend1: Map<string, number>;
  spend2: Map<string, number>;
  reforgeEmbers: number;
  emberItems: string[];
  reforgeNetWorth: number;
  playPerDay: number;
  machineWeight: number;
  stats: Record<string, number>;
  /** Power gained from each source (both runs), and the same when each island's power gate was met. */
  powerBy: PowerBreakdown;
  powerAt: Map<string, PowerBreakdown>;
}

interface WildSpot {
  species: string;
  /** Sim time it is (back) on its spot. */
  at: number;
  /** Sim time another player tames it, if the simulated player hasn't by then (Infinity = never). */
  claimAt: number;
}

type Target =
  | { kind: 'rock'; index: number; walk: number; wait: number; guards: string[]; score: number }
  | { kind: 'wild'; spot: number; walk: number; wait: number; score: number };

/** One purchase: an upgrade on the plot, or a boat ticket. */
type Step = { kind: 'upgrade'; id: string } | { kind: 'ticket'; island: IslandId };

/**
 * A purchase plan the greedy policy compares: one upgrade, or an upgrade together with the
 * prerequisites it still needs (conveyor, the dropper before a multiplier, a boat ticket) and the
 * furnace upgrades that keep new droppers from clogging the furnace. Steps are in buying order.
 */
interface Candidate {
  name: string;
  steps: Step[];
  price: number;
  /** Extra income per second of play once every step is bought. */
  delta: number;
}

function stepPrice(s: Step): number {
  return s.kind === 'ticket' ? ISLANDS[s.island].ticket : UPGRADE_BY_ID.get(s.id)!.price;
}
function stepName(s: Step): string {
  return s.kind === 'ticket' ? `Boat ticket: ${ISLANDS[s.island].name}` : UPGRADE_BY_ID.get(s.id)!.name;
}
function stepKey(s: Step): string {
  return s.kind === 'ticket' ? `ticket_${s.island}` : s.id;
}

// ---------------------------------------------------------------------------------------------

export class Sim {
  readonly o: SimOptions;
  readonly k: Knobs;
  readonly areas: Record<AreaId, AreaDef>;
  readonly home: Pt;
  private readonly rFossil: () => number;
  private readonly rMob: () => number;
  private readonly rWild: () => number;

  // Player (field names match what the server's pure systems expect).
  cash = 0;
  owned: string[] = [];
  ownedSet = new Set<string>();
  mined: Partial<Record<OreId, number>> = {};
  carried = new Map<string, number>();
  vault = 0;
  furnace = new Map<string, number>();
  dinos = new Map<string, number>();
  fossils = new Map<string, number>();
  boneDust = 0;
  sinceFossil = 0;
  islands: string[] = [];
  found: string[] = [];
  embers = 0;
  embersEarned = 0;
  emberItems: string[] = [];
  reforges = 0;
  shopKey = '';
  shopBought: string[] = [];
  squad: string[] = [];
  power = 0;
  earned = 0;
  bestNetWorth = 0;
  stats: CombatStats;
  rt: PlotRuntime = createPlotRuntime();

  // Clock
  t = 0;
  play = 0;
  dayPlay = 0;
  private online = false;
  private held = false;
  private pendingProd = 0;
  private savedAt = -1;
  private sessionEnd = 0;
  private pos: Pt;
  private hpAfter = 100;
  private lastCombat = -1e9;

  // World
  private rockAt = new Float64Array(ROCK_COUNT);
  private mobAt = new Map<string, number>();
  private wild: WildSpot[];

  // Decisions (refreshed at every plot visit)
  private R = 1;
  private lambda = 0;
  private newSpeciesValue = 0;
  private saving: Candidate | null = null;
  /** Ores worth mining by hand to discover them: cash value per unit mined (refreshed with the rates). */
  private discover = new Map<OreId, number>();

  // Records
  run = 1;
  private reforgeDay = 0;
  private readonly milestones = new Map<string, Milestone>();
  private readonly milestones2 = new Map<string, Milestone>();
  private readonly days: DayRow[] = [];
  private readonly spend1 = new Map<string, number>();
  private readonly spend2 = new Map<string, number>();
  private reforgeEmbers = 0;
  private reforgeNetWorth = 0;
  private offlineToday = 0;
  private readonly powerBy: PowerBreakdown = { fossil: 0, tame: 0, shop: 0 };
  private readonly powerAt = new Map<string, PowerBreakdown>();
  readonly machineWeight: number;
  private readonly counters: Record<string, number> = {
    trips: 0,
    rocks: 0,
    tames: 0,
    kills: 0,
    knockouts: 0,
    craterRuns: 0,
    magma: 0,
    revives: 0,
    crafted: 0,
    shopBuys: 0,
    fossils: 0,
  };

  constructor(o: SimOptions) {
    this.o = o;
    this.k = o.knobs;
    applyKnobs(this.k);
    initEstimates();
    this.areas = buildAreas(o.plot);
    this.home = homePoint(o.plot);
    this.pos = this.home;
    this.rFossil = seededRandom(o.seed * 7919 + 1);
    this.rMob = seededRandom(o.seed * 7919 + 2);
    this.rWild = seededRandom(o.seed * 7919 + 3);
    this.wild = WILD_SPAWNS.map((w) => ({ species: rollWildSpecies(w.island, this.rWild), at: 0, claimAt: this.claimDelay() }));
    this.stats = combatStats(this.owned, this.squad, this.dinos);
    this.hpAfter = this.stats.maxHp;
    this.machineWeight = this.computeMachineWeight();
    this.updateIncomeMult();
  }

  // -------------------------------------------------------------------------------------------
  // Top level
  // -------------------------------------------------------------------------------------------

  runAll(): SimResult {
    for (let day = 1; ; day++) {
      if (this.run === 1 && day > this.o.maxDays) break;
      if (this.run === 2 && day > this.reforgeDay + this.o.days2) break;
      this.dayPlay = 0;
      this.offlineToday = 0;
      const earnedStart = this.earned;
      for (const h of this.o.starts) {
        const start = (day - 1) * DAY_S + h * 3600;
        this.session(start, start + this.k.minutes * 60);
      }
      this.recordDay(day, earnedStart);
    }
    return {
      milestones: this.milestones,
      milestones2: this.milestones2,
      days: this.days,
      spend1: this.spend1,
      spend2: this.spend2,
      reforgeEmbers: this.reforgeEmbers,
      emberItems: [...this.emberItems],
      reforgeNetWorth: this.reforgeNetWorth,
      playPerDay: this.o.starts.length * this.k.minutes * 60,
      machineWeight: this.machineWeight,
      stats: { ...this.counters },
      powerBy: { ...this.powerBy },
      powerAt: this.powerAt,
    };
  }

  /** Machine income counts this many times per second of play: offline earnings (rate, cap, minimum) between sessions. */
  private computeMachineWeight(): number {
    const online = this.o.starts.length * this.k.minutes * 60;
    let credited = 0;
    const starts = [...this.o.starts].sort((a, b) => a - b);
    for (let i = 0; i < starts.length; i++) {
      const end = starts[i]! * 3600 + this.k.minutes * 60;
      const next = i + 1 < starts.length ? starts[i + 1]! * 3600 : starts[0]! * 3600 + DAY_S;
      const away = next - end - PLOT_RESERVE_MS / 1000;
      credited += PLOT_RESERVE_MS / 1000;
      if (away * 1000 >= OFFLINE_MIN_MS) credited += Math.min(away, OFFLINE_MAX_MS / 1000) * this.k.offline;
    }
    return 1 + credited / online;
  }

  // -------------------------------------------------------------------------------------------
  // Clock, production, health
  // -------------------------------------------------------------------------------------------

  private advance(dt: number): void {
    if (!(dt > 0)) return;
    this.t += dt;
    if (this.online) {
      this.play += dt;
      this.dayPlay += dt;
    }
    if (this.held) {
      this.pendingProd += dt;
      if (this.pendingProd >= 30) this.flushProd();
    }
  }

  /** Runs the real plot tick (server tickPlot) in 1 s steps for the time that has passed. */
  private flushProd(): void {
    while (this.pendingProd >= 1) {
      this.pendingProd -= 1;
      const { autoCollectDue } = tickPlot(this, this.rt, 1);
      if (autoCollectDue && this.vault > 0) {
        this.earn(this.vault);
        this.vault = 0;
      }
    }
  }

  private earn(amount: number): void {
    this.cash += amount;
    this.earned += amount;
  }

  private hpAt(time: number): number {
    const max = this.stats.maxHp;
    const since = time - this.lastCombat - REGEN_DELAY_MS / 1000;
    if (since <= 0) return Math.min(max, this.hpAfter);
    return Math.min(max, this.hpAfter + REGEN_PER_S * max * since);
  }

  /** Seconds after `time` until health reaches `need` (Infinity if it can't). */
  private regenWait(time: number, need: number): number {
    const max = this.stats.maxHp;
    if (need > max) return Infinity;
    const hp = this.hpAt(time);
    if (hp >= need) return 0;
    const delayLeft = Math.max(0, this.lastCombat + REGEN_DELAY_MS / 1000 - time);
    return delayLeft + (need - hp) / (REGEN_PER_S * max);
  }

  private tookDamage(dmg: number): void {
    this.hpAfter = Math.max(0, this.hpAt(this.t) - dmg);
    this.lastCombat = this.t;
  }

  private updateIncomeMult(): void {
    this.rt.incomeMult = incomeMultiplier({ power: this.power, found: this.found, embersEarned: this.embersEarned, emberItems: this.emberItems });
    this.rt.dropperSpeed = dropperSpeedMultiplier(this.emberItems);
  }

  // -------------------------------------------------------------------------------------------
  // Sessions
  // -------------------------------------------------------------------------------------------

  private session(start: number, end: number): void {
    if (this.t < start) this.t = start;
    this.join();
    this.sessionEnd = end;
    const idle = Math.max(0, Math.min(0.9, this.k.idle));
    while (this.t < end - 2) {
      const t0 = this.t;
      this.plotVisit();
      if (this.t >= end - 2) break;
      this.nextActivity();
      // Time spent on other things (chat, looking around, menus): `idle` of the session.
      if (idle > 0 && this.t < end) this.advance(Math.min(end - this.t, ((this.t - t0) * idle) / (1 - idle)));
    }
    this.leave();
  }

  private join(): void {
    this.online = true;
    this.held = true;
    this.pos = this.home;
    if (this.savedAt >= 0) {
      const pay = offlinePay({
        owned: this.owned,
        power: this.power,
        found: this.found,
        embersEarned: this.embersEarned,
        emberItems: this.emberItems,
        savedAt: EPOCH_MS + this.savedAt * 1000,
        now: EPOCH_MS + this.t * 1000,
      });
      // The --offline knob rescales the real pay (offlineEarnings in shared/src/endgame.ts is linear in OFFLINE_RATE).
      const cash = Math.floor(pay.cash * (this.k.offline / OFFLINE_RATE));
      if (cash > 0) {
        this.earn(cash);
        this.offlineToday += cash;
        this.log(`welcome back: offline pay ${fmt(cash)} for ${(pay.countedMs / 3_600_000).toFixed(1)} h`);
      }
    }
    this.hpAfter = this.stats.maxHp;
    this.lastCombat = -1e9;
  }

  private leave(): void {
    this.online = false;
    // The plot is held PLOT_RESERVE_MS and keeps working (the auto-collector pays the held copy).
    this.advance(PLOT_RESERVE_MS / 1000);
    this.flushProd();
    this.held = false;
    this.pendingProd = 0;
    this.savedAt = this.t;
  }

  private recordDay(day: number, earnedStart: number): void {
    let copies = 0;
    let species = 0;
    for (const c of this.dinos.values()) {
      if (c > 0) {
        species++;
        copies += c;
      }
    }
    const machine = machineIncomePerSecond(this.owned, this.rt.incomeMult ?? 1, this.rt.dropperSpeed);
    const earnedOnline = this.earned - earnedStart - this.offlineToday;
    this.days.push({
      day,
      run: this.run,
      cash: this.cash,
      vault: this.vault,
      machinePerSec: machine,
      earnedPerPlaySec: this.dayPlay > 0 ? earnedOnline / this.dayPlay : 0,
      offline: this.offlineToday,
      netWorth: netWorth(this.cash, this.vault, this.owned),
      power: this.power,
      species,
      copies,
      found: this.found.length,
      embers: this.embersEarned,
      playHours: this.play / 3600,
    });
  }

  // -------------------------------------------------------------------------------------------
  // Milestones and logging
  // -------------------------------------------------------------------------------------------

  private hit(key: string): void {
    const m: Milestone = { key, run: this.run, t: this.t, play: this.play, dayPlay: this.dayPlay, day: Math.floor(this.t / DAY_S) + 1, cash: this.cash };
    if (!this.milestones.has(key)) {
      this.milestones.set(key, m);
      this.log(`MILESTONE ${key}`);
    }
    if (this.run === 2 && !this.milestones2.has(key)) this.milestones2.set(key, m);
  }

  private log(msg: string): void {
    if (!this.o.trace) return;
    const day = Math.floor(this.t / DAY_S) + 1;
    const s = this.t - (day - 1) * DAY_S;
    const hh = String(Math.floor(s / 3600)).padStart(2, '0');
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(Math.floor(s % 60)).padStart(2, '0');
    console.log(`[D${day} ${hh}:${mm}:${ss} r${this.run} play ${(this.play / 3600).toFixed(2)}h $${fmt(this.cash)} P${this.power}] ${msg}`);
  }

  private spent(key: string, amount: number): void {
    const m = this.run === 1 ? this.spend1 : this.spend2;
    m.set(key, (m.get(key) ?? 0) + amount);
  }

  // -------------------------------------------------------------------------------------------
  // Dinos
  // -------------------------------------------------------------------------------------------

  /** After any dino gain: power, Dino-dex, income multiplier, milestones. */
  private gainedDino(id: string, source: PowerSource): void {
    const before = this.power;
    this.power = totalPower(this.dinos.entries());
    this.powerBy[source] += this.power - before;
    if (!this.found.includes(id)) this.found.push(id);
    this.updateIncomeMult();
    this.hit('first_dino');
    const rarity = DINO_BY_ID.get(id)?.rarity;
    if (rarity === 'epic') this.hit('first_epic');
    if (rarity === 'legendary') this.hit('first_legendary');
    if (rarity === 'mythic') this.hit('first_mythic');
    if (this.power >= ISLANDS.jungle.powerGate && !this.milestones.has('power_jungle')) this.powerAt.set('power_jungle', { ...this.powerBy });
    if (this.power >= ISLANDS.swamp.powerGate && !this.milestones.has('power_swamp')) this.powerAt.set('power_swamp', { ...this.powerBy });
    if (this.power >= ISLANDS.jungle.powerGate) this.hit('power_jungle');
    if (this.power >= ISLANDS.swamp.powerGate) this.hit('power_swamp');
    if (!REGIONS[this.pos.region] || REGIONS[this.pos.region].kind !== 'mine') this.setSquad();
  }

  /** The squad can only be changed outside mines: the strongest SQUAD_SIZE dinos. */
  private setSquad(): void {
    const list = [...this.dinos.entries()]
      .filter(([, c]) => c > 0)
      .map(([id, c]) => ({ id, p: dinoPower(id, c) }))
      .sort((a, b) => b.p - a.p || (a.id < b.id ? -1 : 1))
      .slice(0, SQUAD_SIZE)
      .map((x) => x.id);
    this.squad = list;
    this.refreshStats();
  }

  private refreshStats(): void {
    const oldMax = this.stats.maxHp;
    const hp = this.hpAt(this.t);
    this.stats = combatStats(this.owned, this.squad, this.dinos);
    this.hpAfter = oldMax > 0 ? (hp / oldMax) * this.stats.maxHp : this.stats.maxHp;
    if (this.lastCombat < this.t - 60) this.lastCombat = Math.min(this.lastCombat, this.t - 60);
  }

  private dinoValue(id: string): number {
    const c = this.dinos.get(id) ?? 0;
    if (c >= DINO_MAX_LEVEL) return this.lambda * powerPerDust() * TAME_MAXED_DUST_PIECES * dustForPiece(id);
    const dp = dinoPower(id, c + 1) - dinoPower(id, c);
    return this.lambda * dp + (this.found.includes(id) ? 0 : this.newSpeciesValue);
  }

  /**
   * Fossil Lab: revive every complete set, then craft the missing pieces of the set with the best
   * power per dust (a new species counts 25% extra); if that set costs more dust than it has, it
   * saves the dust for it.
   */
  private lab(): void {
    let did = false;
    const reviveAll = () => {
      for (const [id] of [...this.fossils]) {
        while (true) {
          const res = reviveDino(this, id);
          if (!res.ok) break;
          did = true;
          this.counters.revives!++;
          this.log(`revived ${DINO_BY_ID.get(id)?.name} (${DINO_BY_ID.get(id)?.rarity}) level ${res.value}`);
          this.gainedDino(id, 'fossil');
        }
      }
    };
    reviveAll();
    for (let guard = 0; guard < 500; guard++) {
      let best: string | null = null;
      let bestRatio = 0;
      let bestNeed = 0;
      const ids = new Set<string>([...this.fossils.keys(), ...this.dinos.keys()]);
      for (const id of ids) {
        const c = this.dinos.get(id) ?? 0;
        if (c >= DINO_MAX_LEVEL) continue;
        const pieces = this.fossils.get(id) ?? 0;
        if (pieces <= 0 && c <= 0) continue;
        const need = piecesNeeded(id) - pieces;
        if (need <= 0) continue;
        const cost = need * dustPrice(id);
        const gain = (dinoPower(id, c + 1) - dinoPower(id, c)) * (c === 0 ? 1.25 : 1);
        const ratio = gain / cost;
        if (ratio > bestRatio) {
          bestRatio = ratio;
          best = id;
          bestNeed = need;
        }
      }
      // The best power per dust isn't affordable yet: save dust for it rather than spend it on worse crafts.
      if (!best || bestNeed * dustPrice(best) > this.boneDust) break;
      for (let i = 0; i < bestNeed; i++) {
        if (craftPiece(this, best).ok) this.counters.crafted!++;
      }
      reviveAll();
    }
    if (did) this.advance(TIMING.lab);
  }

  private dinoShop(): void {
    const day = shopDay(EPOCH_MS + this.t * 1000);
    if (day !== this.shopKey) {
      this.shopKey = day;
      this.shopBought = [];
    }
    const offers = shopFor(day)
      .filter((id) => !this.shopBought.includes(id) && (this.dinos.get(id) ?? 0) < DINO_MAX_LEVEL)
      .map((id) => ({ id, price: shopPrice(id), value: this.dinoValue(id) }))
      .filter((x) => x.price <= x.value)
      .sort((a, b) => b.value / b.price - a.value / a.price);
    let budget = this.cash * POLICY.cashShare;
    const buys: string[] = [];
    for (const x of offers) {
      if (x.price > budget) continue;
      buys.push(x.id);
      budget -= x.price;
    }
    if (buys.length === 0) return;
    const walk = Math.max(0, walkDist(this.home, POINTS.shop) - APPROACH.shop);
    this.advance(walk / this.tools().surfSpeed + TIMING.buy * buys.length);
    for (const id of buys) {
      const res = buyDino(this, this.cash, this.shopBought, id, day);
      if (!res.ok) continue;
      this.cash -= res.value.price;
      this.counters.shopBuys!++;
      this.spent(`Dino shop (${DINO_BY_ID.get(id)?.rarity})`, res.value.price);
      this.log(`shop: bought ${DINO_BY_ID.get(id)?.name} (${DINO_BY_ID.get(id)?.rarity}) for ${fmt(res.value.price)}`);
      this.gainedDino(id, 'shop');
    }
    this.advance(walk / this.tools().surfSpeed);
  }

  // -------------------------------------------------------------------------------------------
  // Estimates the decisions use
  // -------------------------------------------------------------------------------------------

  private riding(owned: readonly string[]): boolean {
    if (!hasSaddles(owned)) return false;
    for (const [id, c] of this.dinos) if (c > 0 && canRide(id)) return true;
    return false;
  }

  private tools(owned: readonly string[] = this.owned): Tools {
    const stats = owned === this.owned ? this.stats : combatStats(owned, this.squad, this.dinos);
    return {
      tier: pickaxeTier(owned),
      dmg: pickaxeDamage(owned),
      cap: backpackCapacity(owned),
      surfSpeed: walkSpeed(this.riding(owned)),
      mineSpeed: walkSpeed(false),
      stats,
      luck: fossilLuck(this.emberItems) * this.k.fossil,
    };
  }

  private unlockedAreas(islands: readonly string[] = this.islands): AreaDef[] {
    return AREA_IDS.map((id) => this.areas[id]).filter((a) => a.island === 'volcano' || islands.includes(a.island));
  }

  /** The best area for cash with these upgrades and islands. */
  private bestHand(owned: readonly string[], islands: readonly string[]): AreaEstimate | null {
    const tools = this.tools(owned);
    const vm = valueMultiplier(owned) * (this.rt.incomeMult ?? 1);
    let best: AreaEstimate | null = null;
    let bestCash = -1;
    for (const a of this.unlockedAreas(islands)) {
      const e = estimateArea(a, tools);
      if (!e) continue;
      const cash = e.oreRaw * vm + e.mobCash;
      if (cash > bestCash) {
        bestCash = cash;
        best = e;
      }
    }
    return best;
  }

  /** Value of a second of play with these upgrades and islands: machines (weighted for offline pay) + hand mining + loot. */
  private incomeOf(owned: readonly string[], islands: readonly string[] = this.islands): number {
    const hand = this.bestHand(owned, islands);
    const split = plotIncome(owned, this.rt.incomeMult ?? 1, this.rt.dropperSpeed, hand?.ore ?? 0, hand?.oreRaw ?? 0);
    return this.machineWeight * split.machine + split.hand + (hand?.mobCash ?? 0);
  }

  /** R (income per second of play), lambda (cash per power point) and the worth of a new species. */
  private refreshRates(): void {
    this.R = Math.max(0.5, this.incomeOf(this.owned));
    const pm = powerIncomeMultiplier(this.power);
    const capPower = POWER_INCOME_CAP / POWER_INCOME_PER_POINT;
    let lambda = this.power < capPower ? (this.R / pm) * POWER_INCOME_PER_POINT * POLICY.powerIncomeHorizon : 0;
    const next = (['jungle', 'swamp'] as IslandId[]).find((i) => !this.islands.includes(i));
    if (next) {
      const gap = ISLANDS[next].powerGate - this.power;
      if (gap > 0) lambda += Math.min(this.R * POLICY.maxPowerValue, (this.R * POLICY.gateHorizon) / gap);
    }
    this.lambda = Math.max(lambda, this.R * POLICY.powerFloor);
    this.newSpeciesValue = this.R * POLICY.newSpecies;
    this.refreshDiscovery();
  }

  /** Ores an upgrade is waiting on (POLICY.discoverBonus): worth a bonus per unit mined by hand. */
  private refreshDiscovery(): void {
    this.discover.clear();
    const tier = pickaxeTier(this.owned);
    for (const u of UPGRADES) {
      const ore = u.requiresDiscovered;
      if (!ore || this.ownedSet.has(u.id) || isDiscovered(ore, this.mined)) continue;
      if (ORES[ore].pickaxeTier > tier || !islandUnlocked(u.requiresIsland, this.islands)) continue;
      if (!u.requires.every((r) => this.ownedSet.has(r))) continue;
      if (u.price > Math.max(this.cash, this.R * POLICY.discoverWithin)) continue;
      const left = Math.max(1, DISCOVER_COUNT - (this.mined[ore] ?? 0));
      this.discover.set(ore, Math.max(this.discover.get(ore) ?? 0, (this.R * POLICY.discoverBonus) / left));
    }
  }

  /** Discovery bonus for `units` of `ore` mined by hand now. */
  private discoveryValue(ore: OreId, units: number): number {
    const per = this.discover.get(ore);
    if (!per) return 0;
    return per * Math.max(0, Math.min(units, DISCOVER_COUNT - (this.mined[ore] ?? 0)));
  }

  // -------------------------------------------------------------------------------------------
  // Buying
  // -------------------------------------------------------------------------------------------

  /** Is upgrade `id` buyable (cash aside) with these upgrades and islands? */
  private open(id: string, owned: ReadonlySet<string>, islands: readonly string[]): boolean {
    return buyRefusal(id, owned, this.mined, Infinity, islands) === null;
  }

  /**
   * Every plan worth comparing: each buyable upgrade, with the prerequisites it still needs that can
   * be bought right away, optionally with the next one or two furnace upgrades when the plan adds a
   * dropper; and each boat ticket whose power gate is met, alone or with an upgrade it unlocks.
   */
  private candidates(): Candidate[] {
    const base = this.incomeOf(this.owned);
    const out: Candidate[] = [];
    const seen = new Set<string>();
    const add = (steps: Step[], islands: readonly string[]) => {
      const key = steps.map(stepKey).join('+');
      if (seen.has(key)) return;
      seen.add(key);
      const owned = [...this.owned];
      for (const s of steps) if (s.kind === 'upgrade') owned.push(s.id);
      const delta = this.incomeOf(owned, islands) - base;
      out.push({ name: stepName(steps[steps.length - 1]!), steps, price: steps.reduce((p, s) => p + stepPrice(s), 0), delta });
    };
    const fronts: { pre: Step[]; island: IslandId | null; islands: readonly string[] }[] = [{ pre: [], island: null, islands: this.islands }];
    for (const island of ['jungle', 'swamp'] as IslandId[]) {
      if (this.islands.includes(island) || this.power < ISLANDS[island].powerGate) continue;
      fronts.push({ pre: [{ kind: 'ticket', island }], island, islands: [...this.islands, island] });
    }
    for (const { pre, island, islands } of fronts) {
      if (island) add(pre, islands);
      for (const x of UPGRADES) {
        if (this.ownedSet.has(x.id)) continue;
        if (island && x.requiresIsland !== island) continue;
        const set = new Set(this.ownedSet);
        const ids: string[] = [];
        let ok = true;
        for (const r of x.requires) {
          if (set.has(r)) continue;
          if (!this.open(r, set, islands)) {
            ok = false;
            break;
          }
          ids.push(r);
          set.add(r);
        }
        if (!ok || !this.open(x.id, set, islands)) continue;
        ids.push(x.id);
        set.add(x.id);
        add([...pre, ...ids.map((id): Step => ({ kind: 'upgrade', id }))], islands);
        if (!ids.some((id) => UPGRADE_BY_ID.get(id)!.dropperOre)) continue;
        // The same with the next furnace upgrades bought first.
        for (let n = 0; n < 2; n++) {
          const f = UPGRADES.find((u) => u.smeltRate !== undefined && !set.has(u.id) && this.open(u.id, set, islands));
          if (!f) break;
          set.add(f.id);
          ids.unshift(f.id);
          add([...pre, ...ids.map((id): Step => ({ kind: 'upgrade', id }))], islands);
        }
      }
    }
    return out;
  }

  private buyUpgrades(): void {
    this.saving = null;
    for (let guard = 0; guard < 80; guard++) {
      const cands = this.candidates();
      const single = (c: Candidate) => (c.steps.length === 1 && c.steps[0]!.kind === 'upgrade' ? c.steps[0]!.id : null);
      // 1. The Grand Forge as soon as it can be bought.
      const forge = cands.find((c) => single(c) === 'grand_forge');
      if (forge && this.cash >= forge.price) {
        this.buyPlan(forge);
        continue;
      }
      // 2. Comfort items once they are cheap.
      const util = cands.find((c) => UTILITY.has(single(c) ?? '') && c.price <= this.cash * POLICY.cashShare && c.price <= this.R * POLICY.utilitySeconds);
      if (util) {
        this.buyPlan(util);
        continue;
      }
      // 3. Greedy: least (time to afford + payback time).
      let best: Candidate | null = null;
      let bestT = Infinity;
      for (const c of cands) {
        if (!(c.delta > 1e-9)) continue;
        const T = Math.max(0, c.price - this.cash) / this.R + c.price / c.delta;
        if (T < bestT) {
          bestT = T;
          best = c;
        }
      }
      if (!best) return;
      if (this.cash >= best.price) {
        this.buyPlan(best);
        continue;
      }
      // Can't afford the whole plan yet: buy its first steps now if that doesn't lower income.
      if (this.buyPrefix(best)) continue;
      this.saving = best;
      return;
    }
  }

  /** Buys the plan's leading steps that are affordable and don't lower income on their own. */
  private buyPrefix(c: Candidate): boolean {
    let cash = this.cash;
    const owned = [...this.owned];
    const islands = [...this.islands];
    const base = this.incomeOf(this.owned);
    let n = 0;
    for (const s of c.steps) {
      cash -= stepPrice(s);
      if (cash < 0) break;
      if (s.kind === 'upgrade') owned.push(s.id);
      else islands.push(s.island);
      if (this.incomeOf(owned, islands) < base - 1e-9) break;
      n++;
    }
    if (n === 0) return false;
    const steps = c.steps.slice(0, n);
    this.buyPlan({ name: `${stepName(steps[steps.length - 1]!)}, toward ${c.name}`, steps, price: steps.reduce((p, s) => p + stepPrice(s), 0), delta: c.delta });
    return true;
  }

  private buyPlan(c: Candidate): void {
    const why = c.steps.length > 1 ? ` (plan: ${c.steps.map(stepName).join(' + ')})` : '';
    this.log(`buying ${c.name} for ${fmt(c.price)}, payback ${(c.price / Math.max(1e-9, c.delta)).toFixed(0)} s${why}`);
    for (const s of c.steps) this.buyStep(s);
    this.refreshStats();
    this.refreshRates();
  }

  private buyStep(s: Step): void {
    if (s.kind === 'ticket') {
      const price = ISLANDS[s.island].ticket;
      if (this.islands.includes(s.island) || this.cash < price || this.power < ISLANDS[s.island].powerGate) return;
      this.cash -= price;
      this.islands.push(s.island);
      this.spent(stepName(s), price);
      this.log(`bought ${stepName(s)} for ${fmt(price)}`);
      this.hit(`ticket_${s.island}`);
      return;
    }
    const u: UpgradeDef = UPGRADE_BY_ID.get(s.id)!;
    if (buyRefusal(u.id, this.ownedSet, this.mined, this.cash, this.islands) !== null) return;
    this.cash -= u.price;
    this.owned.push(u.id);
    this.ownedSet.add(u.id);
    this.spent(u.name, u.price);
    this.advance(TIMING.buy);
    this.log(`bought ${u.name} for ${fmt(u.price)}`);
    if (u.dropperOre) this.hit('first_dropper');
    if (u.id === 'borders') this.hit('borders');
    if (u.id === 'saddle_workshop') this.hit('saddle_workshop');
    if (u.id === 'enchanter') this.hit('enchanter');
    if (u.reforge) this.hit('grand_forge');
    if (DROPPERS.every((id) => this.ownedSet.has(id))) this.hit('all_droppers');
    const forge = buyRefusal('grand_forge', this.ownedSet, this.mined, Infinity, this.islands);
    if (forge === null) this.hit('forge_ready');
  }

  // -------------------------------------------------------------------------------------------
  // Plot visit
  // -------------------------------------------------------------------------------------------

  private plotVisit(): void {
    this.pos = this.home;
    this.flushProd();
    if (totalOf(this.carried) > 0) depositOre(this.carried, this.furnace);
    if (!hasAutoCollect(this.owned) && this.vault > 0) {
      this.earn(this.vault);
      this.vault = 0;
    }
    this.advance(TIMING.home);
    this.setSquad();
    this.refreshRates();
    this.lab();
    this.buyUpgrades();
    this.dinoShop();
    if (this.run === 1 && hasGrandForge(this.owned)) this.reforge();
  }

  // -------------------------------------------------------------------------------------------
  // Choosing what to do next
  // -------------------------------------------------------------------------------------------

  private canMineMagma(): boolean {
    return pickaxeTier(this.owned) >= ORES.magma_core.pickaxeTier;
  }

  /**
   * The current or next open crater window (sim seconds). Same schedule as eruptionAt in
   * shared/src/eruption.ts: the open phase is the last ERUPTION_OPEN_MS of each cycle.
   */
  private eruptionWindow(): { open: number; close: number } {
    const ms = EPOCH_MS + this.t * 1000;
    const cycle = Math.floor(ms / ERUPTION_INTERVAL_MS);
    const openMs = cycle * ERUPTION_INTERVAL_MS + ERUPTION_INTERVAL_MS - ERUPTION_OPEN_MS;
    const open = (openMs - EPOCH_MS) / 1000;
    return { open, close: open + ERUPTION_OPEN_MS / 1000 };
  }

  private craterTravel(): number {
    const tools = this.tools();
    return (
      Math.max(0, walkDist(this.home, POINTS.volcanoMineIn) - APPROACH.portal) / tools.surfSpeed +
      TIMING.portal +
      Math.max(0, walkDist(POINTS.volcanoMineSpawn, POINTS.crack) - APPROACH.portal) / tools.mineSpeed +
      TIMING.portal
    );
  }

  private nextActivity(): void {
    let deadline = this.sessionEnd;
    if (this.canMineMagma()) {
      const w = this.eruptionWindow();
      const travel = this.craterTravel();
      if (w.open < this.sessionEnd - 30) {
        if (this.t >= w.open) {
          if (w.close - this.t > travel + 30) return this.craterRun(w);
        } else if (this.t + travel + 45 >= w.open) {
          return this.craterRun(w);
        } else {
          deadline = Math.min(deadline, w.open - travel - 15);
        }
      }
    }
    const area = this.chooseArea(deadline);
    if (!area) {
      this.advance(Math.min(10, Math.max(1, deadline - this.t)));
      return;
    }
    this.trip(area, deadline);
  }

  /** One-way travel time from the plot to an area's entry. */
  private travelTime(a: AreaDef, tools: Tools): number {
    return a.surfaceWalk / tools.surfSpeed + a.sails * TIMING.sail + a.portals * TIMING.portal;
  }

  private chooseArea(deadline: number): AreaDef | null {
    const tools = this.tools();
    const vm = valueMultiplier(this.owned) * (this.rt.incomeMult ?? 1);
    const left = deadline - this.t;
    let best: AreaDef | null = null;
    let bestScore = 0;
    for (const a of this.unlockedAreas()) {
      const travel = this.travelTime(a, tools);
      if (2 * travel + 25 > left) continue;
      const e = estimateArea(a, tools);
      let rate = 0;
      let T = Math.min(left, TIMING.maxTrip);
      if (e) {
        const split = plotIncome(this.owned, this.rt.incomeMult ?? 1, this.rt.dropperSpeed, e.ore, e.oreRaw);
        rate = split.hand + e.mobCash + this.lambda * e.fossilPower;
        T = Math.min(T, e.trip);
        void vm;
      }
      // Wild dinos standing on this island right now, worth taming and safe to fight.
      let wildV = 0;
      let wildT = 0;
      for (const i of a.wild) {
        const w = this.wildSpot(i);
        if (w.at > this.t + travel) continue;
        const v = this.dinoValue(w.species);
        if (v <= 0) continue;
        const r = fight([wildDinoDef(w.species, a.island)], this.stats, this.stats.maxHp);
        if (!safeFight(r, this.stats.maxHp)) continue;
        wildV += v;
        wildT += r.time + 6;
      }
      // Ores waiting to be discovered that this area has (and that it can reach safely).
      let discV = 0;
      let discT = 0;
      for (const ore of this.discover.keys()) {
        const def = ORES[ore];
        if (!a.rocks.some((r) => rockLayout(r.index).ore === ore && rockAccessible(r, this.stats))) continue;
        const left = DISCOVER_COUNT - (this.mined[ore] ?? 0);
        discV += this.discoveryValue(ore, left);
        discT += Math.ceil(left / def.yield) * (Math.ceil(def.rockHp / tools.dmg) * TIMING.swing + TIMING.perRock + 3);
      }
      if (!e && wildV <= 0 && discV <= 0) continue;
      const score = (rate * T + wildV + discV) / (T + wildT + discT + (e ? 0 : 2 * travel));
      if (score > bestScore) {
        bestScore = score;
        best = a;
      }
    }
    return best;
  }

  // -------------------------------------------------------------------------------------------
  // Trips
  // -------------------------------------------------------------------------------------------

  private room(): number {
    return backpackCapacity(this.owned) - totalOf(this.carried);
  }

  private speedIn(region: Pt['region']): number {
    const tools = this.tools();
    return REGIONS[region].kind === 'mine' ? tools.mineSpeed : tools.surfSpeed;
  }

  private walkTo(p: Pt, approach: number): void {
    const d = Math.max(0, walkDist(this.pos, p) - approach);
    this.advance(d / this.speedIn(this.pos.region));
    this.pos = p;
  }

  private travelTo(a: AreaDef): void {
    const tools = this.tools();
    this.advance(this.travelTime(a, tools));
    this.pos = a.entry;
    if (a.kind === 'mine') this.hit('first_mine');
    this.counters.trips!++;
  }

  /** From anywhere back to the plot: mine exit, boat, walk. */
  private returnHome(): void {
    for (let guard = 0; guard < 6; guard++) {
      const r = this.pos.region;
      if (r === 'volcano') {
        this.walkTo(this.home, 0);
        return;
      }
      if (r === 'crater') {
        this.walkTo(POINTS.craterOut, APPROACH.portal);
        this.advance(TIMING.portal);
        this.pos = POINTS.craterExit;
      } else if (r === 'volcano_mine') {
        this.walkTo(POINTS.volcanoMineOut, APPROACH.portal);
        this.advance(TIMING.portal);
        this.pos = POINTS.volcanoMineOutTo;
      } else if (r === 'jungle_mine' || r === 'swamp_mine') {
        const island = r === 'jungle_mine' ? 'jungle' : 'swamp';
        this.walkTo(POINTS.mineOut[island], APPROACH.portal);
        this.advance(TIMING.portal);
        this.pos = POINTS.mineOutTo[island];
      } else if (r === 'jungle' || r === 'swamp') {
        this.walkTo(POINTS.dock[r], APPROACH.dock);
        this.advance(TIMING.sail);
        this.pos = POINTS.volcanoArrive;
      }
    }
  }

  private trip(a: AreaDef, deadline: number): void {
    const t0 = this.t;
    const c0 = { ...this.counters };
    const ore0 = totalOf(this.carried);
    const earned0 = this.earned;
    this.travelTo(a);
    const start = this.t;
    const backBy = deadline - this.travelTime(a, this.tools()) - 10;
    for (let guard = 0; guard < 2000; guard++) {
      if (this.t >= this.sessionEnd) return; // logs out right here; carried ore is kept
      if (this.t >= backBy) break;
      if (this.t - start > TIMING.maxTrip) break;
      if (this.t - start > 20 && this.shouldGoBuy()) break;
      const target = this.pickTarget(a);
      if (!target) {
        const w = this.nextRespawnIn(a);
        if (w !== null && w <= TIMING.maxWait && this.room() > 0) {
          this.advance(w + 0.01);
          continue;
        }
        break;
      }
      this.doTarget(a, target);
    }
    if (this.t < this.sessionEnd) this.returnHome();
    if (this.o.trace) {
      const d = (k: string) => this.counters[k]! - c0[k]!;
      this.log(
        `trip: ${AREA_NAMES[a.id]} ${(this.t - t0).toFixed(0)} s: ${d('rocks')} rocks, ${totalOf(this.carried) - ore0} ore, ` +
          `${d('kills')} kills (${fmt(this.earned - earned0)} incl. plot), ${d('tames')} tamed, ${d('fossils')} fossils${d('knockouts') ? ', KNOCKED OUT' : ''}`,
      );
    }
  }

  /** Mid-trip: head home when the purchase being saved for is affordable (cash, or cash + vault). */
  private shouldGoBuy(): boolean {
    if (!this.saving) return false;
    this.flushProd();
    return this.cash + this.vault >= this.saving.price;
  }

  private nextRespawnIn(a: AreaDef): number | null {
    const tier = pickaxeTier(this.owned);
    let soonest = Infinity;
    for (const r of a.rocks) {
      if (ORES[rockLayout(r.index).ore].pickaxeTier > tier) continue;
      const at = this.rockAt[r.index]!;
      if (at > this.t) soonest = Math.min(soonest, at - this.t);
    }
    return Number.isFinite(soonest) ? soonest : null;
  }

  private guardsAliveAt(ids: readonly string[], time: number): string[] {
    return ids.filter((id) => (this.mobAt.get(id) ?? 0) <= time);
  }

  private pickTarget(a: AreaDef): Target | null {
    const speed = this.speedIn(a.region);
    const room = this.room();
    const tier = pickaxeTier(this.owned);
    const dmg = pickaxeDamage(this.owned);
    const im = this.rt.incomeMult ?? 1;
    const luck = fossilLuck(this.emberItems) * this.k.fossil;
    let best: Target | null = null;
    if (room > 0) {
      for (const r of a.rocks) {
        if (this.rockAt[r.index]! > this.t) continue;
        const lay = rockLayout(r.index);
        const def = ORES[lay.ore];
        if (def.pickaxeTier > tier) continue;
        const walk = Math.max(0, walkDist(this.pos, rockPt(r.index)) - APPROACH.rock) / speed;
        const guards = this.guardsAliveAt(r.guards, this.t + walk);
        let fightT = 0;
        let wait = 0;
        let loot = 0;
        if (guards.length > 0) {
          const defs = guards.map((id) => MOBS[MOB_SPAWNS.find((m) => m.id === id)!.kind]);
          const full = fight(defs, this.stats, this.stats.maxHp);
          if (!safeFight(full, this.stats.maxHp)) continue;
          wait = this.regenWait(this.t + walk, full.damage / RISK);
          if (!Number.isFinite(wait)) continue;
          fightT = full.time;
          for (const d of defs) loot += d.cash + this.lambda * mobFossilPower(d);
        }
        const mineT = Math.ceil(def.rockHp / dmg) * TIMING.swing + TIMING.perRock;
        const gained = Math.min(def.yield, room);
        const value =
          gained * ingotValue(lay.ore, this.owned, im) + this.lambda * rockFossilPower(lay.ore, luck) + loot + this.discoveryValue(lay.ore, gained);
        const score = value / (walk + wait + fightT + mineT);
        if (!best || score > best.score) best = { kind: 'rock', index: r.index, walk, wait, guards, score };
      }
    }
    for (const i of a.wild) {
      const w = this.wildSpot(i);
      if (w.at > this.t) continue;
      const v = this.dinoValue(w.species);
      if (v <= 0) continue;
      const def = wildDinoDef(w.species, a.island);
      const full = fight([def], this.stats, this.stats.maxHp);
      if (!safeFight(full, this.stats.maxHp)) continue;
      const walk = Math.max(0, walkDist(this.pos, wildPt(i)) - APPROACH.wild) / speed;
      const wait = this.regenWait(this.t + walk, full.damage / RISK);
      if (!Number.isFinite(wait)) continue;
      const score = v / (walk + wait + full.time);
      if (!best || score > best.score) best = { kind: 'wild', spot: i, walk, wait, score };
    }
    return best;
  }

  private doTarget(a: AreaDef, target: Target): void {
    this.advance(target.walk);
    if (target.wait > 0) this.advance(target.wait);
    if (target.kind === 'wild') {
      this.pos = wildPt(target.spot);
      this.tame(a, target.spot);
      return;
    }
    this.pos = rockPt(target.index);
    // Guards that are up when we get there fight first.
    const guards = this.guardsAliveAt(target.guards, this.t);
    if (guards.length > 0) {
      const defs = guards.map((id) => MOBS[MOB_SPAWNS.find((m) => m.id === id)!.kind]);
      const r = fight(defs, this.stats, this.hpAt(this.t));
      this.resolveFight(r, guards, defs);
      if (!r.won) return this.knockout(a);
    }
    const lay = rockLayout(target.index);
    const def = ORES[lay.ore];
    this.advance(Math.ceil(def.rockHp / pickaxeDamage(this.owned)) * TIMING.swing + TIMING.perRock);
    this.breakRock(target.index, lay.ore);
  }

  private breakRock(index: number, ore: OreId): void {
    const def = ORES[ore];
    const gained = Math.max(0, Math.min(def.yield, this.room()));
    if (gained > 0) {
      this.carried.set(ore, (this.carried.get(ore) ?? 0) + gained);
      this.mined[ore] = (this.mined[ore] ?? 0) + gained;
    }
    this.rockAt[index] = this.t + rockRespawnMs(index) / 1000;
    this.counters.rocks!++;
    const found = findFossil(this, this, ore, this.rFossil, fossilLuck(this.emberItems) * this.k.fossil);
    if (found) this.counters.fossils!++;
  }

  /** Applies a fight's outcome: time, damage, kills, cash and fossil rolls. */
  private resolveFight(r: FightResult, ids: string[], defs: MobDef[]): void {
    this.advance(r.time);
    this.tookDamage(r.damage);
    for (let i = 0; i < r.killed; i++) {
      const d = r.order[i]!;
      const idx = defs.indexOf(d);
      const id = ids[idx]!;
      defs[idx] = undefined as unknown as MobDef; // a def can appear twice: match each once
      this.mobAt.set(id, this.t + d.respawnMs / 1000);
      this.earn(d.cash);
      this.counters.kills!++;
      if (this.rMob() < d.fossilChance) {
        mobFossil(this, d.fossilOdds, this.rMob);
        this.counters.fossils!++;
      }
      if (d.boss) this.log(`beat the ${d.name}`);
    }
  }

  /** Knocked out: carried ore is lost in a mine (kept on a surface), back on your feet after RESPAWN_MS. */
  private knockout(a: AreaDef): void {
    this.counters.knockouts!++;
    this.log(`knocked out in ${AREA_NAMES[a.id]}`);
    if (a.kind === 'mine') this.carried.clear();
    this.advance(RESPAWN_MS / 1000);
    this.hpAfter = this.stats.maxHp;
    this.lastCombat = -1e9;
    this.pos = a.kind === 'mine' ? a.entry : a.island === 'volcano' ? this.home : POINTS.arrive[a.island as 'jungle' | 'swamp'];
  }

  /**
   * APPROXIMATION (other players): `others` other players tame wild dinos too. A standing wild dino
   * is tamed by one of them after an exponential time with mean WILD_CLAIM_S / others, unless the
   * simulated player gets to it first; its spot then refills after the island's WILD_RESPAWN_MS.
   */
  private claimDelay(): number {
    const n = Math.max(0, Math.round(this.k.others));
    return n > 0 ? -Math.log(1 - this.rWild()) * (WILD_CLAIM_S / n) : Infinity;
  }

  /** Wild spot `i`, with what other players did to it up to now applied. */
  private wildSpot(i: number): WildSpot {
    const w = this.wild[i]!;
    const island = WILD_SPAWNS[i]!.island;
    for (let guard = 0; guard < 1000 && w.claimAt <= this.t; guard++) {
      w.at = w.claimAt + WILD_RESPAWN_MS[island] / 1000;
      w.species = rollWildSpecies(island, this.rWild);
      w.claimAt = w.at + this.claimDelay();
    }
    return w;
  }

  private tame(a: AreaDef, spot: number): void {
    const w = this.wildSpot(spot);
    if (w.at > this.t) return; // someone else got there first
    const def = wildDinoDef(w.species, a.island);
    const r = fight([def], this.stats, this.hpAt(this.t));
    this.advance(r.time);
    this.tookDamage(r.damage);
    if (!r.won) return this.knockout(a);
    const res = applyTame(this, w.species);
    this.counters.tames!++;
    this.log(`tamed wild ${DINO_BY_ID.get(w.species)?.name} (${DINO_BY_ID.get(w.species)?.rarity}) -> ${res.kind}`);
    this.gainedDino(w.species, 'tame');
    w.at = this.t + WILD_RESPAWN_MS[a.island] / 1000;
    w.species = rollWildSpecies(a.island, this.rWild);
    w.claimAt = w.at + this.claimDelay();
  }

  // -------------------------------------------------------------------------------------------
  // Eruptions
  // -------------------------------------------------------------------------------------------

  /**
   * The crater opens for ERUPTION_OPEN_MS; its Magma Core rocks are all standing when it opens and
   * regrow after CRATER_ROCK_RESPAWN_MS. APPROXIMATION: `others` players of the same strength mine
   * there too; each takes the next free rock as soon as they are done with the last one.
   */
  private craterRun(w: { open: number; close: number }): void {
    const t0 = this.t;
    const magma0 = this.counters.magma!;
    const fossils0 = this.counters.fossils!;
    this.counters.craterRuns!++;
    const tools = this.tools();
    this.walkTo(POINTS.volcanoMineIn, APPROACH.portal);
    this.advance(TIMING.portal);
    this.pos = POINTS.volcanoMineSpawn;
    this.hit('first_mine');
    this.walkTo(POINTS.crack, APPROACH.portal);
    if (this.t < w.open) this.advance(w.open - this.t);
    if (this.t >= this.sessionEnd) return;
    this.advance(TIMING.portal);
    this.pos = POINTS.craterSpawn;
    this.hit('first_eruption');

    const respawn = CRATER_ROCK_RESPAWN_MS / 1000;
    const at = new Map<number, number>(CRATER_ROCKS.map((i) => [i, w.open]));
    const swings = Math.ceil(ORES.magma_core.rockHp / tools.dmg);
    const otherT = swings * TIMING.swing + TIMING.perRock + 1.5;
    const others = Array.from({ length: Math.max(0, Math.round(this.k.others)) }, (_, i) => w.open + 3 + i);
    const runOthers = (upTo: number) => {
      for (let i = 0; i < others.length; i++) {
        for (let g = 0; g < 50 && others[i]! <= upTo && others[i]! < w.close; g++) {
          const now = others[i]!;
          let pick = -1;
          let soon = Infinity;
          for (const [rock, t] of at) {
            if (t <= now) {
              pick = rock;
              break;
            }
            soon = Math.min(soon, t);
          }
          if (pick < 0) {
            others[i] = soon;
            continue;
          }
          const done = now + otherT;
          if (done <= w.close) at.set(pick, done + respawn);
          others[i] = done;
        }
      }
    };

    for (let guard = 0; guard < 200; guard++) {
      if (this.t >= w.close || this.t >= this.sessionEnd || this.room() <= 0) break;
      runOthers(this.t);
      let best = -1;
      let bestD = Infinity;
      for (const [rock, t] of at) {
        if (t > this.t) continue;
        const d = walkDist(this.pos, rockPt(rock));
        if (d < bestD) {
          bestD = d;
          best = rock;
        }
      }
      if (best < 0) {
        let soon = Infinity;
        for (const t of at.values()) soon = Math.min(soon, t);
        if (soon >= w.close) break;
        this.advance(soon - this.t + 0.01);
        continue;
      }
      const mineT = swings * TIMING.swing + TIMING.perRock;
      const walk = Math.max(0, bestD - APPROACH.rock) / tools.mineSpeed;
      if (this.t + walk + mineT > w.close) break;
      at.set(best, this.t + walk + mineT + respawn);
      this.advance(walk);
      this.pos = rockPt(best);
      this.advance(mineT);
      this.breakRock(best, 'magma_core');
      this.counters.magma!++;
    }
    // The crater seals (or we leave): back in the Volcano Mine with our ore.
    if (this.t < w.close && this.t < this.sessionEnd) this.walkTo(POINTS.craterOut, APPROACH.portal);
    this.pos = POINTS.craterExit;
    if (this.t < this.sessionEnd) this.returnHome();
    this.log(`eruption run ${(this.t - t0).toFixed(0)} s: ${this.counters.magma! - magma0} Magma Core, ${this.counters.fossils! - fossils0} fossils`);
  }

  // -------------------------------------------------------------------------------------------
  // Reforge
  // -------------------------------------------------------------------------------------------

  private reforge(): void {
    const plan = planReforge({
      cash: this.cash,
      vault: this.vault,
      owned: this.owned,
      mined: this.mined,
      emberItems: this.emberItems,
      bestNetWorth: this.bestNetWorth,
    });
    // With --embers set, embersForReforge (shared/src/endgame.ts) with that scale instead of EMBER_SCALE.
    const gained = this.k.embers === EMBER_SCALE ? plan.gained : Math.floor(this.k.embers * Math.sqrt(Math.max(0, plan.netWorth) / 1e9));
    this.reforgeEmbers = gained;
    this.reforgeNetWorth = plan.netWorth;
    this.bestNetWorth = plan.bestNetWorth;
    this.embers += gained;
    this.embersEarned += gained;
    this.reforges += 1;
    this.owned = [...plan.owned];
    this.ownedSet = new Set(this.owned);
    this.vault = 0;
    this.furnace.clear();
    this.rt = createPlotRuntime();
    this.carried.clear();
    this.cash = plan.cash;
    this.mined = { ...plan.mined };
    this.hit('reforge');
    this.log(`REFORGE: net worth ${fmt(plan.netWorth)} -> ${gained} Embers`);
    this.run = 2;
    this.reforgeDay = Math.floor(this.t / DAY_S) + 1;
    this.saving = null;
    // Ember shop, in POLICY order (the cheapest perks first when the better one is out of reach).
    for (const id of this.o.emberOrder) {
      if (emberRefusal(id, this.emberItems, this.embers) !== null) continue;
      const def = EMBER_ITEM_BY_ID.get(id)!;
      this.embers -= def.price;
      this.emberItems.push(id);
      this.log(`Ember shop: ${def.name} for ${def.price}`);
    }
    if (this.emberItems.includes('head_start')) this.log(`head start: ${fmt(this.cash)}`);
    this.updateIncomeMult();
    this.refreshStats();
    this.refreshRates();
  }
}

export function fmt(n: number): string {
  const a = Math.abs(n);
  if (a < 1000) return `${n < 0 ? '-' : ''}${Math.floor(a)}`;
  const units = ['K', 'M', 'B', 'T', 'Q'];
  let v = a;
  let i = -1;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${n < 0 ? '-' : ''}${v >= 100 ? Math.floor(v) : v.toFixed(1).replace(/\.0$/, '')}${units[i]}`;
}

export type { Rarity };
