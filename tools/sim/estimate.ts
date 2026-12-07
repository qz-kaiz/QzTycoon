/**
 * Fast analytic estimates the player's decisions use (the trips themselves are simulated rock by
 * rock in sim.ts): how much a trip to each area earns per second with given tools, what a fossil
 * piece is worth, and what the plot makes with the furnace's real limits.
 */
import {
  DINOS,
  FOSSIL_ODDS,
  FOSSIL_PITY,
  MINE_SWING_MS,
  MOBS,
  ORES,
  ORE_IDS,
  PLAYER_WALK_SPEED,
  RARITIES,
  RARITY_INFO,
  dropperRates,
  fossilChance,
  ingotValue,
  rockLayout,
  rockRespawnMs,
  smeltRate,
  type MobDef,
  type OreId,
  type Rarity,
} from '@qztycoon/shared';
import { fight, safeFight, type CombatStats } from './combat.js';
import { APPROACH, MOB_BY_ID, rockPt, walkDist, type AreaDef, type AreaId, type RockInfo } from './world.js';

// ---------------------------------------------------------------------------------------------
// Player timing (ASSUMPTIONS, see README)
// ---------------------------------------------------------------------------------------------

export const TIMING = {
  /** Holding the mouse swings every MINE_SWING_MS; frames and lag stretch it a little. */
  swing: (MINE_SWING_MS / 1000) * 1.05,
  /** Re-aiming at the next rock, picking up the drop. */
  perRock: 0.4,
  /** Real walking speed is PLAYER_WALK_SPEED; steering, camera and small detours cost this share. */
  walkEfficiency: 0.8,
  /** Walking onto the dock and pressing Sail (the boat itself is instant). */
  sail: 4,
  /** Stepping into a cave mouth or crack. */
  portal: 1.5,
  /** Deposit + collect at the plot. */
  home: 3,
  /** Each purchase at a hovering button (walk to it, hover, click). */
  buy: 1.5,
  /** Fossil Lab visit (revive / craft), when there is something to do. */
  lab: 3,
  /** A trip ends after this long so the player comes back to spend money. */
  maxTrip: 360,
  /** Wait this long at most for a rock to grow back before ending a trip. */
  maxWait: 15,
} as const;

export function walkSpeed(riding: boolean): number {
  return PLAYER_WALK_SPEED * TIMING.walkEfficiency * (riding ? 1.6 : 1);
}

// ---------------------------------------------------------------------------------------------
// Fossil value, in power: a piece is worth what it would cost in bone dust to craft, converted at
// the game's own dust-to-power rate, plus the dust it gives. (Set once per run, after the knobs.)
// ---------------------------------------------------------------------------------------------

let POWER_PER_DUST = 0.47;
const PIECE_POWER: Record<Rarity, number> = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0, mythic: 0 };
const AVG_POWER: Record<Rarity, number> = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0, mythic: 0 };

export function initEstimates(): void {
  let ratioSum = 0;
  for (const r of RARITIES) {
    const ds = DINOS.filter((d) => d.rarity === r);
    AVG_POWER[r] = ds.reduce((s, d) => s + d.basePower, 0) / Math.max(1, ds.length);
    ratioSum += AVG_POWER[r] / RARITY_INFO[r].pieces / RARITY_INFO[r].dustPrice;
  }
  POWER_PER_DUST = ratioSum / RARITIES.length;
  for (const r of RARITIES) PIECE_POWER[r] = AVG_POWER[r] / RARITY_INFO[r].pieces + RARITY_INFO[r].dust * POWER_PER_DUST;
  MEMO.clear();
}

export function powerPerDust(): number {
  return POWER_PER_DUST;
}
export function avgPower(r: Rarity): number {
  return AVG_POWER[r];
}

function oddsValue(odds: Partial<Record<Rarity, number>>): number {
  let w = 0;
  let v = 0;
  for (const r of RARITIES) {
    const x = odds[r] ?? 0;
    w += x;
    v += x * PIECE_POWER[r];
  }
  return w > 0 ? v / w : 0;
}

/** Expected power-equivalent of the fossils from breaking one rock of `ore` (with the pity counter). */
export function rockFossilPower(ore: OreId, luck: number): number {
  const c = fossilChance(ore, luck);
  const pEff = c >= 1 ? 1 : c / (1 - Math.pow(1 - c, FOSSIL_PITY));
  return pEff * oddsValue(FOSSIL_ODDS[ore]);
}

/** Expected power-equivalent of the fossil from killing one `def`. */
export function mobFossilPower(def: MobDef): number {
  return def.fossilChance * oddsValue(def.fossilOdds);
}

// ---------------------------------------------------------------------------------------------
// Area estimate: a steady-state lap over the best subset of rocks, capped by rock regrowth, with the
// guards' fights, and the trip there and back amortised over a full backpack (or TIMING.maxTrip).
// ---------------------------------------------------------------------------------------------

export interface Tools {
  tier: number;
  dmg: number;
  cap: number;
  surfSpeed: number;
  mineSpeed: number;
  stats: CombatStats;
  luck: number;
}

export interface AreaEstimate {
  area: AreaId;
  /** Raw ingot value (before machine and income multipliers) per second. */
  oreRaw: number;
  /** Ore units per second (furnace load). */
  ore: number;
  /** Monster cash per second. */
  mobCash: number;
  /** Power-equivalent of fossils per second. */
  fossilPower: number;
  /** Trip length (s). */
  trip: number;
  rocks: number;
}

const MEMO = new Map<string, AreaEstimate | null>();

export function guardDefs(r: RockInfo): MobDef[] {
  return r.guards.map((id) => MOBS[MOB_BY_ID.get(id)!.kind]);
}

/** Can a careful player at full health mine this rock (beat its guards if they all come at once)? */
export function rockAccessible(r: RockInfo, stats: CombatStats): boolean {
  if (r.guards.length === 0) return true;
  return safeFight(fight(guardDefs(r), stats, stats.maxHp), stats.maxHp);
}

export function estimateArea(area: AreaDef, tools: Tools): AreaEstimate | null {
  const key = `${area.id}|${tools.tier}|${tools.dmg}|${tools.cap}|${tools.surfSpeed}|${tools.mineSpeed}|${Math.round(tools.stats.dps)}|${tools.stats.maxHp}|${tools.luck}`;
  const hit = MEMO.get(key);
  if (hit !== undefined) return hit;
  const res = estimateUncached(area, tools);
  MEMO.set(key, res);
  return res;
}

interface Cand {
  pos: number;
  rock: RockInfo;
  ore: OreId;
  mineT: number;
  value: number;
  yield: number;
  fossil: number;
}

function estimateUncached(area: AreaDef, tools: Tools): AreaEstimate | null {
  const speed = area.kind === 'mine' ? tools.mineSpeed : tools.surfSpeed;
  const cands: Cand[] = [];
  area.rocks.forEach((rock, pos) => {
    const ore = rockLayout(rock.index).ore;
    const def = ORES[ore];
    if (def.pickaxeTier > tools.tier) return;
    if (!rockAccessible(rock, tools.stats)) return;
    cands.push({
      pos,
      rock,
      ore,
      mineT: Math.ceil(def.rockHp / tools.dmg) * TIMING.swing + TIMING.perRock,
      value: def.yield * def.ingotValue,
      yield: def.yield,
      fossil: rockFossilPower(ore, tools.luck),
    });
  });
  if (cands.length === 0) return null;
  cands.sort((a, b) => b.value / b.mineT - a.value / a.mineT);
  const respawn = rockRespawnMs(cands[0]!.rock.index) / 1000;
  const travelOneWay = area.surfaceWalk / tools.surfSpeed + area.sails * TIMING.sail + area.portals * TIMING.portal;

  let best: AreaEstimate | null = null;
  let bestRate = -1;
  for (let k = 1; k <= cands.length; k++) {
    const subset = cands.slice(0, k).sort((a, b) => a.pos - b.pos);
    // Lap walking: cyclic tour in tour order.
    let walk = 0;
    for (let i = 0; i < subset.length; i++) {
      const a = rockPt(subset[i]!.rock.index);
      const b = rockPt(subset[(i + 1) % subset.length]!.rock.index);
      if (subset.length > 1) walk += Math.max(0, walkDist(a, b) - APPROACH.rock);
    }
    let entryLeg = Infinity;
    for (const c of subset) entryLeg = Math.min(entryLeg, Math.max(0, walkDist(area.entry, rockPt(c.rock.index)) - APPROACH.rock));
    let mineT = 0;
    let ore = 0;
    let value = 0;
    let fossil = 0;
    for (const c of subset) {
      mineT += c.mineT;
      ore += c.yield;
      value += c.value;
      fossil += c.fossil;
    }
    let lap0 = mineT + walk / speed;
    // Guards: each one fought once per lap, or once per its respawn time if that is longer.
    const guards = new Map<string, MobDef>();
    for (const c of subset) for (const id of c.rock.guards) guards.set(id, MOBS[MOB_BY_ID.get(id)!.kind]);
    let fightT = 0;
    let mobCash = 0;
    let mobFossil = 0;
    for (const def of guards.values()) {
      const f = Math.min(1, Math.max(lap0, respawn) / (def.respawnMs / 1000));
      const r = fight([def], tools.stats, tools.stats.maxHp);
      fightT += f * r.time;
      mobCash += f * def.cash;
      mobFossil += f * mobFossilPower(def);
    }
    lap0 += fightT;
    const cycle = Math.max(lap0, respawn);
    const travel = 2 * (travelOneWay + entryLeg / speed) + TIMING.home;
    let laps = tools.cap / ore;
    if (travel + laps * cycle > TIMING.maxTrip) laps = Math.max(0.25, (TIMING.maxTrip - travel) / cycle);
    const trip = travel + laps * cycle;
    const rate = (laps * value) / trip;
    if (rate > bestRate) {
      bestRate = rate;
      best = {
        area: area.id,
        oreRaw: rate,
        ore: (laps * ore) / trip,
        mobCash: (laps * mobCash) / trip,
        fossilPower: (laps * (fossil + mobFossil)) / trip,
        trip,
        rocks: k,
      };
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Plot income
// ---------------------------------------------------------------------------------------------

/**
 * Cash per second from the plot, split into droppers and hand-mined ore. Mirrors the real tick
 * (server tickPlot): droppers fill the furnace queue in ORE_IDS order every tick, the furnace smelts
 * its rate per second, so when droppers outrun the furnace the queue fills up and the *last* (most
 * valuable) droppers lose their ore; hand-mined ore only gets the room left over.
 */
export function plotIncome(
  owned: readonly string[],
  incomeMult: number,
  dropperSpeed: number,
  handOre: number,
  handOreRaw: number,
): { machine: number; hand: number } {
  const rates = dropperRates(owned);
  let room = smeltRate(owned);
  let machine = 0;
  for (const ore of ORE_IDS) {
    const r = (rates[ore] ?? 0) * dropperSpeed;
    if (r <= 0) continue;
    const take = Math.min(r, room);
    machine += take * ingotValue(ore, owned, incomeMult);
    room -= take;
  }
  let hand = 0;
  if (handOre > 0 && handOreRaw > 0) {
    const share = Math.min(1, room / handOre);
    hand = handOreRaw * share * (ingotValue('stone', owned, incomeMult) / ORES.stone.ingotValue);
  }
  return { machine, hand };
}
