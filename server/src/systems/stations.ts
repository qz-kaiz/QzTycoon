/** Plot-local to world conversion and station distance checks. */
import { BUTTON_RANGE, PLOT_SLOTS, UPGRADE_BY_ID, plotLayout } from '@qztycoon/shared';

/** World position of plot-local (x, z): plot centre + local rotated by the plot's rotY. (Candidate for shared/logic.ts.) */
export function plotLocalToWorld(plot: number, x: number, z: number): { x: number; z: number } {
  const p = plotLayout(plot);
  const c = Math.cos(p.rotY);
  const s = Math.sin(p.rotY);
  return { x: p.x + x * c + z * s, z: p.z - x * s + z * c };
}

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
