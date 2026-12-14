import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * The player dwarf, built by tools/blender/build_dwarf.py and served from public/models.
 * Loaded once; each player gets a clone that shares geometry, textures and clips.
 */
export interface DwarfTemplate {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
}

let pending: Promise<DwarfTemplate> | null = null;

/** The GLB animates joints, not the individual pieces of the beard, glasses and eyes.
 * Merge rigid siblings once on the template. Keep the exact materials and smooth normals,
 * and keep the two cuffs separate from the sleeves so they can take the plot colour. */
export function batchDwarf(root: THREE.Object3D): void {
  const joints = new Set<THREE.Object3D>();
  root.traverse((part) => {
    if (part instanceof THREE.Mesh && part.parent) joints.add(part.parent);
  });
  for (const joint of joints) {
    const byMaterial = new Map<THREE.Material, THREE.Mesh[]>();
    for (const part of joint.children) {
      if (!(part instanceof THREE.Mesh) || part instanceof THREE.SkinnedMesh ||
          part.children.length || Array.isArray(part.material) || part.name.startsWith('Cuff')) continue;
      let group = byMaterial.get(part.material);
      if (!group) byMaterial.set(part.material, group = []);
      group.push(part);
    }
    for (const [material, parts] of byMaterial) {
      if (parts.length < 2) continue;
      const pieces = parts.map((part) => {
        part.updateMatrix();
        const geometry = part.geometry.clone();
        // Untextured Blender primitives don't all export UVs.
        geometry.deleteAttribute('uv');
        return geometry.applyMatrix4(part.matrix);
      });
      const geometry = mergeGeometries(pieces);
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = parts[0]!.name;
      joint.remove(...parts);
      joint.add(mesh);
    }
  }
}

export function loadDwarf(): Promise<DwarfTemplate> {
  pending ??= new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/dwarf.glb`).then((gltf) => {
    batchDwarf(gltf.scene);
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = false;
      }
    });
    return { scene: gltf.scene, clips: gltf.animations };
  });
  return pending;
}

/** Keep the warm orange body and sleeves. Cuffs and hem match the player's plot. */
export function instantiateDwarf(t: DwarfTemplate, tunicColor: number): { root: THREE.Object3D; tunic: THREE.MeshStandardMaterial | null } {
  const root = cloneSkeleton(t.scene);
  let tunic: THREE.MeshStandardMaterial | null = null;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat.name === 'Tunic' && (mesh.name.startsWith('Cuff') || mesh.name === 'Hem')) {
      tunic ??= mat.clone();
      tunic.color.setHex(tunicColor);
      mesh.material = tunic;
    }
  });
  return { root, tunic };
}
