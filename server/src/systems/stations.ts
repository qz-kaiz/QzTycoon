/** Plot-local to world conversion and station distance checks. */
import { BUTTON_RANGE, PLOT_SLOTS, UPGRADE_BY_ID, plotLocalToWorld } from '@qztycoon/shared';

export { plotLocalToWorld };

/** World position of a named plot slot ('furnace', 'vault', or any upgrade's slot), or null. */
export function slotWorld(plot: number, slotId: string): { x: number; z: number } | null {
  const slot = PLOT_SLOTS[slotId];
  return slot ? plotLocalToWorld(plot, slot.x, slot.z) : null;
}

export function nearSlot(plot: number, slotId: string, x: number, z: number): boolean {
  const w = slotWorld(plot, slotId);
  return w !== null && Math.hypot(x - w.x, z - w.z) <= BUTTON_RANGE;
}

/** Slot an upgrade's button floats at. */
export function upgradeSlot(id: string): string | null {
  return UPGRADE_BY_ID.get(id)?.slot ?? null;
}
