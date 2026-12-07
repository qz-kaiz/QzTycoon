import * as THREE from 'three';
import { ball, block, cyl, mat } from '../blocks';
import type { MachineModel } from './types';

const EMBER = 0xff3d00;

/** Ember Anvil (Phase 6, bought with Embers): a dark anvil that never cools, with an ember glow and floating sparks. */
export function buildEmberAnvil(): MachineModel {
  const g = new THREE.Group();
  const glow = new THREE.MeshStandardMaterial({ color: 0xff9a2a, emissive: EMBER, emissiveIntensity: 1.2, flatShading: true });
  g.add(block(2.0, 0.5, 1.5, mat(0x3a3036), 0, 0.25, 0, 0.1));
  g.add(block(0.9, 0.9, 0.8, mat(0x2d2630), 0, 0.95, 0, 0.1));
  g.add(block(2.3, 0.5, 1.0, mat(0x2d2630), 0, 1.6, 0, 0.1));
  g.add(block(0.9, 0.35, 0.8, mat(0x2d2630), 1.4, 1.55, 0, 0.1));
  g.add(block(2.1, 0.1, 0.8, glow, 0, 1.9, 0, 0.03));
  g.add(block(2.1, 0.08, 1.6, glow, 0, 0.52, 0, 0.03));
  const sparks: THREE.Mesh[] = [];
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), sparkMat);
    g.add(s);
    sparks.push(s);
  }
  const light = new THREE.PointLight(EMBER, 14, 7, 1.6);
  light.position.set(0, 2.2, 0);
  g.add(light);
  return {
    group: g,
    update(_dt, time) {
      glow.emissiveIntensity = 1.1 + Math.sin(time * 4) * 0.3;
      sparks.forEach((s, i) => {
        const k = (time * 0.8 + i / sparks.length) % 1;
        s.position.set(Math.sin(i * 2.4) * 0.8 * k, 1.9 + k * 1.6, Math.cos(i * 1.7) * 0.4 * k);
        s.scale.setScalar(1 - k);
      });
    },
    dispose() {
      glow.dispose();
      sparkMat.dispose();
      light.dispose();
      for (const s of sparks) s.geometry.dispose();
    },
  };
}

/** Ember Bellows (Phase 6): big leather bellows with a copper nozzle that puffs hot air. */
export function buildEmberBellows(): MachineModel {
  const g = new THREE.Group();
  const glow = new THREE.MeshStandardMaterial({ color: 0xff9a2a, emissive: EMBER, emissiveIntensity: 1.2, flatShading: true });
  g.add(block(2.2, 0.35, 1.6, mat(0x5e3b25), 0, 0.18, 0, 0.08));
  const top = block(1.9, 0.18, 1.2, mat(0x8a5a3a), 0, 1.5, 0, 0.06);
  const bag = block(1.6, 0.9, 1.0, mat(0xa0693d), 0, 0.95, 0, 0.2);
  g.add(bag, top);
  g.add(block(0.14, 1.5, 0.14, mat(0x5e3b25), 1.1, 1.5, 0, 0.04));
  g.add(cyl(0.18, 0.28, 0.9, mat(0xd9793b), -1.3, 0.6, 0, 8).rotateZ(Math.PI / 2));
  g.add(ball(0.26, glow, -1.9, 0.6, 0));
  const light = new THREE.PointLight(EMBER, 10, 6, 1.6);
  light.position.set(-1.8, 1.0, 0);
  g.add(light);
  const puffs: THREE.Mesh[] = [];
  const puffMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.6 });
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), puffMat);
    g.add(s);
    puffs.push(s);
  }
  return {
    group: g,
    update(_dt, time) {
      const squeeze = Math.sin(time * 2.2) * 0.5 + 0.5;
      top.position.y = 1.5 - squeeze * 0.35;
      bag.scale.y = 1 - squeeze * 0.3;
      glow.emissiveIntensity = 0.9 + squeeze * 0.8;
      puffs.forEach((p, i) => {
        const k = (time * 1.1 + i / puffs.length) % 1;
        p.position.set(-1.95 - k * 1.4, 0.6 + k * 0.4, 0);
        p.scale.setScalar(0.5 + k * 1.2);
      });
      puffMat.opacity = 0.5;
    },
    dispose() {
      glow.dispose();
      puffMat.dispose();
      light.dispose();
      for (const p of puffs) p.geometry.dispose();
    },
  };
}
