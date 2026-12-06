import * as THREE from 'three';
import { VOLCANO_RADIUS } from '@qztycoon/shared';
import { PALETTE } from './palette';

const HEIGHT = 17;
const TOP_RADIUS = 3.4;
/** Lava streams: starting angle around the cone (radians). */
const STREAMS = [0.4, 2.1, 3.5, 5.0];

/** Deterministic 0..1 hash of a position, so duplicated seam vertices move together. */
function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(Math.round(x * 100) * 12.9898 + Math.round(y * 100) * 78.233 + Math.round(z * 100) * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** Where stream k runs at height h (0 = base, 1 = crater). */
function streamAngle(k: number, h: number): number {
  return STREAMS[k]! + 0.3 * Math.sin(h * 5 + k * 1.7);
}

function isLava(angle: number, h: number): boolean {
  if (h > 0.95) return true; // crater lip glows
  for (let k = 0; k < STREAMS.length; k++) {
    if (h < STREAM_END[k]!) continue;
    let d = Math.abs(angle - streamAngle(k, h)) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    if (d < 0.07 + 0.1 * h) return true;
  }
  return false;
}
/** Height where each stream stops (alternating long and short). */
const STREAM_END = [0.0, 0.18, 0.04, 0.24];

export interface Volcano {
  group: THREE.Group;
  /** Meshes the camera can't pass through. */
  colliders: THREE.Object3D[];
  update(time: number): void;
}

/** Low-poly volcano with glowing lava streams down its sides and a lava crater. */
export function createVolcano(): Volcano {
  const group = new THREE.Group();

  // Cone with jittered vertices; faces are then sorted into rock and lava.
  const cone = new THREE.CylinderGeometry(TOP_RADIUS, VOLCANO_RADIUS, HEIGHT, 30, 10, true);
  const pos = cone.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const h = (v.y + HEIGHT / 2) / HEIGHT;
    if (h > 0.001 && h < 0.999) {
      const k = 1 + (hash3(v.x, v.y, v.z) - 0.5) * 0.16;
      v.x *= k;
      v.z *= k;
      v.y += (hash3(v.z, v.x, v.y) - 0.5) * 0.7;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  const flat = cone.toNonIndexed();
  cone.dispose();
  const fp = flat.attributes.position as THREE.BufferAttribute;
  const rock: number[] = [];
  const rockColors: number[] = [];
  const lava: number[] = [];
  const c1 = new THREE.Color(PALETTE.volcanoRock);
  const c2 = new THREE.Color(PALETTE.volcanoRockLight);
  const tmp = new THREE.Color();
  for (let f = 0; f < fp.count; f += 3) {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let k = 0; k < 3; k++) {
      cx += fp.getX(f + k) / 3;
      cy += fp.getY(f + k) / 3;
      cz += fp.getZ(f + k) / 3;
    }
    const h = (cy + HEIGHT / 2) / HEIGHT;
    const angle = (Math.atan2(cz, cx) + Math.PI * 2) % (Math.PI * 2);
    const target = isLava(angle, h) ? lava : rock;
    for (let k = 0; k < 3; k++) target.push(fp.getX(f + k), fp.getY(f + k), fp.getZ(f + k));
    if (target === rock) {
      tmp.copy(c1).lerp(c2, hash3(cx, cy, cz) * 0.8 + h * 0.2);
      for (let k = 0; k < 3; k++) rockColors.push(tmp.r, tmp.g, tmp.b);
    }
  }
  flat.dispose();

  const rockGeo = new THREE.BufferGeometry();
  rockGeo.setAttribute('position', new THREE.Float32BufferAttribute(rock, 3));
  rockGeo.setAttribute('color', new THREE.Float32BufferAttribute(rockColors, 3));
  rockGeo.computeVertexNormals();
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
  const rockMesh = new THREE.Mesh(rockGeo, rockMat);
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;

  const lavaGeo = new THREE.BufferGeometry();
  lavaGeo.setAttribute('position', new THREE.Float32BufferAttribute(lava, 3));
  lavaGeo.computeVertexNormals();
  const lavaMat = new THREE.MeshStandardMaterial({
    color: PALETTE.lavaDeep,
    emissive: PALETTE.lavaDeep,
    emissiveIntensity: 1.0,
    flatShading: true,
    roughness: 0.6,
  });
  const lavaMesh = new THREE.Mesh(lavaGeo, lavaMat);

  const cone3 = new THREE.Group();
  cone3.add(rockMesh, lavaMesh);
  cone3.position.y = HEIGHT / 2;
  group.add(cone3);

  // Crater: inner wall and a glowing lava pool.
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(TOP_RADIUS * 0.95, TOP_RADIUS * 0.7, 2.2, 16, 1, true),
    new THREE.MeshStandardMaterial({ color: PALETTE.volcanoRock, flatShading: true, side: THREE.BackSide }),
  );
  wall.position.y = HEIGHT - 1.0;
  group.add(wall);
  const poolMat = new THREE.MeshStandardMaterial({ color: PALETTE.lava, emissive: PALETTE.lava, emissiveIntensity: 1.2, flatShading: true });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(TOP_RADIUS * 0.8, 12), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = HEIGHT - 1.4;
  group.add(pool);

  const glow = new THREE.PointLight(PALETTE.lava, 80, 45, 1.6);
  glow.position.set(0, HEIGHT + 2, 0);
  group.add(glow);

  // Small lava pools where the long streams reach the base.
  const pools: THREE.Mesh[] = [];
  for (let k = 0; k < STREAMS.length; k++) {
    if (STREAM_END[k]! > 0.05) continue;
    const a = streamAngle(k, 0);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1.7, 9), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(Math.cos(a) * (VOLCANO_RADIUS - 1.2), 0.05, Math.sin(a) * (VOLCANO_RADIUS - 1.2));
    pool.scale.set(1.3, 1, 1);
    pool.rotation.z = -a;
    group.add(pool);
    pools.push(pool);
  }

  // Boulders around the base so the edge reads as solid.
  const boulderGeo = new THREE.DodecahedronGeometry(1, 0);
  const boulderMat = new THREE.MeshStandardMaterial({ color: PALETTE.rock, flatShading: true, roughness: 0.95 });
  const boulders = new THREE.InstancedMesh(boulderGeo, boulderMat, 26);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < 26; i++) {
    let a = (i / 26) * Math.PI * 2 + hash3(i, 1, 2) * 0.2;
    // Leave room for the lava pools.
    for (let k = 0; k < STREAMS.length; k++) {
      const pa = streamAngle(k, 0);
      if (STREAM_END[k]! <= 0.05 && Math.abs(Math.atan2(Math.sin(a - pa), Math.cos(a - pa))) < 0.2) a += 0.35;
    }
    const size = 0.7 + hash3(i, 3, 4) * 0.9;
    p.set(Math.cos(a) * (VOLCANO_RADIUS - 0.3), size * 0.35, Math.sin(a) * (VOLCANO_RADIUS - 0.3));
    q.setFromEuler(new THREE.Euler(hash3(i, 5, 6) * 3, hash3(i, 7, 8) * 3, 0));
    s.set(size, size * 0.75, size);
    boulders.setMatrixAt(i, m.compose(p, q, s));
  }
  boulders.castShadow = true;
  boulders.receiveShadow = true;
  group.add(boulders);

  // Glowing ore crystals poking out of the slopes.
  const crystalGeo = new THREE.OctahedronGeometry(0.5, 0);
  const crystalMat = new THREE.MeshStandardMaterial({ color: PALETTE.crystal, emissive: PALETTE.crystal, emissiveIntensity: 0.9, flatShading: true });
  const crystals = new THREE.InstancedMesh(crystalGeo, crystalMat, 14);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.2;
    const hgt = 1.5 + hash3(i, 9, 9) * 5;
    const r = VOLCANO_RADIUS - (hgt / HEIGHT) * (VOLCANO_RADIUS - TOP_RADIUS) - 0.2;
    p.set(Math.cos(a) * r, hgt, Math.sin(a) * r);
    q.setFromEuler(new THREE.Euler(0.3, a, 0.5));
    const k = 0.6 + hash3(i, 2, 7) * 0.8;
    s.set(k * 0.7, k * 1.6, k * 0.7);
    crystals.setMatrixAt(i, m.compose(p, q, s));
  }
  group.add(crystals);

  return {
    group,
    colliders: [rockMesh, lavaMesh],
    update(time) {
      const pulse = Math.sin(time * 1.6) * 0.5 + 0.5;
      lavaMat.emissiveIntensity = 0.85 + pulse * 0.4;
      poolMat.emissiveIntensity = 1.0 + pulse * 0.4;
      glow.intensity = 70 + pulse * 25;
      crystalMat.emissiveIntensity = 0.7 + Math.sin(time * 2.3) * 0.25;
    },
  };
}
