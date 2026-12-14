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
  const rune = mat(0xffad41, 0.96);
  const own: THREE.Material[] = [gold, glow];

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
      g.add(ball(0.32, rune, x, 5.55, z));
    }
  }
  // The mouth: a big arched hearth with a roaring glow and a stone lip.
  g.add(block(2.6, 2.3, 0.4, glow, 0, 2.2, -1.08, 0.12));
  // Voussoirs around a recessed hearth. The arch rises to a diamond keystone.
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.35;
    const voussoir = block(0.55, i ? 0.5 : 0.72, 0.66, i ? stoneDark : gold,
      1.47 * Math.sin(a), 2.42 + 1.2 * Math.cos(a), -1.25, 0.07);
    voussoir.rotation.z = -a;
    g.add(voussoir);
  }
  for (const side of [-1, 1]) {
    g.add(block(0.52, 1.8, 0.64, stoneDark, side * 1.48, 1.73, -1.25));
    // Braided exhaust ducts break up the back wall and connect to the stack.
    for (let j = 0; j < 2; j++) {
      const x = side * (0.64 + j * 0.51);
      g.add(cyl(0.18, 0.18, 4.4, mat(C.copper), x, 3.1, 2.13, 8));
      for (const y of [1.22, 3.56, 5]) g.add(cyl(0.24, 0.24, 0.22, stoneDark, x, y, 2.13, 8));
    }
    for (const z of [-0.32, 1.32]) {
      g.add(block(0.19, 3.5, 0.2, mat(C.copper), side * 1.93, 3.0, z));
    }
  }
  for (let i = -3; i <= 3; i++) {
    const flame = cyl(0, 0.27, 1.36 + Math.cos(i * 2.4) * 0.42, mat(0xffcf55, 1.25), i * 0.32, 2.05, -1.37, 5);
    flame.rotation.z = -0.12 * i;
    g.add(flame, block(0.11, 1.1, 0.18, mat(C.obsidian), i * 0.35, 1.55, -1.56, 0.04));
  }
  // Glowing runes on the front face above the mouth and down both sides.
  for (let i = -2; i <= 2; i++) {
    const diamond = block(0.37, 0.37, 0.13, rune, i * 0.62, 4.48, -1.14, 0.045);
    diamond.rotation.z = Math.PI / 4;
    g.add(diamond);
    if (i % 2 === 0) g.add(block(0.09, 0.82, 0.08, rune, i * 0.62, 4.48, -1.14, 0));
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) g.add(block(0.08, 0.34 + (i % 2) * 0.2, 0.34, rune, s * 1.93, 1.6 + i * 0.9, 0.5, 0.02));
  }
  // Giant anvil at the front, on a stone block.
  g.add(block(2.2, 0.7, 1.5, stoneDark, 0, 1.05, -2.5, 0.12));
  g.add(block(1.2, 0.55, 0.9, mat(0x424754), 0, 1.65, -2.5, 0.1));
  g.add(block(2.8, 0.55, 1.1, mat(0x555b69), 0, 2.2, -2.5, 0.12));
  const horn = cyl(0.1, 0.46, 1.38, mat(0x555b69), 1.97, 2.15, -2.5, 8);
  horn.rotation.z = -1.46;
  g.add(horn);
  g.add(block(2.6, 0.12, 0.9, glow, 0, 2.52, -2.5, 0.04));
  // Lava channels in the floor from the hearth out to the sides.
  const chan = (w: number, d: number, x: number, z: number) => g.add(block(w, 0.1, d, rune, x, 0.82, z, 0.03));
  chan(0.45, 1.6, 0, -1.7);
  chan(3.0, 0.4, 0, -1.6);
  chan(0.4, 2.6, -1.9, -2.7);
  chan(0.4, 2.6, 1.9, -2.7);
  // Chimney: a tall tapered stack with a gold collar and a bowl of living fire.
  g.add(cyl(0.95, 1.25, 3.4, stone, 0, 7.5, 1.0, 8));
  g.add(cyl(1.15, 1.15, 0.3, gold, 0, 9.35, 1.0, 8));
  g.add(cyl(0.8, 1.0, 0.5, glow, 0, 9.6, 1.0, 8));
  for (const y of [6.35, 7.86, 8.92]) {
    const r = 1.32 - (y - 6.35) * 0.086;
    g.add(cyl(r, r + 0.04, 0.19, gold, 0, y, 1, 8));
  }
  const flameMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  own.push(flameMat);
  const flames = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.5), flameMat, 9);
  flames.position.set(0, 9.9, 1);
  flames.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.3, 0), 2.6);
  flames.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  g.add(flames);
  const flame = new THREE.Object3D();
  const hot = new THREE.Color(0xffef82);
  const ember = new THREE.Color(0xff471a);
  const tint = new THREE.Color();
  const light = new THREE.PointLight(0xff7a1a, 60, 16, 1.5);
  light.position.set(0, 4, -3);
  g.add(light);

  return {
    group: g,
    update(_dt, time) {
      glow.emissiveIntensity = 1.3 + Math.sin(time * 3.1) * 0.35;
      light.intensity = 55 + Math.sin(time * 7) * 12;
      for (let i = 0; i < flames.count; i++) {
        const k = (time * 1.18 + i / flames.count) % 1;
        const a = i * 2.4 + time * 0.8;
        const width = (1 - k) * (0.85 + (i % 3) * 0.15);
        const drift = k * k * 0.58;
        flame.position.set(Math.cos(a) * 0.38 * (1 - k) + drift, k * 2.75, Math.sin(a) * 0.38 * (1 - k));
        flame.scale.set(width, width * (1.85 + Math.sin(7 * time + i) * 0.45), width);
        flame.rotation.set(0, time * 3 + i, -0.28 * k + Math.sin(a) * 0.18);
        flame.updateMatrix();
        flames.setMatrixAt(i, flame.matrix);
        flames.setColorAt(i, tint.lerpColors(hot, ember, Math.min(1, k * 1.4)));
      }
      flames.instanceMatrix.needsUpdate = true;
      flames.instanceColor!.needsUpdate = true;
    },
    setActive() {},
    dispose() {
      for (const m of own) m.dispose();
      light.dispose();
      flames.geometry.dispose();
      flames.dispose();
    },
  };
}
