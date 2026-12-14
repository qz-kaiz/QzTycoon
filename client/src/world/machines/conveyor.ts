import * as THREE from 'three';
import { block, C, mat } from '../blocks';
import { BELT_POINTS, BELT_SPEED, BELT_WIDTH, BELT_Y } from './belt';
import type { MachineModel } from './types';

const STRIPE = 1.2;
let beltTex: THREE.CanvasTexture | null = null;
let beltMat: THREE.MeshStandardMaterial | null = null;
let ribbon: THREE.BufferGeometry | null = null;

function beltMaterial(): THREE.MeshStandardMaterial {
  if (!beltMat) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 32;
    const g = c.getContext('2d')!;
    g.fillStyle = '#3b3a42';
    g.fillRect(0, 0, 64, 32);
    g.fillStyle = '#282334';
    g.fillRect(0, 0, 2, 32);
    g.fillRect(32, 0, 2, 32);
    g.fillStyle = '#918698';
    for (const y of [2, 28]) {
      g.fillRect(6, y, 3, 2);
      g.fillRect(38, y, 3, 2);
    }
    g.fillStyle = '#e7af63';
    g.beginPath();
    g.moveTo(8, 4);
    g.lineTo(32, 16);
    g.lineTo(8, 28);
    g.lineTo(20, 28);
    g.lineTo(44, 16);
    g.lineTo(20, 4);
    g.fill();
    beltTex = new THREE.CanvasTexture(c);
    beltTex.wrapS = beltTex.wrapT = THREE.RepeatWrapping;
    beltTex.colorSpace = THREE.SRGBColorSpace;
    beltMat = new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.9 });
  }
  return beltMat;
}

/** Share the edge at each right-angle turn so the arrows flow around it without overlapping planes. */
export function beltRibbon(): THREE.BufferGeometry {
  if (ribbon) return ribbon;
  const vertices: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  let distance = 0;
  for (let i = 0; i < BELT_POINTS.length; i++) {
    const p = BELT_POINTS[i]!;
    const prev = BELT_POINTS[i - 1] ?? p;
    const next = BELT_POINTS[i + 1] ?? p;
    distance += Math.hypot(p.x - prev.x, p.z - prev.z);
    const dx = Math.sign(next.x - prev.x);
    const dz = Math.sign(next.z - prev.z);
    for (const side of [-1, 1]) {
      const w = side * BELT_WIDTH / 2;
      vertices.push(p.x - dz * w, BELT_Y, p.z + dx * w);
      uv.push(distance / STRIPE, side === 1 ? 0 : 1);
    }
    const j = i * 2;
    if (i) indices.push(j - 2, j - 1, j, j, j - 1, j + 1);
  }
  ribbon = new THREE.BufferGeometry();
  ribbon.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  ribbon.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  ribbon.setIndex(indices);
  ribbon.computeVertexNormals();
  return ribbon;
}

/**
 * The belt from the droppers to the furnace, in plot-local space (the machine group sits at the
 * conveyor slot, so points are shifted by it). The surface texture scrolls in the travel direction.
 */
export function buildConveyor(slotX: number, slotZ: number): MachineModel {
  const g = new THREE.Group();
  const frame = mat(C.ironDark);
  const leg = mat(C.iron);
  const top = new THREE.Mesh(beltRibbon(), beltMaterial());
  top.position.set(-slotX, 0, -slotZ);
  top.receiveShadow = true;
  g.add(top);
  for (let i = 1; i < BELT_POINTS.length; i++) {
    const a = BELT_POINTS[i - 1]!;
    const b = BELT_POINTS[i]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const yaw = Math.atan2(-(b.z - a.z), b.x - a.x); // plane +x along travel
    const cx = (a.x + b.x) / 2 - slotX;
    const cz = (a.z + b.z) / 2 - slotZ;
    const seg = new THREE.Group();
    seg.position.set(cx, 0, cz);
    seg.rotation.y = yaw;
    // Both corners turn the same way. Stop the inside rail short and extend the outside rail.
    for (const s of [-1, 1]) {
      const z = s * (BELT_WIDTH / 2 + 0.06);
      const start = i > 1 ? -z : 0;
      const end = i < BELT_POINTS.length - 1 ? -z : 0;
      seg.add(block(len + start + end, 0.24, 0.16, frame, (end - start) / 2, BELT_Y - 0.1, z, 0.04));
    }
    for (let t = 0.5; t < len; t += 3) {
      for (const s of [-1, 1]) {
        const x = t - len / 2;
        const z = s * (BELT_WIDTH / 2 + 0.06);
        seg.add(block(0.2, BELT_Y - 0.1, 0.2, leg, x, (BELT_Y - 0.1) / 2, z, 0.03));
        seg.add(block(0.32, 0.28, 0.22, mat(C.copper), x, BELT_Y - 0.1, z, 0.04));
        seg.add(block(0.1, 0.1, 0.26, mat(C.gold), x, BELT_Y - 0.1, z, 0));
      }
    }
    g.add(seg);
  }
  return {
    group: g,
    update(_dt, time) {
      if (beltTex) beltTex.offset.x = -((time * BELT_SPEED) / STRIPE) % 1;
    },
  };
}
