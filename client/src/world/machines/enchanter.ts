import * as THREE from 'three';
import { block, C, mat } from '../blocks';
import type { MachineModel } from './types';

/** A stone table with a glowing rune circle and floating runes that circle above it. */
export function buildEnchanter(): MachineModel {
  const g = new THREE.Group();
  const stone = mat(C.stone);
  const dark = mat(C.stoneDark);
  const runeMat = new THREE.MeshStandardMaterial({ color: 0xc89bff, emissive: 0xa56bff, emissiveIntensity: 1.3, flatShading: true });
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xd9b8ff, emissive: 0xb07bff, emissiveIntensity: 1.2, flatShading: true, transparent: true, opacity: 0.9 });
  // Table: base, legs, a thick top and carved trim.
  g.add(block(3.0, 0.3, 2.2, dark, 0, 0.15, 0, 0.08));
  for (const [x, z] of [[-1.1, -0.7], [1.1, -0.7], [-1.1, 0.7], [1.1, 0.7]] as const) g.add(block(0.5, 0.9, 0.5, stone, x, 0.75, z, 0.1));
  g.add(block(3.0, 0.4, 2.2, stone, 0, 1.4, 0, 0.12));
  g.add(block(3.2, 0.14, 2.4, dark, 0, 1.64, 0, 0.05));
  // Rune circle on the tabletop.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.07, 6, 18), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 1.74;
  g.add(ring);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.05, 6, 14), ringMat);
  ring2.rotation.x = Math.PI / 2;
  ring2.position.y = 1.75;
  g.add(ring2);
  // A spellbook and a candle crystal.
  const book = block(0.8, 0.14, 0.6, mat(0x6a3a8a), -1.0, 1.78, 0.5, 0.05);
  book.rotation.y = 0.3;
  g.add(book);
  g.add(block(0.3, 0.55, 0.3, mat(0xb07bff, 0.9), 1.2, 2.0, -0.6, 0.1));
  // Floating runes.
  const geo = new THREE.OctahedronGeometry(0.22, 0);
  const runes = new THREE.InstancedMesh(geo, runeMat, 5);
  runes.position.y = 2.5;
  runes.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.6);
  runes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  g.add(runes);
  const r = new THREE.Object3D();
  r.scale.set(0.8, 1.4, 0.4);
  return {
    group: g,
    update(_dt, time) {
      for (let i = 0; i < runes.count; i++) {
        const a = time * 0.9 + (i / runes.count) * Math.PI * 2;
        r.position.set(Math.cos(a), Math.sin(time * 2 + i * 1.3) * 0.18, Math.sin(a) * 0.75);
        r.rotation.y = a * 2;
        r.updateMatrix();
        runes.setMatrixAt(i, r.matrix);
      }
      runes.instanceMatrix.needsUpdate = true;
      ring.rotation.z = time * 0.6;
      ring2.rotation.z = -time * 0.9;
      runeMat.emissiveIntensity = 1.2 + Math.sin(time * 3) * 0.3;
      ringMat.emissiveIntensity = 1.1 + Math.sin(time * 2.2) * 0.25;
    },
    dispose() {
      runeMat.dispose();
      runes.dispose();
      ringMat.dispose();
      geo.dispose();
      ring.geometry.dispose();
      ring2.geometry.dispose();
    },
  };
}
