import * as THREE from 'three';
import { ORES, type OreId } from '@qztycoon/shared';
import { block, C, cyl, mat } from '../blocks';
import type { MachineModel } from './types';

/** A funnel-shaped hopper on legs with a plunger that thunks down once per drop. Spout faces -z (the belt). */
export function buildDropper(ore: OreId, rate: number, spoutLen = 1.1): MachineModel {
  const g = new THREE.Group();
  const col = ORES[ore].color;
  const iron = mat(C.ironDark);
  const metal = mat(C.iron);
  const oreMat = mat(col, 0.25);
  for (const [x, z] of [
    [-0.7, -0.7],
    [0.7, -0.7],
    [-0.7, 0.7],
    [0.7, 0.7],
  ] as const) {
    g.add(block(0.22, 1.6, 0.22, iron, x, 0.8, z, 0.05));
  }
  g.add(block(1.9, 0.2, 1.9, iron, 0, 1.55, 0));
  // Hopper: three stacked, shrinking slabs.
  g.add(block(1.9, 0.5, 1.9, metal, 0, 1.9, 0, 0.1));
  g.add(block(1.5, 0.5, 1.5, metal, 0, 2.4, 0, 0.1));
  g.add(block(1.1, 0.5, 1.1, metal, 0, 2.9, 0, 0.1));
  g.add(block(1.5, 0.1, 1.5, oreMat, 0, 3.17, 0, 0.04));
  for (const x of [-0.6, 0.1, 0.55]) g.add(block(0.32, 0.4, 0.32, oreMat, x, 3.3, x * -0.4, 0.08));
  // Spout toward the belt.
  g.add(block(0.5, 0.5, spoutLen, iron, 0, 1.45, -(0.65 + spoutLen / 2), 0.08));
  // A long chute (back-row droppers) is held up by a pair of legs so it reaches the belt.
  if (spoutLen > 2) for (const dz of [-2, -3.3]) g.add(block(0.14, 1.2, 0.14, iron, 0, 0.6, dz, 0.03));
  // Plunger piston on a rod.
  const piston = new THREE.Group();
  piston.add(cyl(0.12, 0.12, 1.2, mat(C.ironDark), 0, 0.6, 0, 6));
  piston.add(block(0.7, 0.3, 0.7, mat(C.red), 0, 0, 0, 0.1));
  piston.position.set(0, 3.7, 0);
  g.add(piston);
  const period = 1 / Math.max(0.2, rate);
  return {
    group: g,
    update(_dt, time) {
      const p = (time % period) / period;
      // Quick thunk down, slow lift back.
      const k = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
      piston.position.y = 3.7 - Math.max(0, k) * 0.5;
    },
  };
}
