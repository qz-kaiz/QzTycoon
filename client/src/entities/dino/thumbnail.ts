import * as THREE from 'three';
import { DINOS, type BodyType, type DinoDef } from '@qztycoon/shared';
import { DinoRig } from './DinoModel';

/**
 * Lazy dino thumbnails for the Dino-dex and Fossil Lab: each species is drawn once by one shared
 * offscreen renderer into a data URL and cached. Unfound entries use a black silhouette of the body
 * type (so nothing about the species is given away). Jobs run one or two per frame so opening the
 * book never stalls.
 */
const SIZE = 160;
let renderer: THREE.WebGLRenderer | null = null;
let failed = false;
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
const colourCache = new Map<string, string>();
const silhouetteCache = new Map<BodyType, string>();
const silMat = new THREE.MeshBasicMaterial({ color: 0x1b1417 });

function setup(): boolean {
  if (renderer) return true;
  if (failed) return false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdff6ff, 0x6b5a50, 1.7));
    const sun = new THREE.DirectionalLight(0xfff0d0, 2.6);
    sun.position.set(4, 8, 6);
    scene.add(sun);
    camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    return true;
  } catch {
    failed = true;
    renderer = null;
    return false;
  }
}

function render(def: DinoDef, silhouette: boolean): string | null {
  if (!setup() || !renderer) return null;
  const rig = new DinoRig(def, 1);
  rig.root.scale.setScalar(1);
  rig.setBlobVisible(false);
  rig.pose({ walk: 0, phase: 0, time: 0, look: 0.25, hop: 0 });
  rig.root.rotation.y = 0.9;
  scene.add(rig.root);
  scene.overrideMaterial = silhouette ? silMat : null;
  rig.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rig.root);
  const c = box.getCenter(new THREE.Vector3());
  const sz = box.getSize(new THREE.Vector3());
  const radius = Math.max(sz.x, sz.y, sz.z) * 0.62 + 0.05;
  const dist = radius / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  camera.position.set(c.x + dist * 0.35, c.y + dist * 0.25, c.z + dist * 0.9);
  camera.lookAt(c);
  renderer.render(scene, camera);
  const url = (renderer.domElement as HTMLCanvasElement).toDataURL('image/png');
  scene.overrideMaterial = null;
  rig.dispose();
  return url;
}

/** Sync lookup (null if not rendered yet). */
export function cachedThumb(def: DinoDef, silhouette: boolean): string | null {
  return silhouette ? (silhouetteCache.get(def.body) ?? null) : (colourCache.get(def.id) ?? null);
}

type Job = { def: DinoDef; sil: boolean; done: ((url: string | null) => void)[] };
const queue = new Map<string, Job>();
let pumping = false;

function pump(): void {
  if (pumping) return;
  pumping = true;
  const tick = () => {
    const t0 = performance.now();
    while (queue.size && performance.now() - t0 < 6) {
      const [key, job] = queue.entries().next().value as [string, Job];
      queue.delete(key);
      let url = cachedThumb(job.def, job.sil);
      if (!url) {
        const rep = job.sil ? (DINOS.find((d) => d.body === job.def.body) ?? job.def) : job.def;
        url = render(rep, job.sil);
        if (url) (job.sil ? silhouetteCache.set(job.def.body, url) : colourCache.set(job.def.id, url));
      }
      for (const cb of job.done) cb(url);
    }
    if (queue.size) requestAnimationFrame(tick);
    else pumping = false;
  };
  requestAnimationFrame(tick);
}

/** Ask for a thumbnail; `cb` gets a data URL (or null if WebGL is unavailable). Cached results answer next frame. */
export function requestThumb(def: DinoDef, silhouette: boolean, cb: (url: string | null) => void): () => void {
  const hit = cachedThumb(def, silhouette);
  if (hit) {
    cb(hit);
    return () => undefined;
  }
  const key = silhouette ? `s:${def.body}` : `c:${def.id}`;
  let job = queue.get(key);
  if (!job) {
    job = { def, sil: silhouette, done: [] };
    queue.set(key, job);
  }
  job.done.push(cb);
  pump();
  return () => {
    const j = queue.get(key);
    if (j) {
      j.done = j.done.filter((f) => f !== cb);
      if (j.done.length === 0) queue.delete(key);
    }
  };
}
