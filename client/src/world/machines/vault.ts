import * as THREE from 'three';
import { block, C, mat } from '../blocks';
import type { MachineModel } from './types';

/** A stout stone strongroom with an iron door and a gold lock. Faces -z. */
export function buildVault(): MachineModel {
  const g = new THREE.Group();
  const stone = mat(C.stone);
  const dark = mat(C.stoneDark);
  const iron = mat(C.iron);
  g.add(block(3, 0.35, 2.7, dark, 0, 0.175, 0));
  g.add(block(2.7, 1.9, 2.4, stone, 0, 1.3, 0));
  g.add(block(3, 0.3, 2.7, dark, 0, 2.4, 0));
  // Door with rivets and a golden wheel lock.
  g.add(block(1.6, 1.5, 0.2, iron, 0, 1.2, -1.25, 0.08));
  for (const [x, y] of [
    [-0.6, 0.6],
    [0.6, 0.6],
    [-0.6, 1.8],
    [0.6, 1.8],
  ] as const) {
    g.add(block(0.14, 0.14, 0.12, mat(C.ironDark), x, y, -1.4, 0.04));
  }
  const lockMat = mat(C.gold, 0.35);
  const lock = block(0.5, 0.5, 0.18, lockMat, 0, 1.2, -1.4, 0.15);
  lock.rotation.z = Math.PI / 4;
  g.add(lock);
  // Slot in the roof where ingots go in.
  g.add(block(1.2, 0.08, 0.3, mat(0x1c1618), 0, 2.56, 0));
  return { group: g };
}
