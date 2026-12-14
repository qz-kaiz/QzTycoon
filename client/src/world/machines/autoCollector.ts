import * as THREE from 'three';
import { bakeStatic } from '../bake';
import { block, C, cyl, mat } from '../blocks';
import type { MachineModel } from './types';

/** A little robot arm on a turntable that swings back and forth toward the vault (-x, -z). */
export function buildAutoCollector(): MachineModel {
  const g = new THREE.Group();
  const iron = mat(C.iron);
  const dark = mat(C.ironDark);
  g.add(block(1.8, 0.5, 1.8, dark, 0, 0.25, 0));
  g.add(cyl(0.6, 0.7, 0.4, iron, 0, 0.7, 0, 12));
  const turn = new THREE.Group();
  turn.position.y = 0.9;
  g.add(turn);
  turn.add(block(0.5, 1.5, 0.5, mat(C.teal), 0, 0.75, 0, 0.12));
  const elbow = new THREE.Group();
  elbow.position.y = 1.5;
  turn.add(elbow);
  elbow.add(block(0.6, 0.6, 0.6, iron, 0, 0, 0, 0.14));
  const axle = cyl(0.21, 0.21, 0.8, mat(C.copper), 0, 0, 0, 8);
  axle.rotation.z = Math.PI / 2;
  elbow.add(axle);
  const fore = new THREE.Group();
  elbow.add(fore);
  fore.add(block(0.4, 0.4, 1.8, mat(C.teal), 0, 0, -0.9, 0.1));
  const claw = new THREE.Group();
  claw.position.z = -1.8;
  fore.add(claw);
  claw.add(block(0.9, 0.18, 0.3, dark, 0, -0.1, 0, 0.05));
  for (const x of [-0.4, 0.4]) {
    claw.add(block(0.14, 0.5, 0.3, dark, x, -0.35, 0, 0.04));
    claw.add(block(0.26, 0.15, 0.34, mat(C.gold), x * 0.86, -0.56, 0, 0.04));
  }
  // Eyes on the shoulder.
  const eye = mat(0xffffff, 0.8);
  for (const x of [-0.12, 0.12]) turn.add(block(0.1, 0.1, 0.06, eye, x, 1.1, -0.27, 0.02));
  // Merge each rigid part around its own pivot, starting at the fingertips.
  const assemblies = [claw, fore, turn].map((joint) => {
    const assembly = bakeStatic(joint, () => true);
    if (assembly) joint.add(assembly.group);
    joint.userData.noBake = true;
    return assembly;
  });
  return {
    group: g,
    update(_dt, time) {
      // Dip at each end of the sweep, close on pickup and open toward the vault.
      const swing = Math.sin(time * 1.6);
      turn.rotation.y = Math.PI / 4 + (swing - 1) * 0.44;
      fore.rotation.x = -0.12 - 0.54 * swing * swing;
      claw.rotation.x = -fore.rotation.x;
      claw.scale.x = 0.76 - 0.26 * Math.tanh(4 * Math.cos(time * 1.6));
    },
    dispose() {
      for (const assembly of assemblies) assembly?.dispose();
    },
  };
}
