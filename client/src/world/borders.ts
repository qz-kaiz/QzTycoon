import * as THREE from 'three';
import { PLOT_SIZE } from '@qztycoon/shared';

/** Fence line sits just outside the plot square (plot-local). */
export const FENCE_HALF = PLOT_SIZE / 2 + 0.7;
const GATE_HALF = 2.2;
const POST_STEP = 1.5;

export interface Borders {
  group: THREE.Group;
  /** `mine` = the local player owns the plot: the gate field fades away for them. */
  update(time: number, mine: boolean): void;
  setColor(hex: number): void;
  dispose(): void;
}

/**
 * The glowing energy fence of a plot with the Plot Borders upgrade: soft blue posts, a shimmering
 * top line, a faint wall, and a gate arch at the front (-z, facing the volcano).
 */
export function createBorders(): Borders {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(d: T): T => {
    disposables.push(d);
    return d;
  };
  const postMat = track(new THREE.MeshStandardMaterial({ color: 0x9fdcff, emissive: 0x3aa8ff, emissiveIntensity: 0.8, flatShading: true, roughness: 0.4 }));
  const lineMat = track(new THREE.MeshBasicMaterial({ color: 0x7ad0ff, transparent: true, opacity: 0.85 }));
  const wallMat = track(new THREE.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
  const gateMat = track(new THREE.MeshBasicMaterial({ color: 0x66c4ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  const archMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x6cc8ff, emissiveIntensity: 1.0, flatShading: true }));

  const posts: { x: number; z: number }[] = [];
  const side = (fixed: number, axis: 'x' | 'z') => {
    for (let t = -FENCE_HALF; t <= FENCE_HALF + 0.01; t += POST_STEP) {
      const x = axis === 'x' ? t : fixed;
      const z = axis === 'x' ? fixed : t;
      if (axis === 'x' && fixed < 0 && Math.abs(t) < GATE_HALF + 0.4) continue; // gate opening
      posts.push({ x, z });
    }
  };
  side(-FENCE_HALF, 'x');
  side(FENCE_HALF, 'x');
  side(-FENCE_HALF, 'z');
  side(FENCE_HALF, 'z');
  const postGeo = track(new THREE.BoxGeometry(0.28, 1.7, 0.28));
  const inst = new THREE.InstancedMesh(postGeo, postMat, posts.length);
  const m = new THREE.Matrix4();
  posts.forEach((p, i) => inst.setMatrixAt(i, m.makeTranslation(p.x, 0.85, p.z)));
  inst.castShadow = false;
  group.add(inst);
  const capGeo = track(new THREE.OctahedronGeometry(0.22, 0));
  const caps = new THREE.InstancedMesh(capGeo, archMat, posts.length);
  posts.forEach((p, i) => caps.setMatrixAt(i, m.makeTranslation(p.x, 1.9, p.z)));
  group.add(caps);

  // All five panels share their pulse. Batch each layer once, including the split at the gate.
  wallMat.forceSinglePass = gateMat.forceSinglePass = true;
  const lines = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1, 0.1, 0.1)), lineMat, 5);
  const walls = new THREE.InstancedMesh(track(new THREE.PlaneGeometry(1, 1.4)), wallMat, 5);
  group.add(lines, walls);
  let panel = 0;
  const seg = (len: number, x: number, z: number, rotY: number) => {
    m.makeRotationY(rotY).scale(new THREE.Vector3(len, 1, 1));
    lines.setMatrixAt(panel, m.setPosition(x, 1.55, z));
    walls.setMatrixAt(panel++, m.setPosition(x, 0.85, z));
  };
  const full = FENCE_HALF * 2;
  const fl = FENCE_HALF - GATE_HALF - 0.4;
  seg(fl, -(GATE_HALF + 0.4 + fl / 2), -FENCE_HALF, 0);
  seg(fl, GATE_HALF + 0.4 + fl / 2, -FENCE_HALF, 0);
  seg(full, 0, FENCE_HALF, 0);
  seg(full, -FENCE_HALF, 0, Math.PI / 2);
  seg(full, FENCE_HALF, 0, Math.PI / 2);

  // Gate arch with a field across it that only the owner can pass.
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 3.6, 0.5)), archMat);
    post.position.set(s * (GATE_HALF + 0.3), 1.8, -FENCE_HALF);
    group.add(post);
  }
  const lintel = new THREE.Mesh(track(new THREE.BoxGeometry(GATE_HALF * 2 + 1.1, 0.5, 0.5)), archMat);
  lintel.position.set(0, 3.7, -FENCE_HALF);
  group.add(lintel);
  const field = new THREE.Mesh(track(new THREE.PlaneGeometry(GATE_HALF * 2 + 0.4, 3.4)), gateMat);
  field.position.set(0, 1.7, -FENCE_HALF);
  group.add(field);

  return {
    group,
    update(time, mine) {
      postMat.emissiveIntensity = 0.7 + Math.sin(time * 2.2) * 0.2;
      archMat.emissiveIntensity = 0.9 + Math.sin(time * 3) * 0.25;
      lineMat.opacity = 0.65 + Math.sin(time * 4) * 0.2;
      wallMat.opacity = 0.12 + Math.sin(time * 1.6) * 0.04;
      gateMat.opacity = mine ? 0 : 0.28 + Math.sin(time * 5) * 0.1;
      field.visible = !mine;
    },
    setColor(hex) {
      archMat.emissive.setHex(hex);
    },
    dispose() {
      group.removeFromParent();
      inst.dispose();
      caps.dispose();
      lines.dispose();
      walls.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
