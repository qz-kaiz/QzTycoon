import {
  DINOS,
  DINO_BY_ID,
  PLOT_SIZE,
  PLOT_SLOTS,
  PLOT_ROAM_MAX,
  RARITIES,
  craftRefusal,
  dinoLevel,
  dinoPower,
  dustPrice,
  piecesNeeded,
  reviveRefusal,
  type DinoDef,
  type IslandId,
  type Rarity,
} from '@qztycoon/shared';
import { BARN } from './barn';

/** The owner's strongest dinos (those that roam the plot); ties broken by id so the set is stable. */
export interface RoamEntry {
  id: string;
  copies: number;
  power: number;
}
export function topDinos(dinos: Iterable<[string, number]>, n: number = PLOT_ROAM_MAX): RoamEntry[] {
  const out: RoamEntry[] = [];
  for (const [id, copies] of dinos) {
    if (!DINO_BY_ID.has(id)) continue;
    const level = dinoLevel(copies);
    if (level <= 0) continue;
    out.push({ id, copies: level, power: dinoPower(id, level) });
  }
  out.sort((a, b) => b.power - a.power || (a.id < b.id ? -1 : 1));
  return out.slice(0, Math.max(0, n));
}

// ---------------------------------------------------------------------------------------------
// Roaming inside a plot
// ---------------------------------------------------------------------------------------------

export interface Circle {
  x: number;
  z: number;
  r: number;
}

/** Keep-out circles for the machines, in plot-local space (the Fossil Lab and every slot). */
export const PLOT_AVOID: readonly Circle[] = [...Object.values(PLOT_SLOTS).map((s) => ({ x: s.x, z: s.z, r: 1.5 })), { x: BARN.x, z: BARN.z, r: BARN.r }];

/** Dinos stay this far inside the plot's walls. */
export const ROAM_MARGIN = 1.6;

/**
 * Pick a random walking target inside the plot square that stays off the machines. Falls back to
 * the best of the tries (never outside the square). `rand` returns [0, 1).
 */
export function pickRoamTarget(
  rand: () => number,
  half: number = PLOT_SIZE / 2,
  margin: number = ROAM_MARGIN,
  avoid: readonly Circle[] = PLOT_AVOID,
  out: { x: number; z: number } = { x: 0, z: 0 },
  tries = 8,
  extraRadius = 0.6,
): { x: number; z: number } {
  const lim = half - margin;
  let bestClear = -Infinity;
  let bx = 0;
  let bz = 0;
  for (let t = 0; t < tries; t++) {
    const x = (rand() * 2 - 1) * lim;
    const z = (rand() * 2 - 1) * lim;
    let clear = Infinity;
    for (const c of avoid) clear = Math.min(clear, Math.hypot(x - c.x, z - c.z) - c.r - extraRadius);
    if (clear >= 0) {
      out.x = x;
      out.z = z;
      return out;
    }
    if (clear > bestClear) {
      bestClear = clear;
      bx = x;
      bz = z;
    }
  }
  out.x = bx;
  out.z = bz;
  return out;
}

/** Shortest signed angle from a to b. */
export function angleDiff(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// ---------------------------------------------------------------------------------------------
// Dino-dex
// ---------------------------------------------------------------------------------------------

export const ISLAND_ORDER: readonly IslandId[] = ['volcano', 'jungle', 'swamp'];
export const ISLAND_NAMES: Record<IslandId, string> = { volcano: 'Volcano Island', jungle: 'Jungle Island', swamp: 'Swamp Island' };

export interface DexEntry {
  def: DinoDef;
  /** Copies owned (= level). */
  copies: number;
  pieces: number;
  /** Found = owned, or at least one piece dug up. Unfound entries are silhouettes. */
  found: boolean;
}
export interface DexGroup {
  island: IslandId;
  name: string;
  entries: DexEntry[];
  found: number;
}

/** Keep the full island discovery totals, and never match against a silhouette's name. */
export function filterDex(groups: readonly DexGroup[], rarity: Rarity | 'all', foundOnly: boolean, search: string): DexGroup[] {
  const query = search.trim().toLowerCase();
  return groups.map(g => ({
    ...g,
    entries: g.entries.filter(e =>
      (!foundOnly || e.found) && (rarity === 'all' || e.def.rarity === rarity) &&
      (!query || (e.found && (e.def.name.toLowerCase().includes(query) || e.def.meaning.toLowerCase().includes(query)))),
    ),
  }));
}

/** Found = owned now, or has dug-up pieces, or was ever owned (a stolen dino stays found). */
export function isFound(copies: number, pieces: number, everOwned = false): boolean {
  return copies > 0 || pieces > 0 || everOwned;
}

/** All species grouped by home island (volcano, jungle, swamp), rarest last within a group, optionally filtered. */
export function groupDex(
  dinos: ReadonlyMap<string, number> | Record<string, number>,
  fossils: ReadonlyMap<string, number> | Record<string, number>,
  rarity: Rarity | 'all' = 'all',
  everOwned: readonly string[] = [],
): DexGroup[] {
  const ever = new Set(everOwned);
  const get = (m: ReadonlyMap<string, number> | Record<string, number>, id: string): number => (m instanceof Map ? (m.get(id) ?? 0) : ((m as Record<string, number>)[id] ?? 0));
  const rank = (r: Rarity) => RARITIES.indexOf(r);
  const groups: DexGroup[] = ISLAND_ORDER.map((island) => ({ island, name: ISLAND_NAMES[island], entries: [], found: 0 }));
  for (const def of DINOS) {
    const g = groups.find((x) => x.island === def.home);
    if (!g) continue;
    const copies = get(dinos, def.id);
    const pieces = get(fossils, def.id);
    const found = isFound(copies, pieces, ever.has(def.id));
    if (found) g.found++;
    if (rarity !== 'all' && def.rarity !== rarity) continue;
    g.entries.push({ def, copies: dinoLevel(copies), pieces, found });
  }
  for (const g of groups) g.entries.sort((a, b) => rank(a.def.rarity) - rank(b.def.rarity) || a.def.name.localeCompare(b.def.name));
  return groups;
}

export function dexProgress(dinos: ReadonlyMap<string, number> | Record<string, number>, fossils: ReadonlyMap<string, number> | Record<string, number>, everOwned: readonly string[] = []): { found: number; total: number } {
  let found = 0;
  for (const g of groupDex(dinos, fossils, 'all', everOwned)) found += g.found;
  return { found, total: DINOS.length };
}

// ---------------------------------------------------------------------------------------------
// Fossil Lab rows
// ---------------------------------------------------------------------------------------------

export interface LabRow {
  def: DinoDef;
  pieces: number;
  need: number;
  copies: number;
  canRevive: boolean;
  /** Why not (shown on the button). */
  reviveBlock: string | null;
  canCraft: boolean;
  craftBlock: string | null;
  price: number;
}

/** One row per species with pieces or owned copies: full sets first, then by progress and rarity. */
export function labRows(
  dinos: ReadonlyMap<string, number> | Record<string, number>,
  fossils: ReadonlyMap<string, number> | Record<string, number>,
  dust: number,
): LabRow[] {
  const get = (m: ReadonlyMap<string, number> | Record<string, number>, id: string): number => (m instanceof Map ? (m.get(id) ?? 0) : ((m as Record<string, number>)[id] ?? 0));
  const rows: LabRow[] = [];
  for (const def of DINOS) {
    const pieces = get(fossils, def.id);
    const copies = dinoLevel(get(dinos, def.id));
    if (pieces <= 0 && copies <= 0) continue;
    const rv = reviveRefusal(def.id, pieces, copies);
    const cr = craftRefusal(def.id, pieces, copies, dust);
    rows.push({
      def,
      pieces,
      need: piecesNeeded(def.id),
      copies,
      canRevive: rv === null,
      reviveBlock: rv === 'max_level' ? 'Max level' : rv === 'not_enough_pieces' ? 'Need full set' : null,
      canCraft: cr === null && pieces < piecesNeeded(def.id),
      craftBlock: cr === 'max_level' ? 'Max level' : cr === 'too_little_dust' ? 'Not enough dust' : pieces >= piecesNeeded(def.id) ? 'Set complete' : null,
      price: dustPrice(def.id),
    });
  }
  const rank = (r: LabRow) => (r.canRevive ? 0 : 1);
  rows.sort((a, b) => rank(a) - rank(b) || b.pieces / b.need - a.pieces / a.need || RARITIES.indexOf(b.def.rarity) - RARITIES.indexOf(a.def.rarity) || a.def.name.localeCompare(b.def.name));
  return rows;
}

/** Banner text when you gain a dino: "New dino! Stegosaurus · Legendary · +1,000 power" or "Level 3! ...". */
export function gainBanner(id: string, level: number, rarityName: string): string {
  const def = DINO_BY_ID.get(id);
  const name = def?.name ?? id;
  const gain = dinoPower(id, level) - dinoPower(id, level - 1);
  const p = `+${gain.toLocaleString('en-US')} power`;
  return level <= 1 ? `New dino! ${name} · ${rarityName} · ${p}` : `Level ${level}! ${name} · ${p}`;
}

/** Fossil toast text. */
export function fossilToast(name: string, pieces: number, need: number, dust: number): string {
  if (pieces <= 0) return `Fossil: ${name} piece turned to dust (+${dust} dust)`;
  return `Fossil: ${name} piece ${pieces}/${need} (+${dust} dust)`;
}
