import * as THREE from 'three';
import { PALETTE } from './palette';

/** Gradient sky dome that follows the camera (so it never hits the far plane). */
export interface SkyColors {
  top: number;
  horizon: number;
  fog: number;
}

export function createSky(scene: THREE.Object3D, colors: SkyColors = { top: PALETTE.skyTop, horizon: PALETTE.skyHorizon, fog: PALETTE.fog }): (camera: THREE.Camera) => void {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(colors.top) },
      horizon: { value: new THREE.Color(colors.horizon) },
      fogColor: { value: new THREE.Color(colors.fog) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 fogColor;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 c = mix(horizon, top, smoothstep(0.0, 0.55, h));
        // Below the horizon, fade into the fog color so the sea's edge disappears.
        c = mix(c, fogColor, 1.0 - smoothstep(-0.08, 0.05, h));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(350, 32, 16), mat);
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  scene.add(dome);
  return (camera) => dome.position.copy(camera.position);
}
