import * as THREE from 'three';
import { ball, block, C, cyl, mat } from '../blocks';
import type { MachineModel } from './types';

/**
 * The Grand Forge (Phase 6): the final showpiece, bigger than any machine. A stone-and-gold forge with
 * a giant anvil at the front, lava channels in the floor, glowing runes, golden buttresses and a tall
 * chimney that breathes fire. Faces -z (toward the volcano) like the other machines.
 */
export function buildGrandForge(): MachineModel {
  const g = new THREE.Group();
  const stone = mat(0x8c7f78);
  const stoneDark = mat(0x5e5350);
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc83d, emissive: 0x6a4300, emissiveIntensity: 0.5, flatShading: true, roughness: 0.3, metalness: 0.7 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xff9a2a, emissive: 0xff5a14, emissiveIntensity: 1.4, flatShading: true });
  const rune = new THREE.MeshStandardMaterial({ color: 0xffe08a, emissive: 0xffb347, emissiveIntensity: 1.3, flatShading: true });
  const own = [gold, glow, rune];

  // Stepped plinth and the forge body.
  g.add(block(4.4, 0.4, 5.2, stoneDark, 0, 0.2, 0, 0.12));
  g.add(block(3.9, 0.4, 4.5, stone, 0, 0.6, 0, 0.12));
  g.add(block(3.8, 4.4, 3.2, stone, 0, 3.0, 0.5, 0.18));
  g.add(block(4.0, 0.5, 3.6, stoneDark, 0, 5.4, 0.5, 0.15));
  g.add(block(4.2, 0.25, 3.8, gold, 0, 5.78, 0.5, 0.08));
  // Golden corner buttresses.
  for (const x of [-1.9, 1.9]) {
    for (const z of [-1.0, 2.0]) {
      g.add(block(0.6, 4.6, 0.6, gold, x, 3.0, z, 0.1));
      g.add(block(0.8, 0.3, 0.8, gold, x, 0.95, z, 0.08));
      g.add(ball(0.32, glow, x, 5.55, z));
    }
  }
  // The mouth: a big arched hearth with a roaring glow and a stone lip.
  g.add(block(2.6, 2.3, 0.4, glow, 0, 2.2, -1.08, 0.12));
  g.add(block(3.0, 0.3, 0.6, stoneDark, 0, 3.55, -1.15, 0.1));
  g.add(block(0.4, 2.5, 0.6, stoneDark, -1.5, 2.3, -1.15, 0.1));
  g.add(block(0.4, 2.5, 0.6, stoneDark, 1.5, 2.3, -1.15, 0.1));
  // Glowing runes on the front face above the mouth and down both sides.
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.62;
    g.add(block(0.34, i % 2 ? 0.5 : 0.34, 0.08, rune, x, 4.4 + (i % 2) * 0.08, -1.12, 0.03));
    g.add(block(0.1, 0.5, 0.08, rune, x + 0.15, 4.8, -1.12, 0.02));
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) g.add(block(0.08, 0.34 + (i % 2) * 0.2, 0.34, rune, s * 1.93, 1.6 + i * 0.9, 0.5, 0.02));
  }
  // Giant anvil at the front, on a stone block.
  g.add(block(2.2, 0.7, 1.5, stoneDark, 0, 1.05, -2.5, 0.12));
  g.add(block(1.2, 0.55, 0.9, mat(0x424754), 0, 1.65, -2.5, 0.1));
  g.add(block(2.8, 0.55, 1.1, mat(0x555b69), 0, 2.2, -2.5, 0.12));
  g.add(block(1.0, 0.4, 0.9, mat(0x555b69), 1.9, 2.15, -2.5, 0.1));
  g.add(block(2.6, 0.12, 0.9, glow, 0, 2.52, -2.5, 0.04));
  // Lava channels in the floor from the hearth out to the sides.
  const chan = (w: number, d: number, x: number, z: number) => g.add(block(w, 0.1, d, glow, x, 0.62, z, 0.03));
  chan(0.45, 1.6, 0, -1.7);
  chan(3.0, 0.4, 0, -1.6);
  chan(0.4, 2.6, -1.9, -2.7);
  chan(0.4, 2.6, 1.9, -2.7);
  // Chimney: a tall tapered stack with a gold collar and a bowl of living fire.
  g.add(cyl(0.95, 1.25, 3.4, stone, 0, 7.5, 1.0, 8));
  g.add(cyl(1.15, 1.15, 0.3, gold, 0, 9.35, 1.0, 8));
  g.add(cyl(0.8, 1.0, 0.5, glow, 0, 9.6, 1.0, 8));
  const flames: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
  const flameMat2 = new THREE.MeshBasicMaterial({ color: 0xff5a14 });
  own.push(flameMat as unknown as THREE.MeshStandardMaterial, flameMat2 as unknown as THREE.MeshStandardMaterial);
  for (let i = 0; i < 6; i++) {
    const f = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), i % 2 ? flameMat : flameMat2);
    f.position.set(0, 10.1, 1.0);
    g.add(f);
    flames.push(f);
  }
  const light = new THREE.PointLight(0xff7a1a, 60, 16, 1.5);
  light.position.set(0, 4, -3);
  g.add(light);

  return {
    group: g,
    update(_dt, time) {
      glow.emissiveIntensity = 1.3 + Math.sin(time * 3.1) * 0.35;
      rune.emissiveIntensity = 1.1 + Math.sin(time * 2 + 1) * 0.4;
      light.intensity = 55 + Math.sin(time * 7) * 12;
      flames.forEach((f, i) => {
        const k = (time * 1.4 + i / flames.length) % 1;
        const a = i * 1.05 + time * 0.8;
        f.position.set(Math.cos(a) * 0.35 * (1 - k), 10.0 + k * 2.6, 1.0 + Math.sin(a) * 0.35 * (1 - k));
        f.scale.setScalar(Math.max(0.05, (1 - k) * (0.9 + (i % 3) * 0.2)));
        f.rotation.set(time * 2 + i, time * 3, 0);
      });
    },
    setActive() {},
    dispose() {
      for (const m of own) m.dispose();
      light.dispose();
      for (const f of flames) f.geometry.dispose();
    },
  };
}
void C;
