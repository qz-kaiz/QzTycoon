import * as THREE from 'three';
import { WORLD_HALF_SIZE } from '@qztycoon/shared';

export interface SceneLights {
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
}

export function addLights(scene: THREE.Scene): SceneLights {
  const hemi = new THREE.HemisphereLight(0xbfefff, 0x4a3b36, 1.1);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe2b0, 2.6);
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
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(sun);
  return { hemi, sun };
}
