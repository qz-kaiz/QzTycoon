import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * Shared kit for code-built machines: beveled blocks with flat shading. Geometries and materials
 * are cached module-wide and shared between every plot, so removing a machine never disposes them.
 */
const geoCache = new Map<string, THREE.BufferGeometry>();
const matCache = new Map<string, THREE.MeshStandardMaterial>();

export function boxGeo(w: number, h: number, d: number, bevel = 0.06): THREE.BufferGeometry {
  const key = `b${w}|${h}|${d}|${bevel}`;
  let g = geoCache.get(key);
  if (!g) {
    const r = Math.min(bevel, w / 2.2, h / 2.2, d / 2.2);
    // One bevel segment gives a broad highlight with 108 triangles instead of 300.
    g = r > 0 ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d);
    geoCache.set(key, g);
  }
  return g;
}

export function cylGeo(rTop: number, rBottom: number, h: number, seg = 10): THREE.BufferGeometry {
  const key = `c${rTop}|${rBottom}|${h}|${seg}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(rTop, rBottom, h, seg);
    geoCache.set(key, g);
  }
  return g;
}

export function sphereGeo(r: number): THREE.BufferGeometry {
  const key = `s${r}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.SphereGeometry(r, 10, 8);
    geoCache.set(key, g);
  }
  return g;
}

/** A flat-shaded material by colour; `glow` adds emissive light in the same colour. */
export function mat(color: number, glow = 0): THREE.MeshStandardMaterial {
  const key = `${color}|${glow}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.75, metalness: 0.05 });
    // Shared, never animated: meshes that use it may be merged into one baked mesh (see bake.ts).
    m.userData.bake = true;
    if (glow > 0) {
      m.emissive.setHex(color);
      m.emissiveIntensity = glow;
    }
    matCache.set(key, m);
  }
  return m;
}

/** Translucent material for ghost previews. */
export const ghostMat = new THREE.MeshStandardMaterial({
  color: 0x9fe8ff,
  emissive: 0x3aa0c0,
  emissiveIntensity: 0.5,
  transparent: true,
  opacity: 0.38,
  depthWrite: false,
});

export function block(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, bevel = 0.06): THREE.Mesh {
  const mesh = new THREE.Mesh(boxGeo(w, h, d, bevel), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function cyl(rTop: number, rBottom: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 10): THREE.Mesh {
  const mesh = new THREE.Mesh(cylGeo(rTop, rBottom, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

export function ball(r: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(sphereGeo(r), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

/** Cheap fixed palette for machines. */
export const C = {
  stone: 0xa39486,
  stoneDark: 0x7d7066,
  brick: 0xb8684a,
  wood: 0x8a5a3a,
  woodDark: 0x5e3b25,
  iron: 0x8e939c,
  ironDark: 0x5c616b,
  copper: 0xd9793b,
  gold: 0xf6b73c,
  lava: 0xff7a1a,
  lavaHot: 0xffb347,
  water: 0x4fc3f7,
  leather: 0xa0693d,
  obsidian: 0x2d2630,
  red: 0xe5484d,
  teal: 0x3bceac,
} as const;

/** Give every mesh of a group the ghost material (shared geometry stays untouched). */
export function toGhost(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if ((o as THREE.Light).isLight) o.visible = false;
    if (m.isMesh) {
      m.material = ghostMat;
      m.castShadow = false;
      m.receiveShadow = false;
    }
  });
}
