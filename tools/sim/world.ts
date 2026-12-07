/**
 * Static world data for the sim, built from shared/world.ts, economy.ts and combat.ts: the areas a
 * player can work in, their rocks, monsters and wild dino spots, and walking distances.
 *
 * APPROXIMATION (walking): paths are straight lines with three detours: around the volcano on Volcano
 * Island, around the landmark (giant tree / sunken temple) on the outer islands, and through the
 * central gap of a mine's rock walls (local z = 40 and 80). Pillars, trees, plots and other players
 * are ignored, and the player is assumed to stop `APPROACH` blocks short of what they walk to. The
 * sim slows walking by WALK_EFFICIENCY on top of that, for steering, camera and small detours.
 */
import {
  CRATER_ORIGIN,
  DINO_SHOP_POS,
  ISLANDS,
  LANDMARK_RADIUS,
  MINE_LAYER_Z,
  MOBS,
  MOB_SPAWNS,
  PLAYER_RADIUS,
  PORTAL_BY_ID,
  REGIONS,
  ROCK_COUNT,
  VOLCANO_RADIUS,
  WILD_SPAWNS,
  plotLayout,
  rockLayout,
  type IslandId,
  type MobSpawn,
  type RegionId,
} from '@qztycoon/shared';

export interface Pt {
  region: RegionId;
  x: number;
  z: number;
}

export type AreaId = 'v_surf' | 'v_mine' | 'j_surf' | 'j_mine' | 's_surf' | 's_mine';
export const AREA_IDS: readonly AreaId[] = ['v_surf', 'v_mine', 'j_surf', 'j_mine', 's_surf', 's_mine'];

export const AREA_NAMES: Record<AreaId | 'crater', string> = {
  v_surf: 'Volcano Island',
  v_mine: 'Volcano Mine',
  j_surf: 'Jungle Isle',
  j_mine: 'Amber Mine',
  s_surf: 'Swamp Isle',
  s_mine: 'Sunken Mine',
  crater: 'Crater Depths',
};

/** Blocks short of a target the player stops (rocks: MINE_RANGE 4; portals 3.5; docks 8; wild dinos: melee 3 + body). */
export const APPROACH = { rock: 3, portal: 3, dock: 7, wild: 3, shop: 10 } as const;

export interface RockInfo {
  index: number;
  /** Mine layer (1, 2, 3 = boss chamber) or 0 on a surface. */
  layer: number;
  /** Monster spawn ids that fight you when you mine here (APPROXIMATION: within aggro range + GUARD_SLACK). */
  guards: string[];
}

export interface AreaDef {
  id: AreaId;
  island: IslandId;
  region: RegionId;
  kind: 'surface' | 'mine';
  /** Rocks in tour order (by angle on surfaces, by depth in mines). */
  rocks: RockInfo[];
  /** Indices into WILD_SPAWNS (surfaces only). */
  wild: number[];
  /** Where you start working (mine spawn, or the boat's arrival point; home for Volcano Island). */
  entry: Pt;
  /**
   * One-way trip from home to `entry`: blocks walked on surfaces, boat trips and portals used.
   * (Mine legs inside the area are part of the lap.)
   */
  surfaceWalk: number;
  sails: number;
  portals: number;
}

/** A monster engages you at a rock when its spawn is within its aggro range + this (it wanders 2.5). */
export const GUARD_SLACK = 5;

const VOLCANO_DISC = VOLCANO_RADIUS + PLAYER_RADIUS;
const LANDMARK_DISC = LANDMARK_RADIUS + PLAYER_RADIUS;
/** Half-width of the gap in a mine's rock walls that a player fits through. */
const GAP_HALF = 3;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Shortest path from a to b around a solid disc (centre c, radius r); straight if the line misses it. */
function aroundDisc(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, r: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const len = Math.sqrt(len2);
  const t = len2 > 0 ? clamp(((cx - ax) * dx + (cz - az) * dz) / len2, 0, 1) : 0;
  if (Math.hypot(ax + dx * t - cx, az + dz * t - cz) >= r) return len;
  const da = Math.max(r + 1e-6, Math.hypot(ax - cx, az - cz));
  const db = Math.max(r + 1e-6, Math.hypot(bx - cx, bz - cz));
  const cos = clamp(((ax - cx) * (bx - cx) + (az - cz) * (bz - cz)) / (da * db), -1, 1);
  const theta = Math.acos(cos);
  const arc = theta - Math.acos(r / da) - Math.acos(r / db);
  return Math.sqrt(da * da - r * r) + Math.sqrt(db * db - r * r) + r * Math.max(0, arc);
}

/** Mine path: straight within a layer, through the central gap (|x| <= 3) of every wall in between. */
function mineDist(region: RegionId, ax: number, az: number, bx: number, bz: number): number {
  const o = REGIONS[region].origin;
  const walls = MINE_LAYER_Z.map((w) => o.z + w).filter((w) => w > Math.min(az, bz) && w < Math.max(az, bz));
  if (az > bz) walls.reverse();
  let cx = ax;
  let cz = az;
  let d = 0;
  for (const wz of walls) {
    const t = (wz - cz) / (bz - cz);
    const gx = clamp(cx + (bx - cx) * t, o.x - GAP_HALF, o.x + GAP_HALF);
    d += Math.hypot(gx - cx, wz - cz);
    cx = gx;
    cz = wz;
  }
  return d + Math.hypot(bx - cx, bz - cz);
}

/** Crater: along the ring of Magma Core rocks (radius 19) between two ring points, else straight. */
function craterDist(ax: number, az: number, bx: number, bz: number): number {
  const ra = Math.hypot(ax - CRATER_ORIGIN.x, az - CRATER_ORIGIN.z);
  const rb = Math.hypot(bx - CRATER_ORIGIN.x, bz - CRATER_ORIGIN.z);
  if (ra > 16 && ra < 22 && rb > 16 && rb < 22) {
    const a1 = Math.atan2(az - CRATER_ORIGIN.z, ax - CRATER_ORIGIN.x);
    const a2 = Math.atan2(bz - CRATER_ORIGIN.z, bx - CRATER_ORIGIN.x);
    let da = Math.abs(a1 - a2);
    if (da > Math.PI) da = 2 * Math.PI - da;
    return Math.max(Math.hypot(bx - ax, bz - az), ((ra + rb) / 2) * da);
  }
  return Math.hypot(bx - ax, bz - az);
}

/** Walking distance (blocks) between two points of the same region. */
export function walkDist(a: Pt, b: Pt): number {
  if (a.region !== b.region) throw new Error(`walkDist across regions: ${a.region} -> ${b.region}`);
  const r = REGIONS[a.region];
  if (a.region === 'volcano') return aroundDisc(a.x, a.z, b.x, b.z, 0, 0, VOLCANO_DISC);
  if (a.region === 'crater') return craterDist(a.x, a.z, b.x, b.z);
  if (r.kind === 'mine') return mineDist(a.region, a.x, a.z, b.x, b.z);
  return aroundDisc(a.x, a.z, b.x, b.z, r.origin.x, r.origin.z, LANDMARK_DISC);
}

// ---------------------------------------------------------------------------------------------
// Fixed points
// ---------------------------------------------------------------------------------------------

function portal(id: string): Pt {
  const p = PORTAL_BY_ID.get(id);
  if (!p) throw new Error(`no portal ${id}`);
  return { region: p.region, x: p.x, z: p.z };
}
function portalTo(id: string): Pt {
  const p = PORTAL_BY_ID.get(id);
  if (!p) throw new Error(`no portal ${id}`);
  return { region: p.to, x: p.toX, z: p.toZ };
}

/** Where the plot owner stands to use the furnace, vault and Fossil Lab (all within BUTTON_RANGE of the plot's spawn point). */
export function homePoint(plot: number): Pt {
  const l = plotLayout(plot);
  return { region: 'volcano', x: l.spawnX, z: l.spawnZ };
}

export const POINTS = {
  volcanoDock: { region: 'volcano', ...ISLANDS.volcano.dock } as Pt,
  volcanoArrive: { region: 'volcano', ...ISLANDS.volcano.arrive } as Pt,
  shop: { region: 'volcano', x: DINO_SHOP_POS.x, z: DINO_SHOP_POS.z } as Pt,
  volcanoMineIn: portal('volcano_mine_in'),
  volcanoMineSpawn: portalTo('volcano_mine_in'),
  volcanoMineOut: portal('volcano_mine_out'),
  volcanoMineOutTo: portalTo('volcano_mine_out'),
  crack: portal('crater_in'),
  craterSpawn: portalTo('crater_in'),
  craterOut: portal('crater_out'),
  craterExit: portalTo('crater_out'),
  mineIn: { jungle: portal('jungle_mine_in'), swamp: portal('swamp_mine_in') },
  mineSpawn: { jungle: portalTo('jungle_mine_in'), swamp: portalTo('swamp_mine_in') },
  mineOut: { jungle: portal('jungle_mine_out'), swamp: portal('swamp_mine_out') },
  mineOutTo: { jungle: portalTo('jungle_mine_out'), swamp: portalTo('swamp_mine_out') },
  arrive: { jungle: { region: 'jungle', ...ISLANDS.jungle.arrive } as Pt, swamp: { region: 'swamp', ...ISLANDS.swamp.arrive } as Pt },
  dock: { jungle: { region: 'jungle', ...ISLANDS.jungle.dock } as Pt, swamp: { region: 'swamp', ...ISLANDS.swamp.dock } as Pt },
};

export function rockPt(index: number): Pt {
  const r = rockLayout(index);
  return { region: r.region, x: r.x, z: r.z };
}
export function wildPt(i: number): Pt {
  const w = WILD_SPAWNS[i]!;
  return { region: w.region, x: w.x, z: w.z };
}
export const MOB_BY_ID: ReadonlyMap<string, MobSpawn> = new Map(MOB_SPAWNS.map((m) => [m.id, m]));
export function mobPt(id: string): Pt {
  const m = MOB_BY_ID.get(id)!;
  return { region: m.region, x: m.x, z: m.z };
}

/** Rocks of the Crater Depths (Magma Core). */
export const CRATER_ROCKS: readonly number[] = Array.from({ length: ROCK_COUNT }, (_, i) => i).filter((i) => rockLayout(i).region === 'crater');

// ---------------------------------------------------------------------------------------------
// Areas
// ---------------------------------------------------------------------------------------------

function mineLayerOf(region: RegionId, z: number): number {
  const lz = z - REGIONS[region].origin.z;
  return lz < MINE_LAYER_Z[0] ? 1 : lz < MINE_LAYER_Z[1] ? 2 : 3;
}

function buildArea(id: AreaId, island: IslandId, kind: 'surface' | 'mine', plot: number): AreaDef {
  const region: RegionId = kind === 'mine' ? (island === 'volcano' ? 'volcano_mine' : island === 'jungle' ? 'jungle_mine' : 'swamp_mine') : island;
  const home = homePoint(plot);
  const centre = REGIONS[region].origin;
  const mobs = MOB_SPAWNS.filter((m) => m.region === region);
  const rocks: RockInfo[] = [];
  for (let i = 0; i < ROCK_COUNT; i++) {
    const r = rockLayout(i);
    if (r.region !== region) continue;
    const guards =
      kind === 'mine'
        ? mobs.filter((m) => Math.hypot(m.x - r.x, m.z - r.z) <= MOBS[m.kind].aggroRange + GUARD_SLACK).map((m) => m.id)
        : [];
    rocks.push({ index: i, layer: kind === 'mine' ? mineLayerOf(region, r.z) : 0, guards });
  }
  if (kind === 'surface') {
    const ang = (i: number) => {
      const r = rockLayout(i);
      return Math.atan2(r.z - centre.z, r.x - centre.x);
    };
    rocks.sort((a, b) => ang(a.index) - ang(b.index));
  } else {
    rocks.sort((a, b) => rockLayout(a.index).z - rockLayout(b.index).z || rockLayout(a.index).x - rockLayout(b.index).x);
  }
  const wild = kind === 'surface' ? WILD_SPAWNS.map((w, i) => (w.region === region ? i : -1)).filter((i) => i >= 0) : [];

  // Route from home to the area's entry point.
  let entry: Pt = home;
  let surfaceWalk = 0;
  let sails = 0;
  let portals = 0;
  if (island === 'volcano') {
    if (kind === 'mine') {
      surfaceWalk = Math.max(0, walkDist(home, POINTS.volcanoMineIn) - APPROACH.portal);
      portals = 1;
      entry = POINTS.volcanoMineSpawn;
    }
  } else {
    surfaceWalk = Math.max(0, walkDist(home, POINTS.volcanoDock) - APPROACH.dock);
    sails = 1;
    entry = POINTS.arrive[island];
    if (kind === 'mine') {
      surfaceWalk += Math.max(0, walkDist(POINTS.arrive[island], POINTS.mineIn[island]) - APPROACH.portal);
      portals = 1;
      entry = POINTS.mineSpawn[island];
    }
  }
  return { id, island, region, kind, rocks, wild, entry, surfaceWalk, sails, portals };
}

export function buildAreas(plot: number): Record<AreaId, AreaDef> {
  return {
    v_surf: buildArea('v_surf', 'volcano', 'surface', plot),
    v_mine: buildArea('v_mine', 'volcano', 'mine', plot),
    j_surf: buildArea('j_surf', 'jungle', 'surface', plot),
    j_mine: buildArea('j_mine', 'jungle', 'mine', plot),
    s_surf: buildArea('s_surf', 'swamp', 'surface', plot),
    s_mine: buildArea('s_mine', 'swamp', 'mine', plot),
  };
}

export function areaOfRegion(region: RegionId): AreaId | null {
  switch (region) {
    case 'volcano':
      return 'v_surf';
    case 'volcano_mine':
      return 'v_mine';
    case 'jungle':
      return 'j_surf';
    case 'jungle_mine':
      return 'j_mine';
    case 'swamp':
      return 's_surf';
    case 'swamp_mine':
      return 's_mine';
    default:
      return null;
  }
}
