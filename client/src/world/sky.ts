import * as THREE from 'three';
import { PALETTE } from './palette';

/** Gradient sky dome that follows the camera (so it never hits the far plane). */
export function createSky(scene: THREE.Object3D): (camera: THREE.Camera) => void {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(PALETTE.skyTop) },
      horizon: { value: new THREE.Color(PALETTE.skyHorizon) },
      fogColor: { value: new THREE.Color(PALETTE.fog) },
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
        c = mix(c, fogColor, smoothstep(0.05, -0.08, h));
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
