import * as THREE from 'three';
import { PLAYER_COLORS, WORLD_HALF_SIZE } from '@forgefall/shared';
import { FollowCamera } from './engine/camera';
import { Input } from './engine/input';
import { addLights } from './engine/lights';
import { createRenderer, handleResize } from './engine/renderer';
import { PlayerView } from './entities/PlayerView';
import { NetClient, type ConnectionStatus } from './net/NetClient';
import { getTempName } from './net/name';
import type { Pose } from './net/interpolation';
import { mountHud, type HudState } from './ui/Hud';
import { createIsland } from './world/island';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = createRenderer(canvas);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
handleResize(renderer, camera);
addLights(scene);
createIsland(scene);

const followCam = new FollowCamera(camera);
const input = new Input(canvas);

// HUD
const name = getTempName();
const hud: HudState = { status: 'connecting', playerCount: 0, name };
const updateHud = mountHud(document.getElementById('hud')!, hud);
const setHud = (patch: Partial<HudState>) => updateHud(Object.assign(hud, patch));

// Local player (predicted). Shown at a default spot until the server tells us where we spawned.
let meView = new PlayerView(name, PLAYER_COLORS[0]);
scene.add(meView.root);
const myPos = new THREE.Vector3(0, 0, 20);
let myRot = 0;
followCam.snapTo(myPos);

const remoteViews = new Map<string, PlayerView>();

const net = new NetClient(name, {
  status: (status: ConnectionStatus) => setHud({ status }),
  playerCount: (playerCount) => setHud({ playerCount }),
  selfSpawn: (p) => {
    myPos.set(p.x, p.y, p.z);
    myRot = p.rotY;
    // Recreate own view with the server-assigned color.
    meView.dispose();
    meView = new PlayerView(p.name, p.color);
    scene.add(meView.root);
    followCam.snapTo(myPos);
  },
  correctPosition: (x, y, z) => myPos.set(x, y, z),
  remoteAdded: (p) => {
    const v = new PlayerView(p.name, p.color);
    remoteViews.set(p.id, v);
    scene.add(v.root);
  },
  remoteRemoved: (id) => {
    remoteViews.get(id)?.dispose();
    remoteViews.delete(id);
  },
});
net.start();

const vel = { x: 0, z: 0 };
const pose: Pose = { x: 0, y: 0, z: 0, rotY: 0 };
let last = performance.now();

function frame(): void {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  followCam.yaw += input.consumeYaw(dt);
  if (input.getVelocity(followCam.yaw, vel)) {
    myPos.x = THREE.MathUtils.clamp(myPos.x + vel.x * dt, -WORLD_HALF_SIZE, WORLD_HALF_SIZE);
    myPos.z = THREE.MathUtils.clamp(myPos.z + vel.z * dt, -WORLD_HALF_SIZE, WORLD_HALF_SIZE);
    myRot = Math.atan2(vel.x, vel.z);
  }
  meView.setPose(myPos.x, myPos.y, myPos.z, myRot);
  net.sendMove(now, myPos.x, myPos.y, myPos.z, myRot);

  for (const [id, r] of net.remotes) {
    if (r.buffer.sample(now, pose)) remoteViews.get(id)?.setPose(pose.x, pose.y, pose.z, pose.rotY);
  }

  followCam.update(dt, myPos);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
