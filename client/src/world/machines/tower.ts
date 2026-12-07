import * as THREE from 'three';
import { ORES, type OreId } from '@qztycoon/shared';
import { ball, block, C, cyl, mat } from '../blocks';
import type { MachineModel } from './types';

const FLOOR_H = 1.55;

/**
 * A tall dropper tower that gains a floor per dropper bought. Each floor is tinted by its ore and
 * has a glowing window and a plunger; ore falls down a pipe to the spout that feeds the belt (-z).
 */
export function buildTower(ores: readonly OreId[], floors: number, rate = 1, spoutLen = 3.6): MachineModel {
  const g = new THREE.Group();
  const iron = mat(C.ironDark);
  const metal = mat(C.iron);
  const n = Math.max(1, Math.min(ores.length, floors));
  // Base plinth and legs.
  g.add(block(2.6, 0.3, 2.6, iron, 0, 0.15, 0, 0.08));
  for (const [x, z] of [[-1.0, -1.0], [1.0, -1.0], [-1.0, 1.0], [1.0, 1.0]] as const) g.add(block(0.26, n * FLOOR_H + 0.8, 0.26, iron, x, (n * FLOOR_H + 0.8) / 2 + 0.3, z, 0.05));
  const pistons: { mesh: THREE.Group; y: number; phase: number }[] = [];
  const windows: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < n; i++) {
    const ore = ORES[ores[i]!];
    const y = 0.3 + i * FLOOR_H;
    const tint = mat(ore.color, 0.22);
    // Floor body with a coloured band and slanted hopper below.
    g.add(block(2.2, 0.28, 2.2, iron, 0, y + 0.14, 0, 0.06));
    g.add(block(2.0, FLOOR_H - 0.4, 2.0, metal, 0, y + 0.28 + (FLOOR_H - 0.4) / 2, 0, 0.12));
    g.add(block(2.12, 0.34, 2.12, tint, 0, y + 0.72, 0, 0.1));
    const win = new THREE.MeshStandardMaterial({ color: ore.color, emissive: ore.color, emissiveIntensity: 0.9, flatShading: true });
    windows.push(win);
    for (const [x, z, w, d] of [[0, -1.02, 1.0, 0.1], [1.02, 0, 0.1, 1.0], [-1.02, 0, 0.1, 1.0]] as const) {
      g.add(block(w + 0.2, 0.62, d + 0.2, iron, x, y + 1.0, z, 0.04));
      const glass = new THREE.Mesh(new THREE.BoxGeometry(w, 0.46, d), win);
      glass.position.set(x, y + 1.0, z + (z !== 0 ? -0.04 : 0));
      g.add(glass);
    }
    // A pile of ore chunks on the roof of the floor (peeks out of the top floor).
    if (i === n - 1) {
      g.add(block(1.7, 0.2, 1.7, iron, 0, y + FLOOR_H + 0.1, 0, 0.05));
      for (const [x, z] of [[-0.4, 0.2], [0.35, -0.2], [0.1, 0.45], [-0.15, -0.4]] as const) g.add(block(0.42, 0.42, 0.42, mat(ore.color, 0.3), x, y + FLOOR_H + 0.4, z, 0.09));
    }
    // Plunger on a rod in each floor's roof slab.
    const piston = new THREE.Group();
    piston.add(cyl(0.1, 0.1, 0.6, iron, 0, 0.3, 0, 6));
    piston.add(block(0.6, 0.2, 0.6, mat(C.red), 0, 0, 0, 0.08));
    piston.position.set(0, y + FLOOR_H - 0.1, 0);
    g.add(piston);
    pistons.push({ mesh: piston, y: y + FLOOR_H - 0.1, phase: i * 0.37 });
  }
  // Pipe down the back to the spout toward the belt.
  g.add(block(0.4, n * FLOOR_H, 0.4, iron, 0, 0.3 + (n * FLOOR_H) / 2, 1.25, 0.08));
  g.add(block(0.4, 0.4, 1.7, iron, 0, 0.9, 0.5, 0.08));
  g.add(block(0.5, 0.5, spoutLen, iron, 0, 1.0, -(1.0 + spoutLen / 2) + 0.3, 0.08));
  if (spoutLen > 2) for (const dz of [-2.6, -3.9]) g.add(block(0.14, 1.0, 0.14, iron, 0, 0.5, dz, 0.03));
  // A little flag at the top.
  const topY = 0.3 + n * FLOOR_H;
  g.add(cyl(0.05, 0.05, 1.0, iron, 0.8, topY + 0.7, 0.8, 5));
  const flagColor = ORES[ores[n - 1]!].color;
  const flag = block(0.6, 0.35, 0.05, mat(flagColor, 0.5), 1.1, topY + 1.05, 0.8, 0.02);
  g.add(flag);
  g.add(ball(0.14, mat(C.gold, 0.6), 0.8, topY + 1.25, 0.8));
  const period = 1 / Math.max(0.2, rate);
  return {
    group: g,
    update(_dt, time) {
      for (const p of pistons) {
        const t = ((time + p.phase * period) % period) / period;
        const k = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
        p.mesh.position.y = p.y - Math.max(0, k) * 0.35;
      }
      flag.rotation.y = Math.sin(time * 3) * 0.3;
      for (const w of windows) w.emissiveIntensity = 0.8 + Math.sin(time * 2.4) * 0.2;
    },
    dispose() {
      for (const w of windows) w.dispose();
    },
  };
}
