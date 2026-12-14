import * as THREE from 'three';
import { VOLCANO_RADIUS } from '@qztycoon/shared';
import { glowTexture } from './decor';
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

  // A single watertight shell, including the streams. Each vertex carries its
  // signed angular offsets from the four channels. Interpolate before taking
  // abs() so even narrow veins stay continuous across the faceted rock.
  const cone = new THREE.CylinderGeometry(TOP_RADIUS, VOLCANO_RADIUS, HEIGHT, 48, 18, true);
  const pos = cone.getAttribute('position');
  const v = new THREE.Vector3();
  const color = new THREE.Color();
  const rock = new THREE.Color(PALETTE.volcanoRock);
  const light = new THREE.Color(PALETTE.volcanoRockLight);
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const channels = new THREE.BufferAttribute(new Float32Array(pos.count * 4), 4);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const h = (v.y + HEIGHT / 2) / HEIGHT;
    const a = Math.atan2(v.z, v.x);
    const n = hash3(v.x, v.y, v.z);
    if (h > 0.001 && h < 0.999) {
      const scale = 1 + (n - 0.5) * 0.1 + 0.025 * Math.sin(9 * a);
      v.x *= scale;
      v.z *= scale;
      v.y += (hash3(v.z, v.x, v.y) - 0.5) * 0.45;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
    color.copy(rock).lerp(light, n * 0.64 + 0.14 * h);
    colors.setXYZ(i, color.r, color.g, color.b);
    for (let k = 0; k < 4; k++) {
      // Sine is continuous at the seam. Keep the opposite side of the cone
      // out of each channel using the closest stream to this angular sector.
      const d = a - streamAngle(k, h);
      channels.setComponent(i, k, Math.sin(d));
    }
  }
  cone.setAttribute('color', colors);
  cone.setAttribute('channels', channels);
  const clock = { value: 0 };
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.94 });
  rockMat.onBeforeCompile = (shader) => {
    shader.uniforms.flowTime = clock;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 channels;
        varying vec4 vChannels;
        varying vec3 vCone;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vChannels = channels;
        vCone = vec3(normalize(position.xz), uv.y);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vChannels;
        varying vec3 vCone;
        uniform float flowTime;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float h = vCone.z;
        vec4 facing = vCone.x * vec4(${STREAMS.map(Math.cos).join(',')})
                    + vCone.y * vec4(${STREAMS.map(Math.sin).join(',')});
        vec4 ends = vec4(${STREAM_END.map(n => n.toFixed(2)).join(',')});
        vec4 dist = abs(vChannels) + max(ends - h, 0.0) * 1.7 + step(facing, vec4(0.45));
        // Thin, branching cracks split away from the main lava streams.
        vec4 spur = abs(vChannels - 0.13 - 0.16 * sin(h * 17.0)) * 3.7
                  + step(facing, vec4(0.5)) + 3.0 * max(ends + 0.09 - h, 0.0);
        dist = min(dist, spur);
        float d = min(min(dist.x, dist.y), min(dist.z, dist.w));
        float vein = min(d / (0.072 + h * 0.086), (1.0 - h) * 21.0);
        float flow = 0.5 + 0.5 * sin(h * 54.0 + flowTime * 4.2 + vein * 2.8);
        float heat = 1.0 - smoothstep(0.64, 1.07, vein);
        vec3 molten = mix(vec3(1.8, 0.095, 0.003), vec3(3.1, 0.88, 0.08),
                          (1.0 - smoothstep(0.0, 0.78, vein)) * (0.48 + 0.52 * flow));
        totalEmissiveRadiance += heat * molten + vec3(0.44, 0.04, 0.002) * (1.0 - smoothstep(0.6, 1.85, vein));`);
  };
  const rockMesh = new THREE.Mesh(cone, rockMat);
  rockMesh.position.y = HEIGHT / 2;
  rockMesh.castShadow = rockMesh.receiveShadow = true;
  group.add(rockMesh);

  // Crater: inner wall and a glowing lava pool.
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(TOP_RADIUS * 0.9, TOP_RADIUS * 0.68, 2.2, 48, 1, true),
    new THREE.MeshStandardMaterial({ color: PALETTE.volcanoRock, flatShading: true, side: THREE.BackSide }),
  );
  wall.position.y = HEIGHT - 1.1;
  group.add(wall);
  const poolMat = new THREE.MeshStandardMaterial({ color: PALETTE.lava, emissive: PALETTE.lava, emissiveIntensity: 1.2, flatShading: true });
  // Bridge the shell and inner wall. Use the same angular divisions to seal the lip.
  const rim = new THREE.Mesh(new THREE.RingGeometry(TOP_RADIUS * 0.9, TOP_RADIUS, 48), poolMat);
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = HEIGHT;
  group.add(rim);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(TOP_RADIUS * 0.81, 24), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = HEIGHT - 1.4;
  group.add(pool);

  const glow = new THREE.PointLight(PALETTE.lava, 80, 45, 1.6);
  glow.position.set(0, HEIGHT + 2, 0);
  group.add(glow);

  // Additive light around the lip without a full-screen bloom pass.
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color: 0xff671a, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  halo.position.y = HEIGHT + 0.7;
  halo.scale.set(16, 10, 1);
  group.add(halo);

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
  const boulders = new THREE.InstancedMesh(boulderGeo, boulderMat, 26 + 22);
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
  // Broken basalt teeth around the molten rim share the boulders' draw.
  for (let i = 0; i < 22; i++) {
    const a = (i + 0.16 * hash3(i, 13, 1)) * Math.PI * 2 / 22;
    const r = TOP_RADIUS + 0.08;
    p.set(Math.cos(a) * r, HEIGHT - 0.08, Math.sin(a) * r);
    q.setFromEuler(new THREE.Euler(0.1, -a, 0.18));
    s.set(0.39, 0.32 + 0.64 * hash3(i, 13, 2), 0.48 + 0.14 * hash3(i, 13, 3));
    boulders.setMatrixAt(i + 26, m.compose(p, q, s));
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
    colliders: [rockMesh],
    update(time) {
      const pulse = Math.sin(time * 1.6) * 0.5 + 0.5;
      clock.value = time;
      halo.material.opacity = 0.55 + pulse * 0.26;
      poolMat.emissiveIntensity = 1.0 + pulse * 0.4;
      glow.intensity = 70 + pulse * 25;
      crystalMat.emissiveIntensity = 0.7 + Math.sin(time * 2.3) * 0.25;
    },
  };
}
