import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Static baking: a forge plot is ~700 small meshes that never move. Drawn one by one that is ~700 draw calls
 * (twice with shadows) per plot. Here the meshes that are provably static are merged into a handful of
 * vertex-coloured meshes, and the originals are only hidden (so un-baking is just a visibility flip).
 *
 * A mesh is baked only when it has one opaque untextured standard material and the caller says it is static
 * (`probeStatic` for machines, a `userData.bake` material flag for plot decor). Everything else (animated parts,
 * buttons, dinos) stays as is.
 */
const SCRATCH = new THREE.Matrix4();
const INV = new THREE.Matrix4();
const COL = new THREE.Color();

/**
 * One baked material per (roughness, metalness), shared by every plot. Glow is a per-vertex `emit` attribute
 * (emissive colour x intensity) added to the emissive light, so glowing and plain blocks merge together.
 */
const bakedMats = new Map<string, THREE.MeshStandardMaterial>();
function bakedMat(src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const key = `${src.roughness}|${src.metalness}`;
  let m = bakedMats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: src.roughness, metalness: src.metalness });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 emit;\nvarying vec3 vEmit;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmit = emit;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vEmit;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEmit;');
    };
    m.customProgramCacheKey = () => 'baked-emit';
    bakedMats.set(key, m);
  }
  return m;
}

export interface Baked {
  /** The merged meshes (add `group` to the scene). */
  readonly group: THREE.Group;
  /** Source meshes that were hidden. */
  readonly sources: THREE.Mesh[];
  /** Unhide the sources and drop the merged meshes. */
  dispose(): void;
}

/** Can this mesh be merged, material-wise (one opaque untextured standard material, plain geometry)? */
export function isBakeable(o: THREE.Object3D): o is THREE.Mesh {
  if (!(o as THREE.Mesh).isMesh || (o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.SkinnedMesh).isSkinnedMesh) return false;
  const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[];
  if (Array.isArray(m) || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return false;
  return !m.transparent && !(m as THREE.MeshStandardMaterial).map && (m as THREE.MeshStandardMaterial).opacity === 1;
}

const distantSurface = new THREE.MeshStandardMaterial({ roughness: 0.75 });

/** A far plot keeps the silhouette, roof pitch, ore colours and glowing trim, but
 * doesn't send hundreds of tiny bevels through both the main and shadow passes.
 * Built alongside the normal bake from the same world matrices, never on a camera move. */
export function distantPlot(root: THREE.Group, sources: readonly THREE.Mesh[]) {
  const group = new THREE.Group();
  const inverse = root.matrixWorld.clone().invert();
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  const local = new THREE.Matrix4();
  const placement = new THREE.Matrix4();
  const blocks: THREE.Mesh[] = [];
  const round: THREE.Mesh[] = [];
  for (const mesh of sources) {
    const geo = mesh.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    geo.boundingBox!.getSize(size);
    if (Math.max(size.x, size.y, size.z) < 0.24) continue;
    (geo instanceof THREE.CylinderGeometry || geo instanceof THREE.SphereGeometry ? round : blocks).push(mesh);
  }
  const batches: THREE.InstancedMesh[] = [];
  function add(parts: THREE.Mesh[], geo: THREE.BufferGeometry): void {
    const count = parts.length;
    const batch = new THREE.InstancedMesh(geo, bakedMat(distantSurface), count);
    const color = new THREE.InstancedBufferAttribute(new Float32Array(3 * count), 3);
    const emit = new THREE.InstancedBufferAttribute(new Float32Array(3 * count), 3);
    geo.setAttribute('color', color);
    geo.setAttribute('emit', emit);
    for (let i = 0; i < count; i++) {
      const mesh = parts[i]!;
      const bounds = mesh.geometry.boundingBox!;
      bounds.getCenter(center);
      bounds.getSize(size);
      local.makeScale(size.x, size.y, size.z).setPosition(center);
      batch.setMatrixAt(i, placement.multiplyMatrices(inverse, mesh.matrixWorld).multiply(local));
      const m = mesh.material as THREE.MeshStandardMaterial;
      color.setXYZ(i, m.color.r, m.color.g, m.color.b);
      const e = m.emissiveIntensity;
      emit.setXYZ(i, m.emissive.r * e, m.emissive.g * e, m.emissive.b * e);
    }
    batch.computeBoundingSphere();
    batch.castShadow = batch.receiveShadow = true;
    group.add(batch);
    batches.push(batch);
  }
  if (blocks.length) add(blocks, new THREE.BoxGeometry());
  if (round.length) add(round, new THREE.CylinderGeometry(0.47, 0.5, 1, 7));
  return {
    group,
    dispose() {
      group.removeFromParent();
      for (const batch of batches) {
        batch.geometry.dispose();
        batch.dispose();
      }
    },
  };
}

/** Merge static geometry in root space, skipping invisible and noBake subtrees. */
export function bakeStatic(root: THREE.Object3D, isStatic: (mesh: THREE.Mesh) => boolean, distant = false): Baked | null {
  root.updateWorldMatrix(true, true);
  INV.copy(root.matrixWorld).invert();
  const buckets = new Map<string, { mat: THREE.MeshStandardMaterial; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }>();
  const sources: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D): void => {
    if (!o.visible || o.userData.noBake) return;
    if (isBakeable(o) && isStatic(o)) {
      const src = o.material as THREE.MeshStandardMaterial;
      // At actor LOD distances a single matte finish is enough. Keep markings and glow.
      const baked = bakedMat(distant ? distantSurface : src);
      const key = `${baked.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { mat: baked, cast: o.castShadow, receive: o.receiveShadow, geos: [], meshes: [] }));
      // BufferGeometry.copy avoids re-running the procedural constructors (notably RoundedBoxGeometry).
      const g = new THREE.BufferGeometry().copy(o.geometry);
      g.morphAttributes = {};
      g.deleteAttribute('uv');
      g.deleteAttribute('uv1');
      if (!g.index) {
        const n = g.attributes.position!.count;
        const idx = new Uint32Array(n);
        for (let i = 0; i < n; i++) idx[i] = i;
        g.setIndex(new THREE.BufferAttribute(idx, 1));
      }
      SCRATCH.multiplyMatrices(INV, o.matrixWorld);
      g.applyMatrix4(SCRATCH);
      const n = g.attributes.position!.count;
      const colors = new Float32Array(n * 3);
      // Wild dinos and other pre-coloured models tint their material per vertex.
      // Preserve this tint when freezing the pose at a distance.
      const tint = src.vertexColors && g.getAttribute('color');
      COL.copy(src.color);
      for (let i = 0; i < n; i++) {
        colors[i * 3] = COL.r * (tint ? tint.getX(i) : 1);
        colors[i * 3 + 1] = COL.g * (tint ? tint.getY(i) : 1);
        colors[i * 3 + 2] = COL.b * (tint ? tint.getZ(i) : 1);
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const emit = new Float32Array(n * 3);
      if (src.emissiveIntensity > 0) {
        COL.copy(src.emissive).multiplyScalar(src.emissiveIntensity);
        for (let i = 0; i < n; i++) {
          emit[i * 3] = COL.r;
          emit[i * 3 + 1] = COL.g;
          emit[i * 3 + 2] = COL.b;
        }
      }
      g.setAttribute('emit', new THREE.BufferAttribute(emit, 3));
      b.geos.push(g);
      b.meshes.push(o);
      return;
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  if (buckets.size === 0) return null;
  const group = new THREE.Group();
  group.name = 'baked';
  const owned: THREE.BufferGeometry[] = [];
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    for (const g of b.geos) g.dispose();
    if (!merged) continue;
    sources.push(...b.meshes);
    merged.computeBoundingSphere();
    owned.push(merged);
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  // Hidden descendants still participate in Three's world-matrix walk.
  const auto = sources.map((s) => s.matrixAutoUpdate);
  for (const s of sources) {
    s.visible = false;
    s.matrixAutoUpdate = false;
  }
  return {
    group,
    sources,
    dispose() {
      sources.forEach((s, i) => {
        s.visible = true;
        s.matrixAutoUpdate = auto[i]!;
      });
      group.removeFromParent();
      for (const g of owned) g.dispose();
    },
  };
}

/** Does this flag-free standard material count as plot decor that never changes (see PlotView)? */
export function isFlaggedStatic(o: THREE.Mesh): boolean {
  const m = o.material as THREE.Material | THREE.Material[];
  return !o.userData.machinePart && !Array.isArray(m) && m.userData.bake === true;
}

/**
 * Which meshes of a machine stay put? Runs `update` at a few times (and in the model's active and idle states)
 * and compares each mesh's matrix, visibility and material (colour, emissive, opacity) against the first sample.
 * Returns the meshes that never changed. The result is cached per model by the caller.
 */
export function probeStatic(model: { group: THREE.Group; update?(dt: number, time: number): void; setActive?(active: boolean): void }): Set<THREE.Mesh> {
  const meshes: THREE.Mesh[] = [];
  model.group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  const stay = new Set(meshes);
  // The material flag describes decor only. A moving piston also uses shared materials.
  for (const mesh of meshes) mesh.userData.machinePart = true;
  if (!model.update && !model.setActive) return stay;
  const matKey = (mesh: THREE.Mesh): string => {
    const m = mesh.material as THREE.MeshStandardMaterial | THREE.Material[];
    if (Array.isArray(m)) return 'multi';
    return `${m.color?.getHex()}|${m.emissive?.getHex()}|${m.emissiveIntensity}|${m.opacity}|${m.visible}`;
  };
  const snap = (): { m: Float32Array; v: boolean[]; k: string[] } => {
    model.group.updateMatrixWorld(true);
    const m = new Float32Array(meshes.length * 16);
    const v: boolean[] = [];
    const k: string[] = [];
    meshes.forEach((mesh, i) => {
      mesh.matrixWorld.toArray(m, i * 16);
      let vis = true;
      for (let p: THREE.Object3D | null = mesh; p && p !== model.group.parent; p = p.parent) vis = vis && p.visible;
      v.push(vis);
      k.push(matKey(mesh));
    });
    return { m, v, k };
  };
  const base = snap();
  for (const active of [true, false]) {
    for (const t of [0.37, 1.13, 2.71]) {
      model.setActive?.(active);
      model.update?.(0.1, t);
      const s = snap();
      for (let i = 0; i < meshes.length; i++) {
        if (s.v[i] !== base.v[i] || s.k[i] !== base.k[i]) stay.delete(meshes[i]!);
        else for (let j = 0; j < 16; j++) if (Math.abs(s.m[i * 16 + j]! - base.m[i * 16 + j]!) > 1e-4) { stay.delete(meshes[i]!); break; }
      }
    }
  }
  model.setActive?.(false);
  return stay;
}
