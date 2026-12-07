import { PLOT_SLOTS, UPGRADE_BY_ID, UPGRADES, type OreId } from '@qztycoon/shared';
import { buildEnchanter } from './enchanter';
import { buildSaddleWorkshop } from './saddleWorkshop';
import { buildTower } from './tower';
import { buildWeaponRack } from './weaponRack';
import { buildAutoCollector } from './autoCollector';
import { buildGrandForge } from './grandForge';
import { buildEmberAnvil, buildEmberBellows } from './emberMachines';
import { buildConveyor } from './conveyor';
import { buildDropper } from './dropper';
import { buildFossilLab } from './fossilLab';
import { buildFurnace } from './furnace';
import { buildSmelterLine } from './smelterLine';
import { buildBackpackBench, buildPickaxeBench } from './tools';
import type { MachineModel } from './types';
import { buildWasher } from './washer';

/** Slots that exist from the moment a plot is claimed, with the model to show before any upgrade. */
const BASE_IDS: Record<string, string> = { furnace: 'furnace_1', pickaxe: 'pickaxe_1', backpack: 'backpack_1', fossil_lab: 'fossil_lab' };

/** Chain order of upgrade ids for a slot. */
export function chainFor(slot: string): string[] {
  return UPGRADES.filter((u) => u.slot === slot).map((u) => u.id);
}

/** The upgrade id whose model a slot should show given what is owned (null = nothing built there). */
export function slotModelId(slot: string, owned: ReadonlySet<string>): string | null {
  // Ember-shop machines are not upgrades: `owned` carries the player's Ember items for them.
  if (slot === 'ember_anvil' || slot === 'ember_bellows') return owned.has(slot) ? slot : null;
  let best: string | null = BASE_IDS[slot] ?? null;
  for (const id of chainFor(slot)) if (owned.has(id)) best = id;
  return best;
}

function tierOf(id: string): number {
  return Number(/_(\d)$/.exec(id)?.[1] ?? 1);
}

/** Build the model for an upgrade id (or a base id like "furnace_1"). Returns null for ids without a model. */
export function buildModelFor(id: string): MachineModel | null {
  const def = UPGRADE_BY_ID.get(id);
  const slot = def?.slot ?? id.replace(/_\d$/, '');
  const at = PLOT_SLOTS[slot];
  if (id.startsWith('furnace_')) return buildFurnace(tierOf(id));
  if (id.startsWith('pickaxe_')) return buildPickaxeBench(tierOf(id));
  if (id.startsWith('backpack_')) return buildBackpackBench(tierOf(id));
  if (id === 'conveyor') return at ? buildConveyor(at.x, at.z) : null;
  if (id === 'enchanter') return buildEnchanter();
  if (id === 'saddle_workshop') return buildSaddleWorkshop();
  if (id === 'war_hammer') return buildWeaponRack(false);
  if (id === 'crossbow') return buildWeaponRack(true);
  if (def?.dropperOre && slot.startsWith('tower_')) {
    // One floor per dropper in the chain, bought in order.
    const chain = UPGRADES.filter((u) => u.slot === slot && u.dropperOre);
    const floors = chain.findIndex((u) => u.id === id) + 1;
    return buildTower(chain.map((u) => u.dropperOre as OreId), floors, def.dropperRate ?? 1);
  }
  if (def?.dropperOre) return buildDropper(def.dropperOre as OreId, def.dropperRate ?? 1, (at?.z ?? 0) > 6 ? 3.6 : 1.1);
  if (id === 'fossil_lab') return buildFossilLab();
  if (id === 'washer') return buildWasher();
  if (id === 'auto_collector') return buildAutoCollector();
  if (id === 'smelter_line') return buildSmelterLine();
  if (id === 'grand_forge') return buildGrandForge();
  if (id === 'ember_anvil') return buildEmberAnvil();
  if (id === 'ember_bellows') return buildEmberBellows();
  return null;
}
