/**
 * Tuning knobs. The sim imports the game's real tables from shared/ (ores, upgrades, islands, mobs,
 * dinos...) so it follows today's numbers automatically. A knob patches the copy of those tables
 * that is loaded in this process only; the files are never touched. `applyKnobs` first restores the
 * original values, so a sweep can run several settings one after another in one process.
 *
 * Constants exported as plain numbers (FOSSIL_CHANCE, OFFLINE_RATE, EMBER_SCALE) can't be patched;
 * for those the sim applies the knob where it calls the rule (see `fossil`, `offline`, `embers`).
 */
import {
  DINOS,
  EMBER_SCALE,
  FOSSIL_ODDS,
  ISLANDS,
  MOBS,
  OFFLINE_RATE,
  ORES,
  ORE_IDS,
  ORE_ISLAND,
  RARITIES,
  RARITY_INFO,
  SHOP_PRICES,
  UPGRADES,
  WILD_RESPAWN_MS,
  type IslandId,
  type MobKind,
  type OreId,
  type Rarity,
} from '@qztycoon/shared';

export interface Knobs {
  /** x every ore's ingot value. */
  ore: number;
  /** x ingot values of one island's ores (on top of `ore`); Magma Core has its own. */
  oreVolcano: number;
  oreJungle: number;
  oreSwamp: number;
  oreMagma: number;
  /** x every upgrade price (the Grand Forge too, unless `forge` is set). */
  prices: number;
  /**
   * x prices of one island's upgrades (on top of `prices`): those that need that island, and its
   * droppers. Everything else counts as Volcano Island. The Grand Forge only follows `prices`/`forge`.
   */
  pricesVolcano: number;
  pricesJungle: number;
  pricesSwamp: number;
  /** x prices of the Jungle and Swamp dropper towers' floors only (on top of the above). */
  towerJungle: number;
  towerSwamp: number;
  /** x the chance of a fossil piece from rocks (as Lucky Pick does) and from monsters. */
  fossil: number;
  /** x every dropper's ore per second. */
  drop: number;
  /** x dino shop prices. */
  shop: number;
  /** x bone dust it costs to craft a piece. */
  dust: number;
  /** x wild dino respawn times. */
  wild: number;
  /** x every species' base power (strength, income bonus and gates all follow). */
  power: number;
  /** Offline earnings rate (game: 0.25). */
  offline: number;
  /** Embers per Reforge = embers x sqrt(net worth in billions) (game: EMBER_SCALE). */
  embers: number;
  /** Other players sharing the Crater Depths' rocks during an eruption. */
  others: number;
  /** Island power gates and boat tickets (absolute). */
  gateJungle: number;
  gateSwamp: number;
  ticketJungle: number;
  ticketSwamp: number;
  /** Grand Forge price (absolute); 0 = today's price x `prices`. */
  forge: number;
  /** Pickaxe tier Magma Core needs (game: 5, the Emerald Pickaxe; 6 = the Moonstone Pickaxe). */
  magmaTier: number;
  /** x the weight of Mythic in every fossil odds table (rocks and monsters). */
  mythic: number;
  /** Schedule: minutes per session and sessions per day. */
  minutes: number;
  sessions: number;
  /** Share of each session spent on other things (chat, looking around, menus); 0 = always busy. */
  idle: number;
}

// ---------------------------------------------------------------------------------------------
// Originals, captured once when this module loads (before any knob is applied)
// ---------------------------------------------------------------------------------------------

export const ORIG = {
  ingot: Object.fromEntries(ORE_IDS.map((o) => [o, ORES[o].ingotValue])) as Record<OreId, number>,
  price: new Map(UPGRADES.map((u) => [u.id, u.price])),
  dropRate: new Map(UPGRADES.filter((u) => u.dropperRate).map((u) => [u.id, u.dropperRate!])),
  gate: { jungle: ISLANDS.jungle.powerGate, swamp: ISLANDS.swamp.powerGate },
  ticket: { jungle: ISLANDS.jungle.ticket, swamp: ISLANDS.swamp.ticket },
  mobFossil: Object.fromEntries((Object.keys(MOBS) as MobKind[]).map((k) => [k, MOBS[k].fossilChance])) as Record<MobKind, number>,
  shop: { ...SHOP_PRICES } as Partial<Record<Rarity, number>>,
  magmaTier: ORES.magma_core.pickaxeTier,
  oreMythic: Object.fromEntries(ORE_IDS.map((o) => [o, FOSSIL_ODDS[o].mythic ?? 0])) as Record<OreId, number>,
  mobMythic: Object.fromEntries((Object.keys(MOBS) as MobKind[]).map((k) => [k, MOBS[k].fossilOdds.mythic ?? 0])) as Record<MobKind, number>,
  dustPrice: Object.fromEntries(RARITIES.map((r) => [r, RARITY_INFO[r].dustPrice])) as Record<Rarity, number>,
  wildRespawn: { ...WILD_RESPAWN_MS } as Record<IslandId, number>,
  basePower: new Map(DINOS.map((d) => [d.id, d.basePower])),
};

export function defaultKnobs(): Knobs {
  return {
    ore: 1,
    oreVolcano: 1,
    oreJungle: 1,
    oreSwamp: 1,
    oreMagma: 1,
    prices: 1,
    pricesVolcano: 1,
    pricesJungle: 1,
    pricesSwamp: 1,
    towerJungle: 1,
    towerSwamp: 1,
    fossil: 1,
    drop: 1,
    shop: 1,
    dust: 1,
    wild: 1,
    power: 1,
    offline: OFFLINE_RATE,
    embers: EMBER_SCALE,
    others: 2,
    gateJungle: ORIG.gate.jungle,
    gateSwamp: ORIG.gate.swamp,
    ticketJungle: ORIG.ticket.jungle,
    ticketSwamp: ORIG.ticket.swamp,
    forge: 0,
    magmaTier: ORIG.magmaTier,
    mythic: 1,
    minutes: 45,
    sessions: 2,
    idle: 0,
  };
}

/** The island an upgrade belongs to for the `prices.<island>` knobs. */
function upgradeIsland(u: { requiresIsland?: IslandId; dropperOre?: OreId }): IslandId {
  if (u.requiresIsland) return u.requiresIsland;
  if (u.dropperOre) return ORE_ISLAND[u.dropperOre];
  return 'volcano';
}

/** Restores the original tables, then applies `k` to them. */
export function applyKnobs(k: Knobs): void {
  const oreIsland: Record<IslandId, number> = { volcano: k.oreVolcano, jungle: k.oreJungle, swamp: k.oreSwamp };
  const priceIsland: Record<IslandId, number> = { volcano: k.pricesVolcano, jungle: k.pricesJungle, swamp: k.pricesSwamp };
  for (const o of ORE_IDS) ORES[o].ingotValue = ORIG.ingot[o] * k.ore * (o === 'magma_core' ? k.oreMagma : oreIsland[ORE_ISLAND[o]]);
  for (const u of UPGRADES) {
    const tower = u.dropperOre && ORE_ISLAND[u.dropperOre] === 'jungle' ? k.towerJungle : u.dropperOre && ORE_ISLAND[u.dropperOre] === 'swamp' ? k.towerSwamp : 1;
    u.price = (ORIG.price.get(u.id) ?? u.price) * k.prices * (u.reforge ? 1 : priceIsland[upgradeIsland(u)]) * tower;
    const rate = ORIG.dropRate.get(u.id);
    if (rate !== undefined) u.dropperRate = rate * k.drop;
  }
  const forge = UPGRADES.find((u) => u.id === 'grand_forge');
  if (forge && k.forge > 0) forge.price = k.forge;
  ISLANDS.jungle.powerGate = k.gateJungle;
  ISLANDS.swamp.powerGate = k.gateSwamp;
  ISLANDS.jungle.ticket = k.ticketJungle;
  ISLANDS.swamp.ticket = k.ticketSwamp;
  for (const m of Object.keys(MOBS) as MobKind[]) {
    MOBS[m].fossilChance = Math.min(1, ORIG.mobFossil[m] * k.fossil);
    if (ORIG.mobMythic[m] > 0) MOBS[m].fossilOdds.mythic = ORIG.mobMythic[m] * k.mythic;
  }
  for (const o of ORE_IDS) if (ORIG.oreMythic[o] > 0) FOSSIL_ODDS[o].mythic = ORIG.oreMythic[o] * k.mythic;
  ORES.magma_core.pickaxeTier = k.magmaTier;
  for (const r of RARITIES) {
    const p = ORIG.shop[r];
    if (p !== undefined) SHOP_PRICES[r] = p * k.shop;
    RARITY_INFO[r].dustPrice = Math.max(1, Math.round(ORIG.dustPrice[r] * k.dust));
  }
  for (const i of Object.keys(WILD_RESPAWN_MS) as IslandId[]) WILD_RESPAWN_MS[i] = ORIG.wildRespawn[i] * k.wild;
  for (const d of DINOS) d.basePower = Math.max(1, Math.round((ORIG.basePower.get(d.id) ?? d.basePower) * k.power));
}

// ---------------------------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------------------------

/** Command-line name → knob key. */
export const KNOB_FLAGS: Record<string, keyof Knobs> = {
  ore: 'ore',
  'ore.volcano': 'oreVolcano',
  'ore.jungle': 'oreJungle',
  'ore.swamp': 'oreSwamp',
  'ore.magma': 'oreMagma',
  prices: 'prices',
  'prices.volcano': 'pricesVolcano',
  'prices.jungle': 'pricesJungle',
  'prices.swamp': 'pricesSwamp',
  'tower.jungle': 'towerJungle',
  'tower.swamp': 'towerSwamp',
  fossil: 'fossil',
  drop: 'drop',
  shop: 'shop',
  dust: 'dust',
  wild: 'wild',
  power: 'power',
  offline: 'offline',
  embers: 'embers',
  others: 'others',
  'gate.jungle': 'gateJungle',
  'gate.swamp': 'gateSwamp',
  'ticket.jungle': 'ticketJungle',
  'ticket.swamp': 'ticketSwamp',
  forge: 'forge',
  'magma.tier': 'magmaTier',
  mythic: 'mythic',
  minutes: 'minutes',
  sessions: 'sessions',
  idle: 'idle',
};

/** Knobs that scale a group of numbers (1 = today's numbers); the rest are absolute values. */
export const SCALE_KNOBS: ReadonlySet<keyof Knobs> = new Set([
  'ore',
  'oreVolcano',
  'oreJungle',
  'oreSwamp',
  'oreMagma',
  'prices',
  'pricesVolcano',
  'pricesJungle',
  'pricesSwamp',
  'towerJungle',
  'towerSwamp',
  'fossil',
  'drop',
  'shop',
  'dust',
  'wild',
  'power',
  'mythic',
]);

/** Values a `--sweep=<knob>` without a list tries. */
export function defaultSweepValues(key: keyof Knobs, base: Knobs): number[] {
  if (SCALE_KNOBS.has(key)) return [0.5, 0.75, 1, 1.5, 2];
  if (key === 'minutes') return [20, 30, 45, 60, 90];
  if (key === 'sessions') return [1, 2, 3];
  if (key === 'others') return [0, 1, 2, 4];
  if (key === 'idle') return [0, 0.15, 0.3, 0.45];
  if (key === 'magmaTier') return [5, 6];
  const v = key === 'forge' && base.forge <= 0 ? (ORIG.price.get('grand_forge') ?? 1e10) * base.prices : base[key];
  return [0.5, 0.75, 1, 1.5, 2].map((f) => v * f);
}

export function describeKnobs(k: Knobs): string {
  const d = defaultKnobs();
  const out: string[] = [];
  for (const [flag, key] of Object.entries(KNOB_FLAGS)) {
    if (k[key] !== d[key]) out.push(`--${flag}=${k[key]}`);
  }
  return out.length > 0 ? out.join(' ') : "today's numbers";
}
