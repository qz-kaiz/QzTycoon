/**
 * World v1 (Phase 4): regions, portals, collision and the volcano mine layout.
 *
 * One game room holds every region of an island group. Regions sit at different world offsets
 * (the volcano mine is 1000 blocks east of the island) and a player is always in exactly one
 * region (`PlayerStateShape.region`). Clients render only the region the local player is in.
 * Both sides use these helpers so prediction and server validation agree.
 */
import { VOLCANO_RADIUS, WORLD_RADIUS } from './constants';
import { clampToIsland, pushOutOfVolcano, isInsideVolcano, plotLayout } from './logic';

export type RegionId = 'volcano' | 'volcano_mine';
export const REGION_IDS: readonly RegionId[] = ['volcano', 'volcano_mine'];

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
  /** PvP is on everywhere in this region (mines). Surfaces allow PvP only on unprotected plots. */
  pvp: boolean;
  /** World position of the region's local origin. */
  origin: { x: number; z: number };
  /** Where players arrive (world). */
  spawn: { x: number; z: number };
  /** Rectangular bounds in world coords (mines), or null for the round island. */
  rect: { minX: number; maxX: number; minZ: number; maxZ: number } | null;
  /** Solid circles in world coords (pillars, rock walls). The island's volcano is handled separately. */
  obstacles: readonly Circle[];
}

/** The volcano mine: a long cavern, entrance at local z = 0, boss chamber at the far end. */
export const MINE_ORIGIN = { x: 1000, z: 0 } as const;
const MO = MINE_ORIGIN;
const MINE_HALF_WIDTH = 22;
const MINE_LENGTH = 118;
/** Depth bands of the mine (local z): layer 1 below 40, layer 2 below 80, boss chamber beyond. */
export const MINE_LAYER_Z = [40, 80] as const;

function mineWall(z: number): Circle[] {
  // A rock wall across the cavern with a gap from x = -4 to 4 (a chokepoint).
  const out: Circle[] = [];
  for (let x = -MINE_HALF_WIDTH; x <= -6; x += 4) out.push({ x: MO.x + x, z: MO.z + z, r: 2.4 });
  for (let x = 6; x <= MINE_HALF_WIDTH; x += 4) out.push({ x: MO.x + x, z: MO.z + z, r: 2.4 });
  return out;
}

const MINE_PILLARS: Circle[] = [
  { x: MO.x - 12, z: MO.z + 20, r: 2.5 },
  { x: MO.x + 12, z: MO.z + 24, r: 2.5 },
  { x: MO.x - 8, z: MO.z + 58, r: 2.5 },
  { x: MO.x + 9, z: MO.z + 64, r: 2.5 },
  { x: MO.x - 15, z: MO.z + 94, r: 3 },
  { x: MO.x + 15, z: MO.z + 94, r: 3 },
];

export const REGIONS: Record<RegionId, RegionDef> = {
  volcano: {
    id: 'volcano',
    name: 'Volcano Island',
    kind: 'surface',
    pvp: false,
    origin: { x: 0, z: 0 },
    spawn: { x: 20, z: 0 },
    rect: null,
    obstacles: [],
  },
  volcano_mine: {
    id: 'volcano_mine',
    name: 'Volcano Mine',
    kind: 'mine',
    pvp: true,
    origin: { x: MO.x, z: MO.z },
    spawn: { x: MO.x, z: MO.z + 5 },
    rect: { minX: MO.x - MINE_HALF_WIDTH, maxX: MO.x + MINE_HALF_WIDTH, minZ: MO.z, maxZ: MO.z + MINE_LENGTH },
    obstacles: [...mineWall(MINE_LAYER_Z[0]), ...mineWall(MINE_LAYER_Z[1]), ...MINE_PILLARS],
  },
};

/** Mine depth layer (1, 2 or 3 = boss chamber) of a world position in a mine region. */
export function mineLayer(region: RegionId, z: number): number {
  const r = REGIONS[region];
  if (r.kind !== 'mine') return 0;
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
  if (!r.rect) {
    const c = clampToIsland(x, z);
    return pushOutOfVolcano(c.x, c.z);
  }
  let px = Math.max(r.rect.minX + PLAYER_RADIUS, Math.min(r.rect.maxX - PLAYER_RADIUS, x));
  let pz = Math.max(r.rect.minZ + PLAYER_RADIUS, Math.min(r.rect.maxZ - PLAYER_RADIUS, z));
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
  if (!r.rect) {
    return Math.hypot(x, z) <= WORLD_RADIUS + slack && !isInsideVolcano(x, z, slack);
  }
  if (x < r.rect.minX - slack || x > r.rect.maxX + slack || z < r.rect.minZ - slack || z > r.rect.maxZ + slack) {
    return false;
  }
  return r.obstacles.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r + PLAYER_RADIUS - 0.35 - slack);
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
}

export const PORTAL_RANGE = 3.5;

const CAVE_ANGLE = (97.5 * Math.PI) / 180;
const CAVE_R = VOLCANO_RADIUS + 0.8;

export const PORTALS: readonly PortalDef[] = [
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
];

export const PORTAL_BY_ID: ReadonlyMap<string, PortalDef> = new Map(PORTALS.map((p) => [p.id, p]));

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
