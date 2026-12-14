import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { batchDwarf, instantiateDwarf } from './dwarfModel';

it('batches the shipped GLB without changing triangles, animation joints, cap or player trim', async () => {
  const data = readFileSync(new URL('../../public/models/dwarf.glb', import.meta.url));
  const { scene, animations } = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, '');
  const stats = () => {
    let meshes = 0;
    let indices = 0;
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      meshes++;
      indices += o.geometry.index?.count ?? o.geometry.getAttribute('position').count;
    });
    return { meshes, indices };
  };
  const before = stats();
  batchDwarf(scene);
  expect(stats().meshes).toBeLessThanOrEqual(before.meshes / 2);
  expect(stats().indices).toBe(before.indices);
  const { root, tunic } = instantiateDwarf({ scene, clips: animations }, 0x50a9ff);
  for (const clip of animations) {
    for (const track of clip.tracks) expect(root.getObjectByName(track.name.split('.')[0]!)).toBeDefined();
  }
  expect(root.getObjectByName('Cap')).toBeDefined();
  expect(root.getObjectByName('EyeL')).toBeDefined();
  expect(tunic?.color.getHex()).toBe(0x50a9ff);
  expect((root.getObjectByName('CuffL') as THREE.Mesh).material).toBe(tunic);
  expect((root.getObjectByName('SleeveL') as THREE.Mesh).material).not.toBe(tunic);
});
