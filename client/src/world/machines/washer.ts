import * as THREE from 'three';
import { bakeStatic } from '../bake';
import { block, C, cyl, mat } from '../blocks';
import type { MachineModel } from './types';

/** A water trough with a turning paddle wheel. */
export function buildWasher(): MachineModel {
  const g = new THREE.Group();
  const wood = mat(C.wood);
  const dark = mat(C.woodDark);
  g.add(block(3, 0.9, 1.8, dark, 0, 0.45, 0));
  g.add(block(2.6, 0.12, 1.4, mat(C.water, 0.35), 0, 0.92, 0, 0.04));
  for (const x of [-1.2, 1.2]) g.add(block(0.25, 2.4, 0.25, wood, x, 1.2, 0.8));
  const wheel = new THREE.Group();
  wheel.position.set(0, 1.5, 0.95);
  const hub = cyl(0.25, 0.25, 0.4, mat(C.iron), 0, 0, 0, 8);
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  const paddleMat = mat(C.wood);
  for (let i = 0; i < 6; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i / 6) * Math.PI * 2;
    arm.add(block(0.18, 1.3, 0.2, paddleMat, 0, 0.75, 0, 0.04));
    arm.add(block(0.5, 0.2, 0.55, mat(C.leather), 0, 1.4, 0, 0.04));
    wheel.add(arm);
  }
  const paddles = bakeStatic(wheel, () => true);
  wheel.userData.noBake = true;
  if (paddles) wheel.add(paddles.group);
  g.add(wheel);
  // Bubbles.
  for (const [x, z] of [
    [-0.7, -0.2],
    [0.2, 0.1],
    [0.8, -0.3],
  ] as const) {
    g.add(block(0.2, 0.2, 0.2, mat(0xffffff, 0.5), x, 1.05, z, 0.08));
  }
  return {
    group: g,
    update(_dt, time) {
      wheel.rotation.z = -time * 1.3;
    },
    dispose() {
      paddles?.dispose();
    },
  };
}
