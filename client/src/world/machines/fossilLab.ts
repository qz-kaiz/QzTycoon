import * as THREE from 'three';
import { ball, block, C, cyl, mat } from '../blocks';
import type { MachineModel } from './types';

const BONE = 0xf4ead2;
const BONE_SHADE = 0xdccfae;
const SAND = 0xd9b779;

/** The free Fossil Lab: a cute dig-site table with a sand tray, bones, a skull and a brush under a striped parasol. */
export function buildFossilLab(): MachineModel {
  const g = new THREE.Group();
  const wood = mat(C.wood);
  const dark = mat(C.woodDark);
  const bone = mat(BONE);
  const shade = mat(BONE_SHADE);

  // Table.
  g.add(block(3.0, 0.2, 1.5, wood, 0, 1.0, 0, 0.07));
  for (const [x, z] of [
    [-1.25, -0.55],
    [1.25, -0.55],
    [-1.25, 0.55],
    [1.25, 0.55],
  ] as const) {
    g.add(block(0.24, 1.0, 0.24, dark, x, 0.5, z, 0.05));
  }
  g.add(block(2.8, 0.16, 0.2, dark, 0, 0.3, 0.55, 0.05));
  // Sand tray with a half-buried skeleton.
  g.add(block(2.5, 0.16, 1.1, mat(C.woodDark), 0, 1.16, 0, 0.05));
  g.add(block(2.34, 0.14, 0.94, mat(SAND), 0, 1.22, 0, 0.05));
  // Ribcage: four curved ribs and a spine.
  g.add(block(1.5, 0.12, 0.14, bone, -0.1, 1.38, 0, 0.05));
  for (let i = 0; i < 4; i++) {
    const rib = block(0.1, 0.12, 0.62, i % 2 ? bone : shade, -0.55 + i * 0.3, 1.42, 0, 0.04);
    rib.rotation.set(0, 0, 0);
    g.add(rib);
    for (const s of [1, -1]) {
      const tip = block(0.1, 0.34, 0.1, bone, -0.55 + i * 0.3, 1.52, s * 0.3, 0.04);
      tip.rotation.x = s * 0.5;
      g.add(tip);
    }
  }
  // Skull with big eye socket and teeth.
  g.add(ball(0.32, bone, 0.95, 1.5, 0.05));
  g.add(block(0.5, 0.2, 0.34, bone, 1.25, 1.42, 0.05, 0.06));
  g.add(ball(0.09, mat(0x2d2630), 1.0, 1.58, 0.3));
  for (let i = 0; i < 3; i++) g.add(block(0.06, 0.1, 0.06, shade, 1.15 + i * 0.1, 1.31, 0.2, 0.02));
  // Loose bones around the table.
  const loose = block(0.7, 0.14, 0.14, bone, -0.9, 0.12, 1.2, 0.05);
  loose.rotation.y = 0.6;
  g.add(loose, ball(0.14, bone, -1.2, 0.14, 1.0), ball(0.14, bone, -0.62, 0.14, 1.38));
  // Brush and magnifier on the table edge.
  const brush = new THREE.Group();
  brush.add(cyl(0.05, 0.05, 0.7, wood, 0, 0, 0, 6), block(0.16, 0.22, 0.12, mat(C.red), 0, 0.42, 0, 0.04));
  brush.rotation.set(Math.PI / 2 - 0.1, 0.5, 0);
  brush.position.set(-1.0, 1.15, 0.55);
  g.add(brush);
  const lens = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 14), mat(C.gold));
  lens.position.set(0.5, 1.16, 0.6);
  lens.rotation.x = -Math.PI / 2 + 0.3;
  g.add(lens, cyl(0.03, 0.03, 0.35, dark, 0.7, 1.12, 0.78, 6));
  // Parasol: striped canopy on a pole behind the table.
  g.add(cyl(0.07, 0.08, 3.2, dark, 0, 1.6, -0.7, 6));
  const stripes = [0xff9f43, 0xfff3d6];
  for (let i = 0; i < 6; i++) {
    const w = block(0.8, 0.1, 1.6, mat(stripes[i % 2]!), (i - 2.5) * 0.7, 3.2 + Math.abs(i - 2.5) * -0.08, -0.7, 0.04);
    g.add(w);
  }
  g.add(ball(0.12, mat(C.gold), 0, 3.4, -0.7));
  // Dino-foot sign on the front of the table.
  g.add(block(0.9, 0.5, 0.06, mat(0x3b6e8f), 0, 0.72, 0.78, 0.03));
  g.add(ball(0.14, mat(BONE), 0, 0.68, 0.82));
  for (let i = 0; i < 3; i++) g.add(ball(0.05, mat(BONE), -0.18 + i * 0.18, 0.88, 0.82));
  return { group: g };
}
