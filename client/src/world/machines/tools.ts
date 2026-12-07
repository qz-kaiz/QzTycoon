import * as THREE from 'three';
import { ball, block, C, cyl, mat } from '../blocks';
import type { MachineModel } from './types';

const HEAD_COLORS = [C.stoneDark, C.copper, 0xc9ced6, C.gold, 0x4a2c5e, 0x2ecc71, 0xb9c7ff];

/** A pickaxe made of blocks, handle along +y, head across x. Used on the bench and in the dwarf's hand. */
export function pickaxeMesh(tier: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const head = mat(HEAD_COLORS[Math.max(0, Math.min(HEAD_COLORS.length - 1, tier - 1))]!, tier >= 4 ? 0.4 : 0);
  g.add(block(0.14, 1.5, 0.14, mat(C.wood), 0, 0, 0, 0.04));
  g.add(block(1.1, 0.2, 0.2, head, 0, 0.7, 0, 0.06));
  g.add(block(0.22, 0.3, 0.22, head, -0.6, 0.62, 0, 0.05));
  g.add(block(0.22, 0.3, 0.22, head, 0.6, 0.62, 0, 0.05));
  g.scale.setScalar(scale);
  return g;
}

/** A wooden rack that shows the current pickaxe, tier 1..4. */
export function buildPickaxeBench(tier: number): MachineModel {
  const g = new THREE.Group();
  const wood = mat(C.wood);
  const dark = mat(C.woodDark);
  g.add(block(2.8, 0.25, 1.1, dark, 0, 0.125, 0));
  for (const x of [-1.2, 1.2]) g.add(block(0.25, 2.2, 0.3, wood, x, 1.1, 0.2));
  g.add(block(2.7, 0.2, 0.35, wood, 0, 2.1, 0.2));
  g.add(block(2.7, 0.2, 0.35, wood, 0, 1.0, 0.2));
  const pick = pickaxeMesh(tier, 1);
  pick.rotation.z = Math.PI / 2;
  pick.position.set(0, 1.6, -0.15);
  g.add(pick);
  if (tier >= 2) g.add(ball(0.12, mat(C.gold, 0.6), 1.1, 2.4, 0.2));
  return { group: g };
}

/** A rack with a leather backpack whose size grows with tier 1..4. */
export function buildBackpackBench(tier: number): MachineModel {
  const g = new THREE.Group();
  const wood = mat(C.wood);
  g.add(block(2.8, 0.25, 1.4, mat(C.woodDark), 0, 0.125, 0));
  g.add(block(0.3, 2.0, 0.3, wood, -1.1, 1.0, 0.4));
  g.add(block(0.3, 2.0, 0.3, wood, 1.1, 1.0, 0.4));
  g.add(block(2.5, 0.2, 0.3, wood, 0, 2.0, 0.4));
  const s = 0.8 + tier * 0.14;
  const leather = mat(tier >= 4 ? 0x7a4aa8 : tier >= 3 ? 0x4a6fa8 : C.leather);
  const bag = new THREE.Group();
  bag.add(block(1.0, 1.15, 0.7, leather, 0, 0, 0, 0.18));
  bag.add(block(0.9, 0.5, 0.78, mat(0x7b4a29), 0, 0.5, 0, 0.15));
  bag.add(block(0.5, 0.45, 0.12, mat(C.gold, 0.2), 0, -0.1, -0.4, 0.05));
  bag.add(cyl(0.05, 0.05, 0.6, mat(C.woodDark), 0, 0.8, 0.0, 6));
  bag.scale.setScalar(s);
  bag.position.set(0, 1.35 - (1 - s) * 0.4, -0.1);
  g.add(bag);
  return { group: g };
}
