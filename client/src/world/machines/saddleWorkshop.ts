import * as THREE from 'three';
import { block, C, mat } from '../blocks';
import type { MachineModel } from './types';

/** A giant cartoon saddle made of blocks (seat, pommel, cantle, stirrups). */
export function saddle(scale: number): THREE.Group {
  const s = new THREE.Group();
  const leather = mat(0xb5733c);
  const leatherDark = mat(0x7a4a26);
  const gold = mat(C.gold, 0.35);
  s.add(block(2.0, 0.28, 1.0, leather, 0, 0, 0, 0.12));
  s.add(block(0.6, 0.5, 0.9, leatherDark, 0.9, 0.3, 0, 0.14));
  s.add(block(0.4, 0.7, 0.9, leatherDark, -0.95, 0.4, 0, 0.14));
  s.add(block(1.5, 0.12, 0.78, mat(0xd99a5a), 0, 0.2, 0, 0.05));
  for (const z of [-0.7, 0.7]) {
    s.add(block(0.06, 0.9, 0.06, leatherDark, 0.1, -0.5, z, 0.02));
    s.add(block(0.4, 0.07, 0.3, gold, 0.1, -0.98, z, 0.03));
  }
  s.add(block(0.3, 0.3, 0.06, gold, 1.0, 0.35, 0.47, 0.03));
  s.scale.setScalar(scale);
  return s;
}

/** A small timber hut with a giant saddle sign and a saddle on a rack out front. Front faces -z. */
export function buildSaddleWorkshop(): MachineModel {
  const g = new THREE.Group();
  const wood = mat(C.wood);
  const woodDark = mat(C.woodDark);
  const plank = mat(0xc08a52);
  const roof = mat(0xa8452f);
  // Floor, walls and a door.
  g.add(block(4.4, 0.25, 3.6, woodDark, 0, 0.125, 0, 0.06));
  g.add(block(0.3, 2.6, 3.2, plank, -1.9, 1.5, 0, 0.1));
  g.add(block(0.3, 2.6, 3.2, plank, 1.9, 1.5, 0, 0.1));
  g.add(block(4.1, 2.6, 0.3, plank, 0, 1.5, 1.55, 0.1));
  g.add(block(1.2, 2.6, 0.3, plank, -1.45, 1.5, -1.55, 0.1));
  g.add(block(1.2, 2.6, 0.3, plank, 1.45, 1.5, -1.55, 0.1));
  g.add(block(1.8, 0.7, 0.3, plank, 0, 2.85, -1.55, 0.1));
  g.add(block(1.7, 2.0, 0.12, wood, 0, 1.3, -1.45, 0.05));
  // Timber frame beams.
  for (const x of [-2.0, 2.0]) for (const z of [-1.65, 1.65]) g.add(block(0.32, 2.9, 0.32, woodDark, x, 1.6, z, 0.06));
  g.add(block(4.3, 0.28, 0.3, woodDark, 0, 2.95, -1.65, 0.06));
  g.add(block(4.3, 0.28, 0.3, woodDark, 0, 2.95, 1.65, 0.06));
  // Pitched roof.
  for (const s of [-1, 1]) {
    const slab = block(2.9, 0.25, 4.2, roof, s * 1.15, 3.55, 0, 0.08);
    slab.rotation.z = -s * 0.62;
    g.add(slab);
  }
  g.add(block(0.35, 0.3, 4.3, woodDark, 0, 4.15, 0, 0.08));
  // Window with a lamp glow.
  g.add(block(0.9, 0.8, 0.12, mat(0xffd36a, 0.8), 1.45, 1.8, -1.68, 0.05));
  // Giant saddle sign on posts above the door.
  for (const x of [-1.2, 1.2]) g.add(block(0.18, 1.6, 0.18, woodDark, x, 4.4, -1.9, 0.04));
  const sign = saddle(1.15);
  sign.position.set(0, 5.1, -1.95);
  sign.rotation.set(0, Math.PI / 2, 0.15);
  g.add(sign);
  // A rack with a saddle outside.
  g.add(block(0.2, 1.1, 0.2, woodDark, 2.6, 0.55, -2.2, 0.04));
  g.add(block(0.2, 1.1, 0.2, woodDark, 2.6, 0.55, -3.2, 0.04));
  g.add(block(0.3, 0.2, 1.4, wood, 2.6, 1.1, -2.7, 0.05));
  const rackSaddle = saddle(0.55);
  rackSaddle.position.set(2.6, 1.45, -2.7);
  rackSaddle.rotation.y = Math.PI / 2;
  g.add(rackSaddle);
  return {
    group: g,
    update(_dt, time) {
      sign.position.y = 5.1 + Math.sin(time * 1.6) * 0.06;
    },
  };
}
