import * as THREE from 'three';
import type { HatId } from '@qztycoon/shared';
import { block, mat } from '../world/blocks';

/** A hat in head-bone space: origin on the crown of the head (the dwarf's head top is about y = 0.62). */
export interface Hat {
  group: THREE.Group;
  update?(time: number): void;
  dispose(): void;
}

/** Hat meshes use cached geometries and shared materials (never disposed); only the per-hat extras are. */
const geos = new Map<string, THREE.BufferGeometry>();
function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geos.get(key);
  if (!g) {
    g = make();
    geos.set(key, g);
  }
  return g;
}
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  return o;
};
const dome = (r: number, hs = 10) => geo(`dome${r}|${hs}`, () => new THREE.SphereGeometry(r, hs, 6, 0, Math.PI * 2, 0, Math.PI / 2));
const glowMat = (color: number, k = 1.2): THREE.MeshStandardMaterial => mat(color, k);

/** Which hats exist is HAT_IDS from shared; the look of each is here. */
export function buildHat(id: HatId): Hat {
  const g = new THREE.Group();
  g.position.set(0, 0.5, 0);
  switch (id) {
    case 'lava_helm': {
      // Dark rock dome with lava cracks and two little crystal knobs.
      g.add(mesh(dome(0.5, 8), mat(0x2d2630), 0, 0, 0));
      g.add(mesh(geo('lavaRim', () => new THREE.CylinderGeometry(0.52, 0.55, 0.12, 8)), mat(0x1c1520), 0, 0.02, 0));
      const lava = glowMat(0xff6a1a, 1.4);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const c = block(0.05, 0.3, 0.05, lava, Math.cos(a) * 0.4, 0.26, Math.sin(a) * 0.4, 0.01);
        c.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
        g.add(c);
      }
      g.add(block(0.07, 0.24, 0.07, lava, 0, 0.5, 0, 0.01));
      g.add(mesh(geo('lavaRock', () => new THREE.DodecahedronGeometry(0.14, 0)), mat(0x3a2f3a), 0.2, 0.42, 0.15));
      g.add(mesh(geo('lavaRock', () => new THREE.DodecahedronGeometry(0.14, 0)), mat(0x3a2f3a), -0.22, 0.4, -0.1));
      return { group: g, dispose() {} };
    }
    case 'leaf_crown': {
      const band = mesh(geo('leafBand', () => new THREE.TorusGeometry(0.46, 0.05, 5, 12)), mat(0x7a4a2e), 0, 0.05, 0);
      band.rotation.x = Math.PI / 2;
      g.add(band);
      const leafGeo = geo('leaf', () => new THREE.OctahedronGeometry(0.2, 0).scale(0.55, 1.5, 0.25));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const leaf = mesh(leafGeo, mat(i % 2 ? 0x3ec46d : 0x58d27f), Math.cos(a) * 0.46, 0.2, Math.sin(a) * 0.46);
        leaf.rotation.set(Math.sin(a) * 0.35, -a + Math.PI / 2, -Math.cos(a) * 0.35);
        leaf.rotation.order = 'YXZ';
        g.add(leaf);
      }
      g.add(mesh(geo('flower', () => new THREE.SphereGeometry(0.1, 8, 6)), mat(0xff8ab3), 0, 0.25, -0.46));
      g.add(mesh(geo('flowerC', () => new THREE.SphereGeometry(0.05, 6, 5)), mat(0xffe066), 0, 0.27, -0.55));
      return { group: g, dispose() {} };
    }
    case 'mushroom_cap': {
      const cap = mesh(dome(0.66, 12), mat(0xb86bff), 0, -0.02, 0);
      cap.scale.set(1, 0.85, 1);
      g.add(cap);
      g.add(mesh(geo('mushRim', () => new THREE.CylinderGeometry(0.66, 0.62, 0.1, 12)), mat(0x8f4fd0), 0, -0.04, 0));
      const spot = geo('spot', () => new THREE.SphereGeometry(0.1, 7, 5));
      const white = mat(0xffffff);
      for (const [x, y, z, k] of [[0, 0.52, 0, 1.2], [0.33, 0.4, 0.15, 0.9], [-0.3, 0.42, 0.2, 1], [0.1, 0.38, -0.38, 0.9], [-0.25, 0.3, -0.38, 0.7], [0.46, 0.22, -0.2, 0.7]] as const) {
        const sp = mesh(spot, white, x, y - 0.02, z);
        sp.scale.set(k, k * 0.5, k);
        g.add(sp);
      }
      return { group: g, dispose() {} };
    }
    case 'golden_helm': {
      const gold = new THREE.MeshStandardMaterial({ color: 0xffc83d, emissive: 0x6a4300, emissiveIntensity: 0.45, flatShading: true, roughness: 0.25, metalness: 0.85 });
      g.add(mesh(dome(0.5, 10), gold, 0, 0, 0));
      g.add(mesh(geo('goldRim', () => new THREE.CylinderGeometry(0.55, 0.56, 0.1, 10)), gold, 0, 0.03, 0));
      g.add(block(0.08, 0.2, 1.0, gold, 0, 0.52, 0, 0.03));
      g.add(mesh(geo('goldBall', () => new THREE.SphereGeometry(0.08, 8, 6)), gold, 0, 0.66, 0));
      for (const s of [-1, 1]) g.add(block(0.1, 0.34, 0.16, gold, s * 0.52, -0.1, 0.08, 0.03));
      return { group: g, dispose: () => gold.dispose() };
    }
    case 'ember_crown': {
      const band = new THREE.MeshStandardMaterial({ color: 0x3a2018, emissive: 0xff3d00, emissiveIntensity: 0.5, flatShading: true, roughness: 0.4, metalness: 0.5 });
      const ring = mesh(geo('crownBand', () => new THREE.CylinderGeometry(0.5, 0.48, 0.2, 10, 1, true)), band, 0, 0.1, 0);
      band.side = THREE.DoubleSide;
      g.add(ring);
      const spikeGeo = geo('crownSpike', () => new THREE.ConeGeometry(0.07, 0.26, 5));
      const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
      const flameMat2 = new THREE.MeshBasicMaterial({ color: 0xff4a14 });
      const flameGeo = geo('crownFlame', () => new THREE.OctahedronGeometry(0.13, 0).scale(0.8, 1.8, 0.8));
      const flames: THREE.Mesh[] = [];
      const N = 6;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const x = Math.cos(a) * 0.48;
        const z = Math.sin(a) * 0.48;
        g.add(mesh(spikeGeo, band, x, 0.3, z));
        const f = new THREE.Mesh(flameGeo, i % 2 ? flameMat : flameMat2);
        f.position.set(x, 0.58, z);
        g.add(f);
        flames.push(f);
      }
      const core = new THREE.Mesh(flameGeo, flameMat);
      core.position.set(0, 0.5, 0);
      core.scale.setScalar(1.5);
      g.add(core);
      flames.push(core);
      return {
        group: g,
        update(time) {
          flames.forEach((f, i) => {
            const k = 1 + Math.sin(time * 9 + i * 1.9) * 0.25 + Math.sin(time * 5.3 + i) * 0.12;
            f.scale.set(0.9, k * (i === flames.length - 1 ? 1.5 : 1), 0.9);
            f.rotation.y = time * 3 + i;
          });
        },
        dispose() {
          band.dispose();
          flameMat.dispose();
          flameMat2.dispose();
        },
      };
    }
  }
}
