/**
 * World v2 (Phase 5): regions, portals, docks, collision, the three islands and their mines.
 *
 * One game room holds every region of an island group. Regions sit at different world offsets
 * (the volcano mine is 1000 blocks east of the island) and a player is always in exactly one
 * region (`PlayerStateShape.region`). Clients render only the region the local player is in.
 * Both sides use these helpers so prediction and server validation agree.
 */
import { VOLCANO_RADIUS, WORLD_RADIUS } from './constants';
import { clampToIsland, pushOutOfVolcano, isInsideVolcano, plotLayout } from './logic';

export type RegionId = 'volcano' | 'volcano_mine' | 'jungle' | 'jungle_mine' | 'swamp' | 'swamp_mine' | 'crater';
export const REGION_IDS: readonly RegionId[] = ['volcano', 'volcano_mine', 'jungle', 'jungle_mine', 'swamp', 'swamp_mine', 'crater'];

export type IslandId = 'volcano' | 'jungle' | 'swamp';
export const ISLAND_IDS: readonly IslandId[] = ['volcano', 'jungle', 'swamp'];
export function isIslandId(v: unknown): v is IslandId {
  return typeof v === 'string' && (ISLAND_IDS as readonly string[]).includes(v);
}

export function isRegionId(v: unknown): v is RegionId {
  return typeof v === 'string' && (REGION_IDS as readonly string[]).includes(v);
}

export interface Circle {
  x: number;
  z: number;
  r: number;
}

export interface RegionDef {
  id: RegionId;
  name: string;
  kind: 'surface' | 'mine';
  /** The island this region belongs to (a mine belongs to the island above it). */
  island: IslandId;
  /** PvP is on everywhere in this region (mines). Surfaces allow PvP only on unprotected plots. */
  pvp: boolean;
  /** World position of the region's local origin. */
  origin: { x: number; z: number };
  /** Where players arrive (world). */
  spawn: { x: number; z: number };
  /** Rectangular bounds in world coords (mines), or null. */
  rect: { minX: number; maxX: number; minZ: number; maxZ: number } | null;
  /** Round walkable bounds in world coords (Jungle and Swamp surfaces), or null. Volcano Island uses
   *  its own WORLD_RADIUS circle and solid volcano (both rect and circle are null). */
  circle: Circle | null;
  /** Solid circles in world coords (pillars, rock walls). The island's volcano is handled separately. */
  obstacles: readonly Circle[];
}

/**
 * Every mine uses the same cavern template: entrance at local z = 0, rock walls with a central gap at
 * the layer borders, pillars, and a boss chamber at the far end. Each island's mine sits at its own
 * world origin and has its own ores, monsters and colours.
 */
export const MINE_ORIGIN = { x: 1000, z: 0 } as const;
export const MINE_ORIGINS: Record<IslandId, { x: number; z: number }> = {
  volcano: MINE_ORIGIN,
  jungle: { x: 2000, z: 400 },
  swamp: { x: 3000, z: 400 },
};
const MO = MINE_ORIGIN;
const MINE_HALF_WIDTH = 22;
const MINE_LENGTH = 118;
/** Depth bands of a mine (local z): layer 1 below 40, layer 2 below 80, boss chamber beyond. */
export const MINE_LAYER_Z = [40, 80] as const;

function mineWall(o: { x: number; z: number }, z: number): Circle[] {
  // A rock wall across the cavern with a gap from x = -4 to 4 (a chokepoint).
  const out: Circle[] = [];
  for (let x = -MINE_HALF_WIDTH; x <= -6; x += 4) out.push({ x: o.x + x, z: o.z + z, r: 2.4 });
  for (let x = 6; x <= MINE_HALF_WIDTH; x += 4) out.push({ x: o.x + x, z: o.z + z, r: 2.4 });
  return out;
}

const PILLARS_LOCAL: readonly Circle[] = [
  { x: -12, z: 20, r: 2.5 },
  { x: 12, z: 24, r: 2.5 },
  { x: -8, z: 58, r: 2.5 },
  { x: 9, z: 64, r: 2.5 },
  { x: -15, z: 94, r: 3 },
  { x: 15, z: 94, r: 3 },
];

function mineRegion(id: RegionId, name: string, island: IslandId): RegionDef {
  const o = MINE_ORIGINS[island];
  return {
    id,
    name,
    kind: 'mine',
    island,
    pvp: true,
    origin: { x: o.x, z: o.z },
    spawn: { x: o.x, z: o.z + 5 },
    rect: { minX: o.x - MINE_HALF_WIDTH, maxX: o.x + MINE_HALF_WIDTH, minZ: o.z, maxZ: o.z + MINE_LENGTH },
    circle: null,
    obstacles: [
      ...mineWall(o, MINE_LAYER_Z[0]),
      ...mineWall(o, MINE_LAYER_Z[1]),
      ...PILLARS_LOCAL.map((p) => ({ x: o.x + p.x, z: o.z + p.z, r: p.r })),
    ],
  };
}

/** Round island surfaces for the Jungle and Swamp (Volcano Island keeps its own shape). */
export const ISLAND_RADIUS = 48;
export const ISLAND_CENTERS: Record<IslandId, { x: number; z: number }> = {
  volcano: { x: 0, z: 0 },
  jungle: { x: 2000, z: 0 },
  swamp: { x: 3000, z: 0 },
};
/** The big landmark in the middle of each outer island (giant tree / sunken temple). */
export const LANDMARK_RADIUS = 7;

const J = ISLAND_CENTERS.jungle;
const S = ISLAND_CENTERS.swamp;
const JUNGLE_TREES: Circle[] = [
  { x: J.x, z: J.z, r: LANDMARK_RADIUS },
  { x: J.x + 22, z: J.z + 18, r: 1.6 },
  { x: J.x - 20, z: J.z + 24, r: 1.6 },
  { x: J.x + 26, z: J.z - 20, r: 1.6 },
  { x: J.x - 20, z: J.z - 24, r: 1.6 },
  { x: J.x + 6, z: J.z + 36, r: 1.6 },
];
const SWAMP_SNAGS: Circle[] = [
  { x: S.x, z: S.z, r: LANDMARK_RADIUS },
  { x: S.x + 24, z: S.z + 16, r: 1.8 },
  { x: S.x - 22, z: S.z + 20, r: 1.8 },
  { x: S.x + 20, z: S.z - 26, r: 1.8 },
  { x: S.x - 24, z: S.z - 22, r: 1.8 },
  { x: S.x - 10, z: S.z + 36, r: 1.8 },
];

/**
 * Phase 6: the Crater Depths, a round lava cavern under the volcano. It only opens while the volcano
 * erupts (see eruption.ts): Magma Core rocks ring a central magma pillar and four lava pools.
 * It counts as a mine (PvP on, squads fight) and belongs to Volcano Island.
 */
export const CRATER_ORIGIN = { x: 1200, z: 0 } as const;
export const CRATER_RADIUS = 26;
const CR = CRATER_ORIGIN;
/** Solid lava pools (diagonals, radius 13) and the magma pillar in the middle. */
const CRATER_OBSTACLES: Circle[] = [
  { x: CR.x, z: CR.z, r: 4 },
  ...[45, 135, 225, 315].map((deg) => ({
    x: CR.x + Math.cos((deg * Math.PI) / 180) * 13,
    z: CR.z + Math.sin((deg * Math.PI) / 180) * 13,
    r: 2.5,
  })),
];
/** Where players land in the Volcano Mine when they leave the crater or it seals with them inside. */
export const CRATER_EXIT = { x: MINE_ORIGIN.x + 4, z: MINE_ORIGIN.z + 7 } as const;

/** Where boats land on the outer islands (west shore), and where players arrive. */
function dockOf(c: { x: number; z: number }) {
  return { dock: { x: c.x - ISLAND_RADIUS + 3, z: c.z }, arrive: { x: c.x - ISLAND_RADIUS + 7, z: c.z } };
}

export const REGIONS: Record<RegionId, RegionDef> = {
  volcano: {
    id: 'volcano',
    name: 'Volcano Island',
    kind: 'surface',
    island: 'volcano',
    pvp: false,
    origin: { x: 0, z: 0 },
    spawn: { x: 20, z: 0 },
    rect: null,
    circle: null,
    obstacles: [],
  },
  volcano_mine: mineRegion('volcano_mine', 'Volcano Mine', 'volcano'),
  jungle: {
    id: 'jungle',
    name: 'Jungle Isle',
    kind: 'surface',
    island: 'jungle',
    pvp: false,
    origin: { x: J.x, z: J.z },
    spawn: dockOf(J).arrive,
    rect: null,
    circle: { x: J.x, z: J.z, r: ISLAND_RADIUS },
    obstacles: JUNGLE_TREES,
  },
  jungle_mine: mineRegion('jungle_mine', 'Amber Mine', 'jungle'),
  swamp: {
    id: 'swamp',
    name: 'Swamp Isle',
    kind: 'surface',
    island: 'swamp',
    pvp: false,
    origin: { x: S.x, z: S.z },
    spawn: dockOf(S).arrive,
    rect: null,
    circle: { x: S.x, z: S.z, r: ISLAND_RADIUS },
    obstacles: SWAMP_SNAGS,
  },
  swamp_mine: mineRegion('swamp_mine', 'Sunken Mine', 'swamp'),
  crater: {
    id: 'crater',
    name: 'Crater Depths',
    kind: 'mine',
    island: 'volcano',
    pvp: true,
    origin: { x: CR.x, z: CR.z },
    spawn: { x: CR.x, z: CR.z - 20 },
    rect: null,
    circle: { x: CR.x, z: CR.z, r: CRATER_RADIUS },
    obstacles: CRATER_OBSTACLES,
  },
};

/** The surface and mine region of each island. */
export const ISLAND_REGIONS: Record<IslandId, { surface: RegionId; mine: RegionId }> = {
  volcano: { surface: 'volcano', mine: 'volcano_mine' },
  jungle: { surface: 'jungle', mine: 'jungle_mine' },
  swamp: { surface: 'swamp', mine: 'swamp_mine' },
};

/** Mine depth layer (1, 2 or 3 = boss chamber; 4 = the Crater Depths) of a world position in a mine region. */
export function mineLayer(region: RegionId, z: number): number {
  const r = REGIONS[region];
  if (r.kind !== 'mine') return 0;
  if (region === 'crater') return 4;
  const lz = z - r.origin.z;
  return lz < MINE_LAYER_Z[0] ? 1 : lz < MINE_LAYER_Z[1] ? 2 : 3;
}

/** Player body radius for obstacle collision. */
export const PLAYER_RADIUS = 0.6;

/**
 * Keep a position inside a region and out of its solids (client prediction and server correction).
 * Island: walkable circle + volcano. Mines: rectangle + obstacle circles.
 */
export function collideRegion(region: RegionId, x: number, z: number): { x: number; z: number } {
  const r = REGIONS[region];
  if (!r.rect && !r.circle) {
    const c = clampToIsland(x, z);
    return pushOutOfVolcano(c.x, c.z);
  }
  let px = x;
  let pz = z;
  if (r.rect) {
    px = Math.max(r.rect.minX + PLAYER_RADIUS, Math.min(r.rect.maxX - PLAYER_RADIUS, x));
    pz = Math.max(r.rect.minZ + PLAYER_RADIUS, Math.min(r.rect.maxZ - PLAYER_RADIUS, z));
  } else if (r.circle) {
    const dx = x - r.circle.x;
    const dz = z - r.circle.z;
    const d = Math.hypot(dx, dz);
    const max = r.circle.r - PLAYER_RADIUS;
    if (d > max) {
      px = r.circle.x + (dx / d) * max;
      pz = r.circle.z + (dz / d) * max;
    }
  }
  for (const o of r.obstacles) {
    const dx = px - o.x;
    const dz = pz - o.z;
    const d = Math.hypot(dx, dz);
    const min = o.r + PLAYER_RADIUS;
    if (d < min) {
      if (d < 1e-6) {
        px = o.x + min;
      } else {
        px = o.x + (dx / d) * min;
        pz = o.z + (dz / d) * min;
      }
    }
  }
  return { x: px, z: pz };
}

/** True if (x, z) is somewhere a player may stand in `region` (with `slack` blocks of tolerance). */
export function isWalkable(region: RegionId, x: number, z: number, slack = 0.05): boolean {
  const r = REGIONS[region];
  if (!r.rect && !r.circle) {
    return Math.hypot(x, z) <= WORLD_RADIUS + slack && !isInsideVolcano(x, z, slack);
  }
  if (r.rect && (x < r.rect.minX - slack || x > r.rect.maxX + slack || z < r.rect.minZ - slack || z > r.rect.maxZ + slack)) {
    return false;
  }
  if (r.circle && Math.hypot(x - r.circle.x, z - r.circle.z) > r.circle.r + slack) return false;
  return r.obstacles.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r + PLAYER_RADIUS - 0.35 - slack);
}

/**
 * True if a straight line from (x1, z1) to (x2, z2) in `region` misses every solid (crossbow bolts,
 * thrown bombs). On Volcano Island the volcano blocks; elsewhere the region's obstacles do.
 */
export function lineOfSight(region: RegionId, x1: number, z1: number, x2: number, z2: number): boolean {
  const r = REGIONS[region];
  const solids: readonly Circle[] = !r.rect && !r.circle ? [{ x: 0, z: 0, r: VOLCANO_RADIUS }] : r.obstacles;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len2 = dx * dx + dz * dz;
  for (const o of solids) {
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((o.x - x1) * dx + (o.z - z1) * dz) / len2)) : 0;
    const px = x1 + dx * t;
    const pz = z1 + dz * t;
    // A little smaller than the solid so shots that graze an edge still land.
    if (Math.hypot(o.x - px, o.z - pz) < o.r * 0.9) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
// Portals (cave entrances and exits)
// ---------------------------------------------------------------------------------------------

export interface PortalDef {
  id: string;
  name: string;
  /** Region and world position of the portal (players use it within PORTAL_RANGE). */
  region: RegionId;
  x: number;
  z: number;
  /** Where it takes you. */
  to: RegionId;
  toX: number;
  toZ: number;
  /** Phase 6: only usable while the crater is open (eruption phase 'open'). */
  eruptionOnly?: boolean;
}

export const PORTAL_RANGE = 3.5;

const CAVE_ANGLE = (97.5 * Math.PI) / 180;
const CAVE_R = VOLCANO_RADIUS + 0.8;

function minePortals(island: 'jungle' | 'swamp', name: string): PortalDef[] {
  const c = ISLAND_CENTERS[island];
  const mine = REGIONS[ISLAND_REGIONS[island].mine];
  const surface = ISLAND_REGIONS[island].surface;
  // The cave mouth sits at the foot of the landmark, on its north side.
  const inX = c.x;
  const inZ = c.z + LANDMARK_RADIUS + 1.3;
  return [
    { id: `${island}_mine_in`, name, region: surface, x: inX, z: inZ, to: mine.id, toX: mine.spawn.x, toZ: mine.spawn.z },
    { id: `${island}_mine_out`, name: 'Back to the surface', region: mine.id, x: mine.origin.x, z: mine.origin.z + 1.2, to: surface, toX: inX, toZ: inZ + 3 },
  ];
}

export const PORTALS: readonly PortalDef[] = [
  ...minePortals('jungle', 'Amber Mine'),
  ...minePortals('swamp', 'Sunken Mine'),
  {
    id: 'volcano_mine_in',
    name: 'Volcano Mine',
    region: 'volcano',
    x: Math.cos(CAVE_ANGLE) * CAVE_R,
    z: Math.sin(CAVE_ANGLE) * CAVE_R,
    to: 'volcano_mine',
    toX: REGIONS.volcano_mine.spawn.x,
    toZ: REGIONS.volcano_mine.spawn.z,
  },
  {
    id: 'volcano_mine_out',
    name: 'Back to the surface',
    region: 'volcano_mine',
    x: MO.x,
    z: MO.z + 1.2,
    to: 'volcano',
    toX: Math.cos(CAVE_ANGLE) * (CAVE_R + 3),
    toZ: Math.sin(CAVE_ANGLE) * (CAVE_R + 3),
  },
  // Phase 6: a crack in the Volcano Mine floor, a few steps past the entrance, opens during eruptions.
  {
    id: 'crater_in',
    name: 'Crater Depths',
    region: 'volcano_mine',
    x: MO.x,
    z: MO.z + 10,
    to: 'crater',
    toX: CR.x,
    toZ: CR.z - 20,
    eruptionOnly: true,
  },
  {
    id: 'crater_out',
    name: 'Back to the Volcano Mine',
    region: 'crater',
    x: CR.x,
    z: CR.z - 23.5,
    to: 'volcano_mine',
    toX: CRATER_EXIT.x,
    toZ: CRATER_EXIT.z,
  },
];

export const PORTAL_BY_ID: ReadonlyMap<string, PortalDef> = new Map(PORTALS.map((p) => [p.id, p]));

// ---------------------------------------------------------------------------------------------
// Islands, docks and travel (Phase 5)
// ---------------------------------------------------------------------------------------------

export interface IslandDef {
  id: IslandId;
  name: string;
  /** Total power needed to buy the boat ticket. */
  powerGate: number;
  /** One-time cash price of the boat ticket (0 = always open). */
  ticket: number;
  /** Where the dock (with its boat and Sail button) stands, in that island's surface region. */
  dock: { x: number; z: number };
  /** Where you arrive by boat. */
  arrive: { x: number; z: number };
}

const VOLCANO_DOCK_ANGLE = (202.5 * Math.PI) / 180;
export const ISLANDS: Record<IslandId, IslandDef> = {
  volcano: {
    id: 'volcano',
    name: 'Volcano Island',
    powerGate: 0,
    ticket: 0,
    dock: { x: Math.cos(VOLCANO_DOCK_ANGLE) * 51, z: Math.sin(VOLCANO_DOCK_ANGLE) * 51 },
    arrive: { x: Math.cos(VOLCANO_DOCK_ANGLE) * 47, z: Math.sin(VOLCANO_DOCK_ANGLE) * 47 },
  },
  jungle: { id: 'jungle', name: 'Jungle Isle', powerGate: 1_500, ticket: 250_000, ...dockOf(J) },
  swamp: { id: 'swamp', name: 'Swamp Isle', powerGate: 15_000, ticket: 25_000_000, ...dockOf(S) },
};

/** Use a dock (its Sail button) within this range. */
export const DOCK_RANGE = 8;

export type TravelRefusal = 'unknown' | 'not_at_dock' | 'same_island' | 'need_power' | 'too_poor';
/**
 * Can a player standing at (x, z) in `region` sail to `to`? Islands already unlocked need no ticket.
 * Returns null if yes; `willUnlock` tells the caller to charge the ticket.
 */
export function travelCheck(
  to: unknown,
  region: RegionId,
  x: number,
  z: number,
  unlocked: readonly string[],
  power: number,
  cash: number,
): { ok: true; willUnlock: boolean } | { ok: false; reason: TravelRefusal } {
  if (!isIslandId(to)) return { ok: false, reason: 'unknown' };
  const here = REGIONS[region];
  if (here.kind !== 'surface') return { ok: false, reason: 'not_at_dock' };
  const dock = ISLANDS[here.island].dock;
  if (Math.hypot(x - dock.x, z - dock.z) > DOCK_RANGE) return { ok: false, reason: 'not_at_dock' };
  if (here.island === to) return { ok: false, reason: 'same_island' };
  const def = ISLANDS[to];
  if (def.ticket === 0 || unlocked.includes(to)) return { ok: true, willUnlock: false };
  if (power < def.powerGate) return { ok: false, reason: 'need_power' };
  if (cash < def.ticket) return { ok: false, reason: 'too_poor' };
  return { ok: true, willUnlock: true };
}

// ---------------------------------------------------------------------------------------------
// Wild dinos (tamed by beating them)
// ---------------------------------------------------------------------------------------------

export interface WildSpawn {
  id: string;
  region: RegionId;
  island: IslandId;
  x: number;
  z: number;
}

/** Wild dino spots on an outer island: a ring of 8 at radius 30, between the rock rings' spokes. */
function ring(prefix: string, island: IslandId): WildSpawn[] {
  const c = ISLAND_CENTERS[island];
  return [22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((deg, i) => {
    const a = (deg * Math.PI) / 180;
    return { id: `${prefix}_${i + 1}`, region: ISLAND_REGIONS[island].surface, island, x: c.x + Math.cos(a) * 30, z: c.z + Math.sin(a) * 30 };
  });
}

/** One wild dino lives at each point; a new random species appears there after it is tamed. */
export const WILD_SPAWNS: readonly WildSpawn[] = [
  // Volcano Island: between the plots on the outer ring (skipping the dino shop and the dock).
  ...[22.5, 67.5, 112.5, 157.5, 292.5, 337.5].map((deg, i) => ({
    id: `wv_${i + 1}`,
    region: 'volcano' as RegionId,
    island: 'volcano' as IslandId,
    x: Math.cos((deg * Math.PI) / 180) * 45,
    z: Math.sin((deg * Math.PI) / 180) * 45,
  })),
  ...ring('wj', 'jungle'),
  ...ring('ws', 'swamp'),
];
/** Wild dinos wander this far from their spawn point. */
export const WILD_WANDER_RADIUS = 4;

// ---------------------------------------------------------------------------------------------
// Plots in world space
// ---------------------------------------------------------------------------------------------

/** World position of plot-local (x, z): plot centre + local rotated by the plot's rotY. */
export function plotLocalToWorld(plot: number, x: number, z: number): { x: number; z: number } {
  const p = plotLayout(plot);
  const c = Math.cos(p.rotY);
  const s = Math.sin(p.rotY);
  return { x: p.x + x * c + z * s, z: p.z - x * s + z * c };
}
