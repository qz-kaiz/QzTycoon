import * as THREE from 'three';
import { WORLD_HALF_SIZE } from '@qztycoon/shared';

export interface SceneLights {
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
}

export function addLights(scene: THREE.Scene): SceneLights {
  const hemi = new THREE.HemisphereLight(0xfff4e2, 0xa08aba, 1.48);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe1ae, 2.3);
  sun.position.set(50, 80, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const e = WORLD_HALF_SIZE * 0.9;
  const cam = sun.shadow.camera;
  cam.left = -e;
  cam.right = e;
  cam.top = e;
  cam.bottom = -e;
  cam.near = 10;
  cam.far = 220;
  sun.shadow.radius = 2;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(sun);
  return { hemi, sun };
}

/**
 * Keep the sun's shadow box around `(x, z)` (the player), `range` blocks to each side. The centre snaps to the
 * shadow-map texel grid so shadows do not shimmer while moving. Casters outside the box are not drawn in the shadow pass.
 */
export function followSun(sun: THREE.DirectionalLight, x: number, z: number, range: number): void {
  const cam = sun.shadow.camera;
  if (cam.right !== range) {
    cam.left = -range;
    cam.right = range;
    cam.top = range;
    cam.bottom = -range;
    cam.updateProjectionMatrix();
  }
  const step = (2 * range) / Math.max(1, sun.shadow.mapSize.x);
  const sx = Math.round(x / step) * step;
  const sz = Math.round(z / step) * step;
  if (sun.target.position.x === sx && sun.target.position.z === sz) return;
  sun.target.position.set(sx, 0, sz);
  sun.position.set(sx + 50, 80, sz + 30);
}
