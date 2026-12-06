import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';

/**
 * The player dwarf, built by tools/blender/build_dwarf.py and served from public/models.
 * Loaded once; each player gets a clone that shares geometry, textures and clips.
 */
export interface DwarfTemplate {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
}

let pending: Promise<DwarfTemplate> | null = null;

export function loadDwarf(): Promise<DwarfTemplate> {
  pending ??= new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/dwarf.glb`).then((gltf) => {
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

/** A per-player copy. The "Tunic" material is cloned so it can take the player's color. */
export function instantiateDwarf(t: DwarfTemplate, tunicColor: number): { root: THREE.Object3D; tunic: THREE.MeshStandardMaterial | null } {
  const root = cloneSkeleton(t.scene);
  let tunic: THREE.MeshStandardMaterial | null = null;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat.name === 'Tunic') {
      tunic ??= mat.clone();
      tunic.color.setHex(tunicColor);
      mesh.material = tunic;
    }
  });
  return { root, tunic };
}
