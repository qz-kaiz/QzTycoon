import {
  DISCOVER_COUNT,
  ORES,
  ORE_IDS,
  buyRefusal,
  formatCash,
  visibleUpgrades,
  type BuyRefusal,
  type OreId,
  type UpgradeDef,
} from '@qztycoon/shared';

export type OreCounts = Partial<Record<OreId, number>>;

/** Cheapest visible upgrade the player can buy right now (for the HUD arrow), or null. */
export function cheapestAffordable(owned: ReadonlySet<string>, mined: OreCounts, cash: number, islands: readonly string[] = []): UpgradeDef | null {
  for (const u of visibleUpgrades(owned, islands)) if (buyRefusal(u.id, owned, mined, cash, islands) === null) return u;
  return null;
}

/** Total ore in a backpack. */
export function carriedTotal(carried: OreCounts): number {
  let n = 0;
  for (const id of ORE_IDS) n += carried[id] ?? 0;
  return n;
}

/** "8 Copper, 4 Stone" (empty string for an empty backpack). */
export function describeCarried(carried: OreCounts): string {
  return ORE_IDS.filter((id) => (carried[id] ?? 0) > 0)
    .map((id) => `${carried[id]} ${ORES[id].name}`)
    .join(', ');
}

export const MAX_INGOTS = 32;
/** How many ingots to show in the vault pile for a vault worth `vault` cash (log scale, 0..MAX_INGOTS). */
export function ingotPileCount(vault: number): number {
  if (!(vault >= 1)) return 0;
  return Math.min(MAX_INGOTS, 1 + Math.floor(Math.log10(vault + 1) * 5));
}

/** Layers of the ingot pyramid: columns x rows. Sums to MAX_INGOTS. */
export const PILE_LAYERS: readonly (readonly [number, number])[] = [
  [5, 3],
  [4, 2],
  [3, 2],
  [2, 1],
  [1, 1],
];

/** Slot `i` of the pile as grid coordinates: x/z offsets in ingot units (centred) and layer. */
export function pileSlot(i: number): { x: number; z: number; layer: number } {
  let n = i;
  for (let layer = 0; layer < PILE_LAYERS.length; layer++) {
    const [cols, rows] = PILE_LAYERS[layer]!;
    if (n < cols * rows) {
      return { x: (n % cols) - (cols - 1) / 2, z: Math.floor(n / cols) - (rows - 1) / 2, layer };
    }
    n -= cols * rows;
  }
  return { x: 0, z: 0, layer: PILE_LAYERS.length - 1 };
}

/** Which ore the pile ingots look like, from how rich the vault is. */
export function pileOre(vault: number, index: number): OreId {
  if (vault >= 100_000_000) return index % 3 === 0 ? 'magma_core' : 'gold';
  if (vault >= 2000) return index % 3 === 0 ? 'iron' : 'gold';
  if (vault >= 60) return index % 3 === 0 ? 'copper' : 'iron';
  return index % 2 === 0 ? 'stone' : 'copper';
}

export interface UpgradeButtonView {
  state: 'ready' | 'locked';
  /** Text on the coin face. */
  label: string;
  /** Call to action or reason for the info card. */
  action: string;
}

export function upgradeButtonView(u: UpgradeDef, refusal: BuyRefusal | null, mined: OreCounts): UpgradeButtonView {
  const price = formatCash(u.price);
  switch (refusal) {
    case null:
      return { state: 'ready', label: price, action: 'Click or press E to buy' };
    case 'not_discovered': {
      const ore = u.requiresDiscovered;
      if (ore) {
        const have = Math.min(DISCOVER_COUNT, mined[ore] ?? 0);
        return { state: 'locked', label: price, action: `Mine ${DISCOVER_COUNT} ${ORES[ore].name} by hand (${have}/${DISCOVER_COUNT})` };
      }
      return { state: 'locked', label: price, action: 'Not discovered yet' };
    }
    case 'too_poor':
      return { state: 'locked', label: price, action: `Need ${formatCash(u.price)}` };
    case 'locked':
      return { state: 'locked', label: price, action: 'Buy the earlier upgrade first' };
    case 'island_locked':
      return { state: 'locked', label: price, action: 'Unlock the island first' };
    default:
      return { state: 'locked', label: price, action: 'Not available' };
  }
}

/** Ores not yet discovered that the player has started mining or that still need hand-mining. */
export function discoveryProgress(mined: OreCounts): { ore: OreId; have: number }[] {
  const out: { ore: OreId; have: number }[] = [];
  for (const id of ORE_IDS) {
    const have = mined[id] ?? 0;
    if (have > 0 && have < DISCOVER_COUNT) out.push({ ore: id, have });
  }
  return out;
}

// ---------- Rock collision ----------

export const ROCK_COLLIDE_RADIUS = 1.45;
export const PLAYER_RADIUS = 0.5;

export interface Circle {
  x: number;
  z: number;
  solid: boolean;
}

/** Slide (x, z) out of any solid circles. Writes into `out`. */
export function pushOutOfCircles(x: number, z: number, circles: readonly Circle[], radius: number, out: { x: number; z: number }): void {
  const r = radius + PLAYER_RADIUS;
  for (let pass = 0; pass < 2; pass++) {
    for (const c of circles) {
      if (!c.solid) continue;
      const dx = x - c.x;
      const dz = z - c.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      const d = Math.sqrt(d2);
      if (d < 1e-4) {
        x = c.x + r;
        continue;
      }
      x = c.x + (dx / d) * r;
      z = c.z + (dz / d) * r;
    }
  }
  out.x = x;
  out.z = z;
}

// ---------- Screen-edge arrow ----------

export interface EdgeArrow {
  visible: boolean;
  x: number;
  y: number;
  /** Radians, screen space (0 = pointing right, y down). */
  angle: number;
}

/**
 * Where to draw an arrow pointing at a projected point. `ndcX/ndcY` are normalised device coords,
 * `behind` is true when the point is behind the camera. Hidden while the point is comfortably on screen.
 */
export function edgeArrow(ndcX: number, ndcY: number, behind: boolean, w: number, h: number, margin: number, out: EdgeArrow): EdgeArrow {
  let dx = ndcX;
  let dy = ndcY;
  if (behind) {
    dx = -dx;
    dy = -dy;
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) dy = -1;
  }
  const inner = 0.9;
  if (!behind && Math.abs(dx) <= inner && Math.abs(dy) <= inner) {
    out.visible = false;
    return out;
  }
  const maxX = 1 - (margin * 2) / w;
  const maxY = 1 - (margin * 2) / h;
  const s = Math.min(maxX / Math.max(Math.abs(dx), 1e-6), maxY / Math.max(Math.abs(dy), 1e-6));
  const nx = dx * s;
  const ny = dy * s;
  out.visible = true;
  out.x = (nx * 0.5 + 0.5) * w;
  out.y = (-ny * 0.5 + 0.5) * h;
  out.angle = Math.atan2(-dy * (h / 2), dx * (w / 2));
  return out;
}

/** Keep the edge arrow (and its label) clear of the weapon bar along the bottom and the buttons in the bottom-right corner. */
export function clearArrowOfBars(out: EdgeArrow, w: number, h: number): EdgeArrow {
  if (!out.visible) return out;
  const bottom = h - 120;
  if (out.y > bottom) out.y = bottom;
  if (out.x > w - 190 && out.y > h - 280) out.y = h - 280;
  return out;
}
