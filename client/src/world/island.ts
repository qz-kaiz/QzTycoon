import * as THREE from 'three';
import { WORLD_HALF_SIZE } from '@forgefall/shared';

/** Placeholder island: basalt ground + stepped volcano. Returns a disposer. */
export function createIsland(scene: THREE.Scene): () => void {
  scene.background = new THREE.Color(0x5ec8c8);
  scene.fog = new THREE.Fog(0x5ec8c8, 90, 220);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const group = new THREE.Group();

  const basalt = new THREE.MeshStandardMaterial({ color: 0x4b4f58, flatShading: true, roughness: 0.95 });
  mats.push(basalt);

  const size = WORLD_HALF_SIZE * 2;
  const groundGeo = new THREE.BoxGeometry(size, 4, size);
  geos.push(groundGeo);
  const ground = new THREE.Mesh(groundGeo, basalt);
  ground.position.y = -2;
  ground.receiveShadow = true;
  group.add(ground);

  // Lighter checker tiles hint at the block grid and give motion a reference.
  const tileMat = new THREE.MeshStandardMaterial({ color: 0x5a5f69, flatShading: true, roughness: 0.95 });
  mats.push(tileMat);
  const tileGeo = new THREE.BoxGeometry(10, 0.1, 10);
  geos.push(tileGeo);
  const tiles: THREE.Matrix4[] = [];
  for (let i = -5; i < 5; i++) {
    for (let j = -5; j < 5; j++) {
      if ((i + j) % 2 === 0) continue;
      tiles.push(new THREE.Matrix4().makeTranslation(i * 12 + 6, 0.05, j * 12 + 6));
    }
  }
  const tileMesh = new THREE.InstancedMesh(tileGeo, tileMat, tiles.length);
  tiles.forEach((m, i) => tileMesh.setMatrixAt(i, m));
  tileMesh.receiveShadow = true;
  group.add(tileMesh);

  // Volcano: stacked shrinking blocks.
  const rockCols = [0x3a3d44, 0x42454d, 0x4b4f58, 0x555a64];
  const layers = 8;
  for (let i = 0; i < layers; i++) {
    const w = 18 - i * 1.8;
    const h = 1.5;
    const geo = new THREE.BoxGeometry(w, h, w);
    geos.push(geo);
    const mat = new THREE.MeshStandardMaterial({ color: rockCols[i % rockCols.length], flatShading: true, roughness: 0.9 });
    mats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.position.y = h / 2 + i * h;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }
  const topW = 18 - layers * 1.8 + 1;
  const lavaGeo = new THREE.BoxGeometry(topW, 0.6, topW);
  geos.push(lavaGeo);
  const lavaMat = new THREE.MeshStandardMaterial({
    color: 0xff6a1a,
    emissive: 0xff5a00,
    emissiveIntensity: 1.6,
    flatShading: true,
  });
  mats.push(lavaMat);
  const lava = new THREE.Mesh(lavaGeo, lavaMat);
  lava.position.y = layers * 1.5 + 0.1;
  group.add(lava);

  scene.add(group);
  return () => {
    scene.remove(group);
    tileMesh.dispose();
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
  };
}
