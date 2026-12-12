import * as THREE from 'three';
import { ORES, type OreId } from '@qztycoon/shared';
import { bakeStatic } from '../bake';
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
    g.add(block(0.34, 0.34, 0.34, mat(C.copper), x, 0.27, z, 0.04));
  }
  g.add(block(1.9, 0.2, 1.9, iron, 0, 1.55, 0));
  // Faceted funnel with a rolled copper lip and a band matching its ore.
  g.add(cyl(0.98, 0.52, 1.1, metal, 0, 2.15, 0, 8));
  g.add(cyl(0.82, 0.74, 0.23, oreMat, 0, 2.14, 0, 8));
  g.add(cyl(1.02, 1.06, 0.24, mat(C.copper), 0, 2.74, 0, 8));
  g.add(cyl(0.87, 0.87, 0.1, mat(C.obsidian), 0, 2.84, 0, 8));
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const nugget = block(0.38, 0.42, 0.38, oreMat, Math.sin(a) * 0.6, 2.98, Math.cos(a) * 0.6, 0.09);
    nugget.rotation.set(a, 2 * a, 0.36);
    g.add(nugget);
  }
  // Spout toward the belt.
  g.add(block(0.5, 0.5, spoutLen, iron, 0, 1.45, -(0.65 + spoutLen / 2), 0.08));
  g.add(block(0.68, 0.58, 0.24, mat(C.copper), 0, 1.45, -0.6 - spoutLen));
  g.add(block(0.36, 0.28, 0.08, oreMat, 0, 1.42, -0.75 - spoutLen));
  // A long chute (back-row droppers) is held up by a pair of legs so it reaches the belt.
  if (spoutLen > 2) for (const dz of [-2, -3.3]) g.add(block(0.14, 1.2, 0.14, iron, 0, 0.6, dz, 0.03));
  // Plunger piston on a rod.
  const piston = new THREE.Group();
  piston.add(cyl(0.12, 0.12, 1.2, mat(C.ironDark), 0, 0.6, 0, 6));
  piston.add(block(0.7, 0.3, 0.7, mat(C.red), 0, 0, 0, 0.1));
  piston.add(cyl(0.22, 0.24, 0.16, mat(C.gold), 0, 1.2, 0, 8));
  const assembly = bakeStatic(piston, () => true);
  if (assembly) piston.add(assembly.group);
  piston.userData.noBake = true;
  piston.position.set(0, 3.58, 0);
  g.add(piston);
  const period = 1 / Math.max(0.2, rate);
  return {
    group: g,
    update(_dt, time) {
      const p = (time % period) / period;
      // Quick thunk down, slow lift back.
      const k = p < 0.18 ? (p / 0.18) ** 2 : (1 - (p - 0.18) / 0.82) ** 2;
      piston.position.y = 3.58 - k * 0.62;
    },
    dispose() {
      assembly?.dispose();
    },
  };
}
