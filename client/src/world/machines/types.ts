import type * as THREE from 'three';

/** A built machine: a group in slot-local space plus optional animation and cleanup. */
export interface MachineModel {
  group: THREE.Group;
  /** Called every frame while the machine is on screen. */
  update?(dt: number, time: number): void;
  /** Furnace-like machines glow while there is something to smelt. */
  setActive?(active: boolean): void;
  /** Release materials/textures owned by this model (shared kit geometry is never disposed). */
  dispose?(): void;
}
