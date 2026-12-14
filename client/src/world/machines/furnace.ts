import * as THREE from 'three';
import { ball, block, C, cyl, mat } from '../blocks';
import type { MachineModel } from './types';

interface Look {
  w: number;
  h: number;
  body: number;
  trim: number;
  glow: number;
  chimneys: number;
}

const LOOKS: Look[] = [
  { w: 2.6, h: 1.7, body: C.stone, trim: C.stoneDark, glow: C.lava, chimneys: 1 },
  { w: 3.0, h: 2.1, body: C.brick, trim: C.stoneDark, glow: C.lavaHot, chimneys: 2 },
  { w: 3.3, h: 2.4, body: 0x7a3d33, trim: C.obsidian, glow: 0xffd24d, chimneys: 2 },
  { w: 3.6, h: 2.7, body: C.obsidian, trim: 0x4a3a52, glow: 0xff5a2b, chimneys: 3 },
  // Sunforge: golden-white and blazing.
  { w: 3.9, h: 3.0, body: 0xf1dfaa, trim: 0xd9a23a, glow: 0xffe9a0, chimneys: 3 },
];

/** Chunky stone furnace with a glowing mouth. `tier` is 1..4 (the furnace upgrade chain). */
export function buildFurnace(tier: number): MachineModel {
  const look = LOOKS[Math.max(0, Math.min(LOOKS.length - 1, tier - 1))]!;
  const g = new THREE.Group();
  const body = mat(look.body);
  const trim = mat(look.trim);
  const d = look.w * 0.9;
  g.add(block(look.w, 0.4, d + 0.3, trim, 0, 0.2, 0));
  g.add(block(look.w - 0.2, look.h, d, body, 0, 0.4 + look.h / 2, 0));
  g.add(block(look.w + 0.2, 0.3, d + 0.2, trim, 0, 0.4 + look.h + 0.15, 0));
  // Glowing mouth on the front (-z, toward the volcano).
  const mouthMat = new THREE.MeshStandardMaterial({ color: look.glow, emissive: look.glow, emissiveIntensity: 0.9, flatShading: true });
  const mouth = block(look.w * 0.5, look.h * 0.5, 0.25, mouthMat, 0, 0.4 + look.h * 0.38, -d / 2 - 0.02, 0.1);
  mouth.castShadow = false;
  g.add(mouth);
  g.add(block(look.w * 0.62, 0.22, 0.3, trim, 0, 0.4 + look.h * 0.38 + look.h * 0.3, -d / 2 - 0.05));
  // A deep firebox with a copper surround, fire bars and a bed of coals.
  const front = -d / 2;
  const brass = mat(C.copper);
  const grate = mat(0x382638);
  const span = look.w * 0.25;
  for (const side of [-1, 1]) {
    g.add(block(0.18, look.h * 0.59, 0.26, brass, side * (span + 0.09), 0.4 + look.h * 0.38, front - 0.1));
    g.add(block(0.28, look.h, 0.28, trim, side * (look.w / 2 - 0.19), 0.4 + look.h / 2, front, 0.05));
    for (let i = 0; i < 3; i++) {
      g.add(block(0.18, 0.13, d * 0.56, brass, side * (look.w / 2 - 0.08), 0.8 + i * 0.37, 0));
    }
  }
  g.add(block(look.w * 0.64, 0.19, 0.54, grate, 0, 0.4 + look.h * 0.15, front - 0.21));
  for (let i = -2; i <= 2; i++) {
    g.add(block(0.08, look.h * 0.23, 0.12, grate, i * span * 0.38, 0.4 + look.h * 0.26, front - 0.22, 0.025));
    g.add(cyl(0, 0.13, 0.26 + (i % 2 === 0 ? 0.15 : 0), mat(0xffb537, 1.35),
      i * span * 0.38, 0.4 + look.h * 0.34, front - 0.17, 5));
  }
  // Chimneys with a lava cap.
  const capMat = mat(look.glow, 0.7);
  for (let i = 0; i < look.chimneys; i++) {
    const x = look.chimneys === 1 ? 0.5 : -look.w * 0.28 + (i / (look.chimneys - 1)) * look.w * 0.56;
    const ch = look.h + 0.9 + (i % 2) * 0.35;
    g.add(block(0.62, ch, 0.62, trim, x, 0.7 + look.h + ch / 2 - 0.2, 0.35));
    for (const y of [look.h + 0.96, look.h + ch + 0.27]) {
      g.add(block(0.77, 0.17, 0.77, brass, x, y, 0.35, 0.04));
    }
    g.add(block(0.78, 0.18, 0.78, capMat, x, 0.7 + look.h + ch - 0.1, 0.35, 0.05));
  }
  // Ore chute on the left where the conveyor arrives.
  g.add(block(0.9, 0.9, 1.1, trim, -look.w / 2 - 0.35, 0.4 + look.h * 0.55, 0));
  if (tier >= 3) {
    // Lava orbs orbiting the roof.
    for (const sx of [-1, 1]) g.add(ball(0.22, mat(look.glow, 1), sx * look.w * 0.5, 0.9 + look.h, -d * 0.2));
  }

  // Sunforge: a blazing sun ring and orbs above the roof.
  let sunRing: THREE.Mesh | null = null;
  const sunMat = new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffd23f, emissiveIntensity: 1.6, flatShading: true });
  if (tier >= 5) {
    sunRing = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.1, 6, 20), sunMat);
    sunRing.position.set(0, 0.7 + look.h + 2.7, 0.35);
    g.add(sunRing);
    g.add(block(0.5, 0.5, 0.5, mat(0xfff6c8, 1.8), 0, 0.7 + look.h + 2.7, 0.35, 0.15));
    for (const sx of [-1, 1]) g.add(ball(0.3, sunMat, sx * look.w * 0.58, 0.9 + look.h * 0.6, -d * 0.1));
  }
  return {
    group: g,
    setActive(active) {
      mouthMat.emissiveIntensity = active ? 1.9 : 0.55;
    },
    update(_dt, time) {
      // Gentle flicker; stronger glow is set through setActive.
      mouthMat.emissive.setHex(look.glow).multiplyScalar(0.95 + Math.sin(time * 9) * 0.05);
      if (sunRing) {
        sunRing.rotation.y = time * 0.9;
        sunRing.rotation.x = Math.sin(time * 0.7) * 0.4;
        sunMat.emissiveIntensity = 1.5 + Math.sin(time * 3) * 0.3;
      }
    },
    dispose() {
      mouthMat.dispose();
      sunMat.dispose();
      sunRing?.geometry.dispose();
    },
  };
}
