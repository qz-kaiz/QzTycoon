import * as THREE from 'three';
import { block, C, cyl, mat } from '../blocks';
import type { MachineModel } from './types';

/** War hammer: a long haft with a heavy stone head and metal bands. Lies along +y. */
export function hammerMesh(): THREE.Group {
  const g = new THREE.Group();
  g.add(block(0.16, 2.0, 0.16, mat(C.wood), 0, 0, 0, 0.04));
  g.add(block(0.9, 0.7, 0.7, mat(C.stoneDark), 0, 0.95, 0, 0.14));
  g.add(block(0.98, 0.14, 0.78, mat(C.iron), 0, 0.72, 0, 0.04));
  g.add(block(0.98, 0.14, 0.78, mat(C.iron), 0, 1.18, 0, 0.04));
  g.add(block(0.2, 0.2, 0.2, mat(C.gold, 0.4), 0, -1.05, 0, 0.05));
  // A glowing rune on both faces of the head (a little lava-orange "X" of blocks).
  const rune = mat(0xff8a2a, 1.1);
  for (const z of [-0.37, 0.37]) {
    for (const r of [Math.PI / 4, -Math.PI / 4]) {
      const bar = block(0.42, 0.07, 0.05, rune, 0, 0.95, z, 0.02);
      bar.rotation.z = r;
      g.add(bar);
    }
  }
  return g;
}

/** Crossbow: a wooden stock, a bent bow, a string and a loaded bolt. Points along +z. */
export function crossbowMesh(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat(C.wood);
  g.add(block(0.2, 0.22, 1.6, wood, 0, 0, 0, 0.05));
  g.add(block(0.26, 0.1, 0.5, mat(C.woodDark), 0, -0.1, -0.7, 0.04));
  for (const s of [-1, 1]) {
    const arm = block(0.12, 0.12, 0.8, mat(C.ironDark), s * 0.55, 0, 0.75, 0.04);
    arm.rotation.y = s * 0.55;
    g.add(arm);
  }
  g.add(block(1.2, 0.04, 0.04, mat(0xf0e6c8), 0, 0.02, 0.45, 0.01));
  g.add(block(0.06, 0.06, 1.1, mat(C.iron), 0, 0.14, 0.2, 0.02));
  g.add(block(0.14, 0.14, 0.2, mat(C.red), 0, 0.14, 0.82, 0.04));
  return g;
}

/** A wooden rack that shows a war hammer, and a crossbow once that is bought too. */
export function buildWeaponRack(hasCrossbow: boolean): MachineModel {
  const g = new THREE.Group();
  const wood = mat(C.wood);
  const dark = mat(C.woodDark);
  g.add(block(3.2, 0.25, 1.2, dark, 0, 0.125, 0, 0.06));
  for (const x of [-1.4, 1.4]) g.add(block(0.25, 2.6, 0.3, wood, x, 1.3, 0.2));
  g.add(block(3.1, 0.2, 0.35, wood, 0, 2.5, 0.2));
  g.add(block(3.1, 0.2, 0.35, wood, 0, 1.2, 0.2));
  const hammer = hammerMesh();
  hammer.rotation.z = Math.PI / 2;
  hammer.scale.setScalar(0.85);
  hammer.position.set(-0.1, 1.85, -0.1);
  g.add(hammer);
  if (hasCrossbow) {
    const bow = crossbowMesh();
    bow.rotation.set(0, Math.PI / 2, 0);
    bow.scale.setScalar(0.9);
    bow.position.set(0, 0.85, -0.05);
    g.add(bow);
  }
  // Shields as decoration.
  g.add(cyl(0.4, 0.4, 0.1, mat(C.red), 1.1, 1.75, -0.12, 10).rotateX(Math.PI / 2));
  return { group: g };
}
