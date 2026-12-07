import {
  DINO_BY_ID,
  ISLANDS,
  ISLAND_CENTERS,
  ISLAND_IDS,
  ISLAND_REGIONS,
  RARITY_INFO,
  REGIONS,
  formatCash,
  isRegionId,
  travelCheck,
  type IslandId,
  type RegionId,
} from '@qztycoon/shared';

// ---------------------------------------------------------------------------------------------
// Which scene groups are drawn in which region
// ---------------------------------------------------------------------------------------------

export interface GroupVisibility {
  /** The surface group (sea, ground, decor, docks) to show, or null. */
  surface: IslandId | null;
  /** The mine group to show, or null. */
  mine: IslandId | null;
  /** The Crater Depths (Phase 6) are their own place: not a surface and not one of the island mines. */
  crater: boolean;
  /** Plots and the dino shop only exist on Volcano Island. */
  plots: boolean;
  shop: boolean;
}

/** Exactly one island surface or one mine is drawn; everything else is hidden. */
export function groupVisibility(region: RegionId | string): GroupVisibility {
  if (!isRegionId(region)) return { surface: 'volcano', mine: null, crater: false, plots: true, shop: true };
  if (region === 'crater') return { surface: null, mine: null, crater: true, plots: false, shop: false };
  const def = REGIONS[region];
  if (def.kind === 'mine') return { surface: null, mine: def.island, crater: false, plots: false, shop: false };
  return { surface: def.island, mine: null, crater: false, plots: def.island === 'volcano', shop: def.island === 'volcano' };
}

/** Is something that lives in `entityRegion` drawn and pickable for a viewer in `viewerRegion`? */
export function inViewerRegion(entityRegion: string, viewerRegion: string): boolean {
  return entityRegion === viewerRegion;
}

/** Centre of the region's island in world space (for the sun and sky). */
export function regionCenter(region: RegionId | string): { x: number; z: number } {
  if (!isRegionId(region)) return { x: 0, z: 0 };
  const def = REGIONS[region];
  return def.kind === 'mine' && region !== 'crater' ? { x: def.origin.x, z: def.origin.z + 60 } : { x: def.origin.x, z: def.origin.z };
}

// ---------------------------------------------------------------------------------------------
// Transitions
// ---------------------------------------------------------------------------------------------

export type TransitionKind = 'boat' | 'blink' | 'quick';
export interface Transition {
  kind: TransitionKind;
  /** ms to fade to black, ms to stay dark, ms to fade back. */
  inMs: number;
  holdMs: number;
  outMs: number;
}

/** The screen transition for a teleport. A missing `via` is a cave (blink). */
export function transitionFor(via: 'portal' | 'boat' | 'respawn' | undefined): Transition {
  switch (via) {
    case 'boat':
      return { kind: 'boat', inMs: 280, holdMs: 750, outMs: 450 };
    case 'respawn':
      return { kind: 'quick', inMs: 90, holdMs: 120, outMs: 350 };
    default:
      return { kind: 'blink', inMs: 0, holdMs: 60, outMs: 550 };
  }
}

// ---------------------------------------------------------------------------------------------
// Travel panel
// ---------------------------------------------------------------------------------------------

export type TravelState = 'here' | 'sail' | 'buy_sail' | 'need_power' | 'too_poor' | 'not_at_dock';

export interface TravelCard {
  id: IslandId;
  name: string;
  icon: string;
  state: TravelState;
  /** The main button can be pressed. */
  enabled: boolean;
  /** Button label. */
  label: string;
  locked: boolean;
  power: number;
  powerGate: number;
  /** 0..1 progress toward the power gate. */
  powerFrac: number;
  ticket: number;
  canAfford: boolean;
}

const ISLAND_ICONS: Record<IslandId, string> = { volcano: '🌋', jungle: '🌴', swamp: '🐸' };

/** One card per island, with the state `travelCheck` gives for a player standing at (x, z). */
export function travelCards(region: RegionId, x: number, z: number, unlocked: readonly string[], power: number, cash: number): TravelCard[] {
  return ISLAND_IDS.map((id) => {
    const def = ISLANDS[id];
    const open = def.ticket === 0 || unlocked.includes(id);
    const base = {
      id,
      name: def.name,
      icon: ISLAND_ICONS[id],
      locked: !open,
      power,
      powerGate: def.powerGate,
      powerFrac: def.powerGate > 0 ? Math.max(0, Math.min(1, power / def.powerGate)) : 1,
      ticket: def.ticket,
      canAfford: cash >= def.ticket,
    };
    const check = travelCheck(id, region, x, z, unlocked, power, cash);
    if (check.ok) {
      return check.willUnlock
        ? { ...base, state: 'buy_sail' as const, enabled: true, label: `Buy ticket & sail · ${formatCash(def.ticket)}` }
        : { ...base, state: 'sail' as const, enabled: true, label: 'Sail' };
    }
    switch (check.reason) {
      case 'same_island':
        return { ...base, state: 'here' as const, enabled: false, label: 'You are here' };
      case 'need_power':
        return { ...base, state: 'need_power' as const, enabled: false, label: `Need ${def.powerGate.toLocaleString('en-US')} power` };
      case 'too_poor':
        return { ...base, state: 'too_poor' as const, enabled: false, label: `Need ${formatCash(def.ticket)}` };
      default:
        return { ...base, state: 'not_at_dock' as const, enabled: false, label: 'Walk to the dock' };
    }
  });
}

// ---------------------------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------------------------

/** "Jungle Isle" with a sub line naming the mine when underground. */
export function placeChip(region: RegionId | string): { title: string; sub: string | null; mine: boolean } {
  if (!isRegionId(region)) return { title: ISLANDS.volcano.name, sub: null, mine: false };
  const def = REGIONS[region];
  return { title: ISLANDS[def.island].name, sub: def.kind === 'mine' ? def.name : null, mine: def.kind === 'mine' };
}

export interface GoalLine {
  text: string;
  /** 0..1 progress of the power gate. */
  frac: number;
}

/** The next island still locked, with the power progress ("Next: Jungle Isle · 1,234 / 1,500 power"). */
export function nextGoal(islands: readonly string[], power: number): GoalLine | null {
  for (const id of ISLAND_IDS) {
    const def = ISLANDS[id];
    if (def.ticket === 0 || islands.includes(id)) continue;
    const frac = Math.max(0, Math.min(1, power / def.powerGate));
    if (power >= def.powerGate) return { text: `Next: ${def.name} · power ready, ticket ${formatCash(def.ticket)}`, frac: 1 };
    return { text: `Next: ${def.name} · ${Math.floor(power).toLocaleString('en-US')} / ${def.powerGate.toLocaleString('en-US')} power`, frac };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Wild dinos
// ---------------------------------------------------------------------------------------------

export interface WildLabel {
  text: string;
  /** Rarity colour (hex). */
  color: number;
  rarity: string;
}

/** "Wild Velociraptor" in its rarity colour. */
export function wildLabel(species: string): WildLabel {
  const def = DINO_BY_ID.get(species);
  if (!def) return { text: 'Wild Dino', color: 0xffffff, rarity: '' };
  const info = RARITY_INFO[def.rarity];
  return { text: `Wild ${def.name}`, color: info.color, rarity: info.name };
}

export const WILD_HINT = 'Beat it in a fight to tame it. It only fights back.';

/** Banner for the player who tamed a wild dino. */
export function tamedBanner(name: string, level: number, dust: number | undefined): string {
  let text = `You tamed a wild ${name}!`;
  if (level > 1) text += ` Level ${level}`;
  if (dust && dust > 0) text += ` · +${dust.toLocaleString('en-US')} bone dust`;
  return text;
}

/** The island whose surface a region is (for sun and fog), by region. */
export function surfaceOf(island: IslandId): RegionId {
  return ISLAND_REGIONS[island].surface;
}

/**
 * Which way the player faces after a teleport: toward the island on a boat landing, away from the
 * island centre when stepping out of a cave onto a surface, and down the mine's long axis (+z)
 * when entering a mine.
 */
export function arrivalYaw(region: RegionId | string, x: number, z: number, via: 'portal' | 'boat' | 'respawn' | undefined): number {
  if (!isRegionId(region)) return 0;
  const def = REGIONS[region];
  if (def.kind === 'mine') return 0;
  const c = ISLAND_CENTERS[def.island];
  const dx = x - c.x;
  const dz = z - c.z;
  if (dx === 0 && dz === 0) return 0;
  return via === 'boat' ? Math.atan2(-dx, -dz) : Math.atan2(dx, dz);
}
