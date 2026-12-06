/**
 * Dev-only model viewer: `npm run dev`, then open http://localhost:5173/dev/model-viewer.html
 * Query params: ?model=dwarf&anim=Walk&yaw=30&dist=4&color=4ecdc4
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x5ec8c8);
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
scene.add(new THREE.HemisphereLight(0xbfefff, 0x4a3b36, 1.2));
const sun = new THREE.DirectionalLight(0xffe2b0, 2.6);
sun.position.set(3, 6, 4);
sun.castShadow = true;
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(4, 32), new THREE.MeshStandardMaterial({ color: 0x55504c }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const resize = () => {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();

const yaw = THREE.MathUtils.degToRad(Number(params.get('yaw') ?? 25));
const dist = Number(params.get('dist') ?? 4.2);
const lookY = Number(params.get('y') ?? 1.0);
camera.position.set(Math.sin(yaw) * dist, lookY + 0.4, Math.cos(yaw) * dist);
camera.lookAt(0, lookY, 0);

const model = params.get('model') ?? 'dwarf';
const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/${model}.glb`);
gltf.scene.traverse((o) => {
  if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
  if (mat?.name === 'Tunic' && params.get('color')) mat.color.set(`#${params.get('color')}`);
});
scene.add(gltf.scene);
const mixer = new THREE.AnimationMixer(gltf.scene);
const ui = document.getElementById('ui')!;
let current: THREE.AnimationAction | null = null;
const play = (name: string) => {
  const clip = gltf.animations.find((a) => a.name === name);
  if (!clip) return;
  current?.fadeOut(0.2);
  current = mixer.clipAction(clip).reset().fadeIn(0.2).play();
};
for (const clip of gltf.animations) {
  const b = document.createElement('button');
  b.textContent = clip.name;
  b.onclick = () => play(clip.name);
  ui.appendChild(b);
}
play(params.get('anim') ?? 'Idle');
const t0 = Number(params.get('t') ?? -1);
if (t0 >= 0) {
  mixer.update(t0);
  renderer.render(scene, camera);
} else {
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    mixer.update(clock.getDelta());
    renderer.render(scene, camera);
  });
}
(window as unknown as { ready: boolean }).ready = true;
console.log('clips', gltf.animations.map((a) => `${a.name}:${a.duration.toFixed(2)}s`).join(' '));
