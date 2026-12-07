import {
  DEX_ISLAND_INCOME_BONUS,
  EMBER_INCOME_PER,
  EMBER_ITEMS,
  ERUPTION_OPEN_MS,
  ERUPTION_WARNING_MS,
  HATS,
  HAT_IDS,
  ISLANDS,
  ISLAND_BADGES,
  ISLAND_HATS,
  LAVA_RAIN_FALL_MS,
  LAVA_RAIN_PUSH_MS,
  OFFLINE_MAX_MS,
  completedIslands,
  dexIncomeMultiplier,
  emberIncomeMultiplier,
  emberRefusal,
  embersForReforge,
  formatCash,
  hatUnlocked,
  islandDexProgress,
  isEruptionPhase,
  lavaDropsBetween,
  lavaPush,
  netWorth,
  powerIncomeMultiplier,
  EMBER_ANVIL_MULT,
  type EmberItemDef,
  type EruptionPhase,
  type HatDef,
  type HatId,
  type IslandId,
  type LavaDrop,
  type RegionId,
} from '@qztycoon/shared';

// ---------------------------------------------------------------------------------------------
// Eruption clock, banner and chip
// ---------------------------------------------------------------------------------------------

/** "0:47", "14:02": whole seconds, rounded up so it never shows 0:00 while still running. */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export interface EruptionSnapshot {
  phase: EruptionPhase;
  cycle: number;
  endsInMs: number;
}

/**
 * The eruption state from the synced fields, with the countdown smoothed between patches: the clock
 * keeps running on its own and only re-anchors when the server's time disagrees by more than `slackMs`
 * (or the phase or cycle changes).
 */
export class EruptionClock {
  phase: EruptionPhase = 'calm';
  cycle = 0;
  /** False until the server sends a valid eruption state (today's server sends none). */
  known = false;
  private anchorEndsAt = 0;
  private anchorServer = 0;
  private anchorLocal = 0;

  constructor(private readonly slackMs = 400) {}

  /** Feed one state patch. `localNow` is performance.now(). Tolerates missing (undefined) fields. */
  update(phase: unknown, endsAt: unknown, serverTime: unknown, cycle: unknown, localNow: number): void {
    if (!isEruptionPhase(phase) || typeof endsAt !== 'number' || typeof serverTime !== 'number' || !Number.isFinite(endsAt) || !Number.isFinite(serverTime)) {
      this.known = false;
      this.phase = 'calm';
      return;
    }
    const cyc = typeof cycle === 'number' ? cycle : 0;
    const estimate = this.known ? this.anchorServer + (localNow - this.anchorLocal) : NaN;
    const reanchor = !this.known || phase !== this.phase || cyc !== this.cycle || endsAt !== this.anchorEndsAt || Math.abs(estimate - serverTime) > this.slackMs;
    this.known = true;
    this.phase = phase;
    this.cycle = cyc;
    if (reanchor) {
      this.anchorEndsAt = endsAt;
      this.anchorServer = serverTime;
      this.anchorLocal = localNow;
    }
  }

  endsInMs(localNow: number): number {
    if (!this.known) return 0;
    return Math.max(0, this.anchorEndsAt - (this.anchorServer + (localNow - this.anchorLocal)));
  }

  /** Ms since the crater opened (0 unless the phase is open). */
  openElapsedMs(localNow: number): number {
    return this.phase === 'open' ? Math.min(ERUPTION_OPEN_MS, Math.max(0, ERUPTION_OPEN_MS - this.endsInMs(localNow))) : 0;
  }

  snapshot(localNow: number): EruptionSnapshot {
    return { phase: this.phase, cycle: this.cycle, endsInMs: this.endsInMs(localNow) };
  }
}

export interface EruptionBanner {
  text: string;
  tone: 'warning' | 'open';
}

/** The big top banner: rumbling, or the open crater (shorter when you are already inside it). */
export function eruptionBanner(phase: EruptionPhase, endsInMs: number, inCrater: boolean): EruptionBanner | null {
  const t = formatClock(endsInMs);
  if (phase === 'warning') return { text: `The volcano is rumbling! The Crater Depths open in ${t}`, tone: 'warning' };
  if (phase === 'open') {
    return inCrater
      ? { text: `Crater open ${t}. Grab the Magma Core!`, tone: 'open' }
      : { text: `ERUPTION! Crater open ${t}. Find the glowing crack in the Volcano Mine.`, tone: 'open' };
  }
  return null;
}

/** The small HUD chip during calm: time until the crater opens (end of calm plus the warning minute). */
export function eruptionChip(phase: EruptionPhase, endsInMs: number, known = true): string | null {
  if (!known || phase !== 'calm') return null;
  return `Eruption in ${formatClock(endsInMs + ERUPTION_WARNING_MS)}`;
}

/** Camera rumble strength in blocks while the volcano erupts, by the viewer's region. */
export function rumbleFor(phase: EruptionPhase, region: RegionId | string): number {
  if (phase === 'calm') return 0;
  const heavy = region === 'volcano' || region === 'volcano_mine' || region === 'crater';
  if (phase === 'warning') return heavy ? 0.05 : 0.012;
  return heavy ? 0.02 : 0.006;
}

// ---------------------------------------------------------------------------------------------
// Lava rain: flights to start this frame, and the push on the local player
// ---------------------------------------------------------------------------------------------

/**
 * Drops whose flight begins in this step. `prevElapsed` is the open-time of the previous step (null
 * for the first step after joining, which also picks up drops already in the air). A drop is in flight
 * from `landAt - LAVA_RAIN_FALL_MS` to `landAt`.
 */
export function newDrops(cycle: number, prevElapsed: number | null, elapsed: number): LavaDrop[] {
  const from = prevElapsed === null ? elapsed : prevElapsed + LAVA_RAIN_FALL_MS;
  return lavaDropsBetween(cycle, from, elapsed + LAVA_RAIN_FALL_MS);
}

/** Where a drop is (0..1) along its flight at open-time `elapsed`. */
export function flightProgress(drop: LavaDrop, elapsed: number): number {
  return Math.max(0, Math.min(1, 1 - (drop.landAt - elapsed) / LAVA_RAIN_FALL_MS));
}

export interface Push {
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  startedAt: number;
}

/** A push for a drop that just landed at (dx, dz), or null if the player is out of reach. */
export function startPush(px: number, pz: number, dx: number, dz: number, now: number): Push | null {
  const to = lavaPush(px, pz, dx, dz);
  return to ? { fromX: px, fromZ: pz, toX: to.x, toZ: to.z, startedAt: now } : null;
}

export interface PushPose {
  x: number;
  z: number;
  /** Height of the little hop (blocks). */
  hop: number;
  done: boolean;
}

/** Where the slide is `now` (eased), with a small hop. Writes into `out`. */
export function pushPose(p: Push, now: number, out: PushPose): PushPose {
  const k = Math.max(0, Math.min(1, (now - p.startedAt) / LAVA_RAIN_PUSH_MS));
  const e = 1 - (1 - k) * (1 - k);
  out.x = p.fromX + (p.toX - p.fromX) * e;
  out.z = p.fromZ + (p.toZ - p.fromZ) * e;
  out.hop = Math.sin(k * Math.PI) * 0.8;
  out.done = k >= 1;
  return out;
}

// ---------------------------------------------------------------------------------------------
// Reforge
// ---------------------------------------------------------------------------------------------

/** Embers a Reforge would pay right now. */
export function reforgeEstimate(cash: number, vault: number, owned: Iterable<string>): number {
  return embersForReforge(netWorth(cash, vault, owned));
}

export function reforgeCardBody(embers: number): string {
  return `Start a new run with ${embers} Ember${embers === 1 ? '' : 's'} (+${Math.round(EMBER_INCOME_PER * 100)}% income each, forever). Resets cash, machines (except borders) and ore discoveries. Keeps your dinos, Dino-dex, islands, borders and bombs.`;
}

export function reforgeConfirmTitle(embers: number): string {
  return `Reforge for ${embers} Ember${embers === 1 ? '' : 's'}?`;
}

/** The overlay after your own Reforge: "Reforged! +31 Embers" and the new income bonus. */
export function reforgedOverlay(embers: number, embersEarned: number): { title: string; sub: string } {
  const bonus = Math.round((emberIncomeMultiplier(embersEarned) - 1) * 100);
  return { title: `Reforged! +${embers} Ember${embers === 1 ? '' : 's'}`, sub: `Your Embers give +${bonus}% income, forever.` };
}

// ---------------------------------------------------------------------------------------------
// Ember shop and hats
// ---------------------------------------------------------------------------------------------

export type EmberCardState = 'owned' | 'buy' | 'too_poor';
export interface EmberCard {
  def: EmberItemDef;
  state: EmberCardState;
  label: string;
  canBuy: boolean;
}

export function emberCards(embers: number, emberItems: readonly string[]): EmberCard[] {
  return EMBER_ITEMS.map((def) => {
    const r = emberRefusal(def.id, emberItems, embers);
    if (r === 'owned') return { def, state: 'owned' as const, label: 'Owned', canBuy: false };
    if (r === 'too_poor') return { def, state: 'too_poor' as const, label: `Need ${def.price - Math.max(0, Math.floor(embers))} more`, canBuy: false };
    return { def, state: 'buy' as const, label: `Buy · ${def.price}`, canBuy: r === null };
  });
}

export type HatCardState = 'worn' | 'unlocked' | 'locked';
export interface HatCard {
  /** '' for the plain cap. */
  id: HatId | '';
  name: string;
  unlock: string;
  state: HatCardState;
  color: number;
  def: HatDef | null;
}

/** "Plain cap" first, then every hat with its state; `worn` is the hat id worn now ('' = plain). */
export function hatCards(found: Iterable<string>, emberItems: readonly string[], worn: string): HatCard[] {
  const set = found instanceof Set ? (found as Set<string>) : new Set(found);
  const plain: HatCard = { id: '', name: 'Plain cap', unlock: 'Always yours', state: worn === '' || !(worn in HATS) ? 'worn' : 'unlocked', color: 0xb0603a, def: null };
  const out: HatCard[] = [plain];
  for (const id of HAT_IDS) {
    const def = HATS[id];
    const ok = hatUnlocked(id, set, emberItems);
    out.push({ id, name: def.name, unlock: def.unlock, state: worn === id && ok ? 'worn' : ok ? 'unlocked' : 'locked', color: def.color, def });
  }
  return out;
}

/** Ember panel header: "+62% income" from Embers ever earned. */
export function emberBonusText(embersEarned: number): string {
  return `+${Math.round((emberIncomeMultiplier(embersEarned) - 1) * 100)}% income`;
}

/** Show the Ember button once you have earned Embers or own the Grand Forge. */
export function showEmberButton(embersEarned: number, hasGrandForge: boolean): boolean {
  return embersEarned > 0 || hasGrandForge;
}

// ---------------------------------------------------------------------------------------------
// Dino-dex island rewards and badges
// ---------------------------------------------------------------------------------------------

export interface DexReward {
  island: IslandId;
  /** "Jungle Isle: 23 / 88 owned. Reward: +5% income, Leaf Crown, Leaf Badge". */
  text: string;
  found: number;
  total: number;
  complete: boolean;
  frac: number;
}

export function dexReward(island: IslandId, found: Iterable<string>): DexReward {
  const set = found instanceof Set ? (found as Set<string>) : new Set(found);
  const p = islandDexProgress(island, set);
  const reward = `+${Math.round(DEX_ISLAND_INCOME_BONUS * 100)}% income, ${HATS[ISLAND_HATS[island]].name}, ${ISLAND_BADGES[island].name}`;
  return {
    island,
    found: p.found,
    total: p.total,
    complete: p.total > 0 && p.found >= p.total,
    frac: p.total > 0 ? p.found / p.total : 0,
    text: `${ISLANDS[island].name}: ${p.found} / ${p.total} owned. Reward: ${reward}`,
  };
}

/** Badge colours for a player's name tag (one per completed island, in island order). */
export function badgeColors(found: Iterable<string>): number[] {
  return completedIslands(found).map((i) => ISLAND_BADGES[i].color);
}

// ---------------------------------------------------------------------------------------------
// Welcome back, income breakdown
// ---------------------------------------------------------------------------------------------

/** "3 h 12 min", "45 min", "2 d 5 h". */
export function formatAway(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h${min % 60 ? ` ${min % 60} min` : ''}`;
  const d = Math.floor(h / 24);
  return `${d} d${h % 24 ? ` ${h % 24} h` : ''}`;
}

export function welcomeBackText(awayMs: number, countedMs: number, cash: number): { title: string; body: string; note: string | null } {
  const capped = countedMs < awayMs;
  return {
    title: 'Welcome back!',
    body: `While you were away (${formatAway(awayMs)}) your forge made ${formatCash(cash)}.`,
    note: capped ? `(machines run up to ${Math.round(OFFLINE_MAX_MS / 3_600_000)} hours while you're away)` : null,
  };
}

export interface IncomeLine {
  label: string;
  mult: number;
  /** Shown as "x1.20". */
  text: string;
}

export interface IncomeView {
  total: number;
  text: string;
  lines: IncomeLine[];
}

const x2 = (n: number) => `x${n.toFixed(2)}`;

/** The HUD's "Income x1.42" and its hover breakdown. */
export function incomeBreakdown(power: number, found: Iterable<string>, embersEarned: number, emberItems: readonly string[]): IncomeView {
  const set = found instanceof Set ? (found as Set<string>) : new Set(found);
  const parts: [string, number][] = [
    ['Dino power', powerIncomeMultiplier(power)],
    ['Dino-dex islands', dexIncomeMultiplier(set)],
    ['Embers', emberIncomeMultiplier(embersEarned)],
    ['Ember Anvil', emberItems.includes('ember_anvil') ? EMBER_ANVIL_MULT : 1],
  ];
  const total = parts.reduce((p, [, m]) => p * m, 1);
  return { total, text: `Income ${x2(total)}`, lines: parts.map(([label, mult]) => ({ label, mult, text: x2(mult) })) };
}
