import * as THREE from 'three';
import { block, C, cyl, mat } from '../blocks';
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
  const trim = mat(0x434152);
  const brass = mat(C.gold, 0.24);
  g.add(block(1.96, 1.86, 0.2, trim, 0, 1.28, -1.21, 0.16));
  g.add(block(1.62, 1.58, 0.2, iron, 0, 1.24, -1.3, 0.12));
  for (const side of [-1, 1]) {
    const x = side * 1.22;
    g.add(block(0.32, 1.94, 2.54, mat(C.ironDark), x, 1.3, 0));
    for (const y of [0.5, 2.1]) g.add(block(0.42, 0.22, 2.62, mat(C.copper), x, y, 0));
    g.add(cyl(0.13, 0.13, 0.47, brass, 0.86, 1.23 + side * 0.48, -1.4, 8));
  }
  for (const [x, y] of [
    [-0.6, 0.6],
    [0.6, 0.6],
    [-0.6, 1.8],
    [0.6, 1.8],
  ] as const) {
    g.add(block(0.14, 0.14, 0.12, mat(C.ironDark), x, y, -1.4, 0.04));
  }
  const hub = cyl(0.46, 0.48, 0.14, trim, 0, 1.24, -1.45, 12);
  const dial = cyl(0.35, 0.35, 0.17, brass, 0, 1.24, -1.51, 12);
  hub.rotation.x = dial.rotation.x = Math.PI / 2;
  g.add(hub, dial);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const tooth = block(0.14, 0.2, 0.13, brass, 0.36 * Math.sin(a), 1.24 + 0.36 * Math.cos(a), -1.53, 0.03);
    tooth.rotation.z = -a;
    g.add(tooth);
  }
  const keyhole = cyl(0.112, 0.112, 0.06, trim, 0, 1.32, -1.6, 8);
  keyhole.rotation.x = Math.PI / 2;
  g.add(keyhole, block(0.116, 0.22, 0.06, trim, 0, 1.17, -1.6, 0));
  // Slot in the roof where ingots go in.
  g.add(block(1.2, 0.08, 0.3, mat(0x1c1618), 0, 2.56, 0));
  return { group: g };
}
