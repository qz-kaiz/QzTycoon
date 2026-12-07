import * as THREE from 'three';
import type { EruptionPhase } from '@qztycoon/shared';
import { glowTexture, lavaTexture } from './mine';

export interface Crack {
  group: THREE.Group;
  update(dt: number, time: number, phase: EruptionPhase): void;
  dispose(): void;
}

const FLOW: readonly [string, string, string] = ['#ff3d00', '#ffc04d', '#8a1204'];

/**
 * The glowing crack in the Volcano Mine floor (portal crater_in). Calm: a dark seam with a faint glow.
 * Warning: brighter pulsing cracks and sparks. Open: a wide glowing fissure with lava light.
 * Local space: centre of the crack at the origin, long axis along x.
 */
export function createCrack(): Crack {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // Dark seam: a few jagged dark slabs.
  const seamMat = track(new THREE.MeshBasicMaterial({ color: 0x0a0509 }));
  const glowMat = track(new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.2 }));
  const seam = new THREE.Group();
  const segs: [number, number, number, number][] = [
    [-2.8, 0.25, 1.9, 0.5],
    [-1.0, -0.2, 1.8, 0.3],
    [0.9, 0.2, 2.0, -0.4],
    [2.7, -0.15, 1.7, 0.35],
  ];
  const seamBoxes: THREE.Mesh[] = [];
  const glowBoxes: THREE.Mesh[] = [];
  for (const [x, z, len, rot] of segs) {
    const dark = new THREE.Mesh(track(new THREE.BoxGeometry(len, 0.04, 0.34)), seamMat);
    dark.position.set(x, 0.1, z);
    dark.rotation.y = rot * 0.4;
    const glow = new THREE.Mesh(track(new THREE.BoxGeometry(len * 0.9, 0.03, 0.12)), glowMat);
    glow.position.set(x, 0.12, z);
    glow.rotation.y = rot * 0.4;
    seam.add(dark, glow);
    seamBoxes.push(dark);
    glowBoxes.push(glow);
  }
  group.add(seam);

  // The fissure: a lava-filled lens that opens wide, with chunky rim stones.
  const lavaTex = track(lavaTexture(FLOW));
  const lavaMat = track(new THREE.MeshStandardMaterial({ map: lavaTex, emissive: 0xffffff, emissiveMap: lavaTex, emissiveIntensity: 1.3, roughness: 0.6 }));
  const fissure = new THREE.Mesh(track(new THREE.CircleGeometry(1, 20)), lavaMat);
  fissure.rotation.x = -Math.PI / 2;
  fissure.position.y = 0.16;
  group.add(fissure);
  const rimMat = track(new THREE.MeshStandardMaterial({ color: 0x3b2630, flatShading: true, roughness: 1 }));
  const RIM = 12;
  const rim = new THREE.InstancedMesh(track(new THREE.DodecahedronGeometry(0.5, 0)), rimMat, RIM);
  const rimAngles: number[] = [];
  for (let i = 0; i < RIM; i++) rimAngles.push((i / RIM) * Math.PI * 2 + (i % 2) * 0.1);
  group.add(rim);

  const light = new THREE.PointLight(0xff5a1a, 0, 24, 1.5);
  light.position.set(0, 2.2, 0);
  group.add(light);

  // Sparks rising out of the crack.
  const SPARKS = 36;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkLife = new Float32Array(SPARKS);
  const sparkSpd = new Float32Array(SPARKS);
  for (let i = 0; i < SPARKS; i++) {
    sparkLife[i] = Math.random();
    sparkSpd[i] = 0.5 + Math.random();
  }
  const sparkGeo = track(new THREE.BufferGeometry());
  const sparkAttr = new THREE.BufferAttribute(sparkPos, 3);
  sparkGeo.setAttribute('position', sparkAttr);
  const glowTex = track(glowTexture());
  const sparkMat = track(new THREE.PointsMaterial({ map: glowTex, color: 0xffb347, size: 0.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  group.add(sparks);

  // 0 = closed seam, ~0.3 = warning cracks, 1 = open fissure.
  let open = 0;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pp = new THREE.Vector3();
  return {
    group,
    update(dt, time, phase) {
      const target = phase === 'open' ? 1 : phase === 'warning' ? 0.3 : 0;
      open += (target - open) * (1 - Math.exp(-dt * (phase === 'open' ? 2.2 : 1.5)));
      const pulse = Math.sin(time * (phase === 'warning' ? 7 : 2)) * 0.5 + 0.5;
      glowMat.opacity = phase === 'calm' ? 0.18 : phase === 'warning' ? 0.45 + pulse * 0.5 : 0.9;
      const w = 1 + open * 0.8;
      for (const b of seamBoxes) b.scale.set(1, 1, w);
      for (const b of glowBoxes) b.scale.set(1, 1, w * (1 + pulse * 0.4 * (phase === 'warning' ? 1 : 0)));
      // The lens opens along x: 0 -> 4.4 half-length, 0 -> 1.6 half-width.
      const fk = Math.max(0, (open - 0.35) / 0.65);
      fissure.visible = fk > 0.01;
      fissure.scale.set(Math.max(0.001, fk * 4.2), Math.max(0.001, fk * 1.7), 1);
      // CircleGeometry is rotated flat: its local y becomes world -z; scale applies before rotation.
      lavaTex.offset.set(time * 0.04, -time * 0.07);
      lavaMat.emissiveIntensity = 1.2 + Math.sin(time * 2.4) * 0.25;
      for (let i = 0; i < RIM; i++) {
        const a = rimAngles[i]!;
        const k = 0.35 + fk * 0.65;
        pp.set(Math.cos(a) * (4.5 * fk + 0.3) , 0.28, Math.sin(a) * (1.9 * fk + 0.25));
        q.identity();
        sc.set(0.9 * k, 0.7 * k, 0.9 * k);
        rim.setMatrixAt(i, m.compose(pp, q, sc));
      }
      rim.count = fk > 0.01 ? RIM : 0;
      rim.instanceMatrix.needsUpdate = true;
      light.intensity = phase === 'open' ? 90 + pulse * 30 : phase === 'warning' ? 12 + pulse * 22 : 4;
      // Sparks while rumbling or open.
      const sparkOn = phase === 'calm' ? 0 : phase === 'warning' ? 0.6 : 1;
      sparkMat.opacity += (sparkOn - sparkMat.opacity) * Math.min(1, dt * 3);
      for (let i = 0; i < SPARKS; i++) {
        sparkLife[i]! += dt * sparkSpd[i]! * 0.8;
        if (sparkLife[i]! >= 1) {
          sparkLife[i] = 0;
          sparkPos[i * 3] = (Math.random() - 0.5) * (3 + open * 6);
          sparkPos[i * 3 + 1] = 0.2;
          sparkPos[i * 3 + 2] = (Math.random() - 0.5) * (1 + open);
        }
        sparkPos[i * 3 + 1]! += dt * (1.5 + sparkSpd[i]! * 2);
      }
      sparkAttr.needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      for (const d of disposables) d.dispose();
      rim.dispose();
      light.dispose();
    },
  };
}
