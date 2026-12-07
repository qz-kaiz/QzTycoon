import * as THREE from 'three';

export function createRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  return renderer;
}

/** Keeps the renderer and camera in sync with the window. Returns a disposer. */
/** The highest pixel ratio the renderer may use; the quality setting changes it. */
export const renderLimits = { pixelRatioCap: 2 };

export function handleResize(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): () => void {
  const apply = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, renderLimits.pixelRatioCap));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('dwarfland:relayout', apply);
  return () => {
    window.removeEventListener('resize', apply);
    window.removeEventListener('dwarfland:relayout', apply);
  };
}
