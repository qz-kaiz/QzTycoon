import * as THREE from 'three';
import { block, C, mat } from '../blocks';
import type { MachineModel } from './types';

/** A long forge line: three glowing smelting bays with chimneys and an overhead rail. */
export function buildSmelterLine(): MachineModel {
  const g = new THREE.Group();
  const stone = mat(C.stoneDark);
  const brick = mat(C.brick);
  g.add(block(6.4, 0.4, 2.6, stone, 0, 0.2, 0));
  const glowMats: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 2.0;
    g.add(block(1.7, 1.6, 2.0, brick, x, 1.2, 0));
    const glow = new THREE.MeshStandardMaterial({ color: C.lavaHot, emissive: C.lava, emissiveIntensity: 1.2, flatShading: true });
    glowMats.push(glow);
    g.add(block(1.0, 0.7, 0.2, glow, x, 1.1, -1.05, 0.08));
    g.add(block(0.5, 1.2, 0.5, stone, x, 2.6, 0.4));
    g.add(block(0.62, 0.15, 0.62, mat(C.lava, 0.8), x, 3.25, 0.4, 0.04));
  }
  g.add(block(6.2, 0.22, 0.3, mat(C.iron), 0, 2.2, -1.1));
  g.add(block(6.4, 0.2, 2.6, stone, 0, 2.1, 0));
  g.children[g.children.length - 1]!.position.y = 2.1;
  return {
    group: g,
    update(_dt, time) {
      glowMats.forEach((m, i) => (m.emissiveIntensity = 1.1 + Math.sin(time * 5 + i * 1.7) * 0.4));
    },
    dispose() {
      for (const m of glowMats) m.dispose();
    },
  };
}
