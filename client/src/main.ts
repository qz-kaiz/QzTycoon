import * as THREE from 'three';
import { render, h } from 'preact';
import { GRAVITY, JUMP_SPEED, PLAYER_WALK_SPEED, WORLD_HALF_SIZE, type AccountInfo } from '@qztycoon/shared';
import { FollowCamera } from './engine/camera';
import { Input } from './engine/input';
import { addLights } from './engine/lights';
import { createRenderer, handleResize } from './engine/renderer';
import { loadDwarf } from './entities/dwarfModel';
import { PlayerView } from './entities/PlayerView';
import { AuthApiError, authApi, loadToken, saveToken } from './net/auth';
import { backoffMs } from './net/backoff';
import { NetClient } from './net/NetClient';
import type { Pose } from './net/interpolation';
import { Hud, type HudState } from './ui/Hud';
import { Menu, type MenuScreen } from './ui/Menu';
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
// Start downloading the avatar while the player is still on the menu.
void loadDwarf();

// ---------- UI state ----------
let screen: MenuScreen = { kind: 'checking', waking: false };
let hud: HudState | null = null;
let session: { token: string; account: AccountInfo } | null = null;
const uiRoot = document.getElementById('hud')!;

function renderUi(): void {
  render(
    h('div', null, [
      hud ? h(Hud, { ...hud, onLogout: logout }) : null,
      h(Menu, { screen, onSignedIn, onPlay: () => session && startGame(), onLogout: logout }),
    ]),
    uiRoot,
  );
}
function setScreen(s: MenuScreen): void {
  screen = s;
  renderUi();
}
function setHud(patch: Partial<HudState>): void {
  if (hud) Object.assign(hud, patch);
  renderUi();
}

// ---------- Session flow ----------
async function resumeSession(): Promise<void> {
  const token = loadToken();
  if (!token) return setScreen({ kind: 'signedOut' });
  setScreen({ kind: 'checking', waking: false });
  const wakeTimer = setTimeout(() => screen.kind === 'checking' && setScreen({ kind: 'checking', waking: true }), 3000);
  for (let attempt = 0; ; attempt++) {
    try {
      const me = await authApi.me(token);
      clearTimeout(wakeTimer);
      session = { token, account: me.account };
      return setScreen({ kind: 'welcome', account: me.account });
    } catch (e) {
      if (e instanceof AuthApiError && e.code === 'unauthorized') {
        clearTimeout(wakeTimer);
        saveToken(null);
        return setScreen({ kind: 'signedOut', notice: 'Your session ended. Please log in again.' });
      }
      // Server asleep or unreachable: keep the token and keep trying.
      await new Promise((r) => setTimeout(r, backoffMs(attempt)));
    }
  }
}

function onSignedIn(token: string, account: AccountInfo): void {
  saveToken(token);
  session = { token, account };
  startGame();
}

function logout(): void {
  stopGame();
  if (session) void authApi.logout(session.token);
  session = null;
  saveToken(null);
  setScreen({ kind: 'signedOut' });
}

// ---------- Game ----------
let net: NetClient | null = null;
let meView: PlayerView | null = null;
const myPos = new THREE.Vector3(0, 0, 20);
let myRot = 0;
let myVy = 0;
interface RemoteView {
  view: PlayerView;
  lastX: number;
  lastZ: number;
  speed: number;
}
const remoteViews = new Map<string, RemoteView>();

function startGame(): void {
  if (!session) return;
  stopGame();
  const { token, account } = session;
  hud = { status: 'connecting', playerCount: 0, name: account.name };
  setScreen({ kind: 'hidden' });

  net = new NetClient(token, {
    status: (status) => setHud({ status }),
    playerCount: (playerCount) => setHud({ playerCount }),
    selfSpawn: (p) => {
      myPos.set(p.x, p.y, p.z);
      myRot = p.rotY;
      myVy = 0;
      meView?.dispose();
      meView = new PlayerView(p.name, p.color);
      scene.add(meView.root);
      followCam.snapTo(myPos);
    },
    correctPosition: (x, y, z) => {
      myPos.set(x, y, z);
      myVy = 0;
    },
    remoteAdded: (p) => {
      const view = new PlayerView(p.name, p.color);
      remoteViews.set(p.id, { view, lastX: NaN, lastZ: NaN, speed: 0 });
      scene.add(view.root);
    },
    remoteRemoved: (id) => {
      remoteViews.get(id)?.view.dispose();
      remoteViews.delete(id);
    },
    authFailed: () => {
      stopGame();
      session = null;
      saveToken(null);
      setScreen({ kind: 'signedOut', notice: 'Your session ended. Please log in again.' });
    },
    replaced: () => {
      stopGame();
      if (session) setScreen({ kind: 'replaced', account: session.account });
    },
  });
  net.start();
}

function stopGame(): void {
  net?.stop();
  net = null;
  meView?.dispose();
  meView = null;
  for (const r of remoteViews.values()) r.view.dispose();
  remoteViews.clear();
  hud = null;
}

// ---------- Frame loop ----------
const vel = { x: 0, z: 0 };
const pose: Pose = { x: 0, y: 0, z: 0, rotY: 0 };
let last = performance.now();
let menuYaw = 0;

function frame(): void {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  if (net && meView) {
    followCam.orbit(input.consumeYaw(), input.consumePitch());
    followCam.zoom(input.consumeZoom());
    const moving = input.getVelocity(followCam.yaw, vel);
    if (moving) {
      myPos.x = THREE.MathUtils.clamp(myPos.x + vel.x * dt, -WORLD_HALF_SIZE, WORLD_HALF_SIZE);
      myPos.z = THREE.MathUtils.clamp(myPos.z + vel.z * dt, -WORLD_HALF_SIZE, WORLD_HALF_SIZE);
      myRot = Math.atan2(vel.x, vel.z);
    }
    // Jump + gravity (the island is flat for now: ground is y = 0).
    if (input.consumeJump() && myPos.y <= 0.001) myVy = JUMP_SPEED;
    if (myPos.y > 0 || myVy > 0) {
      myVy -= GRAVITY * dt;
      myPos.y += myVy * dt;
      if (myPos.y <= 0) {
        myPos.y = 0;
        myVy = 0;
      }
    }
    meView.setPose(myPos.x, myPos.y, myPos.z, myRot);
    meView.update(dt, moving ? PLAYER_WALK_SPEED : 0, myPos.y > 0.05);
    net.sendMove(now, myPos.x, myPos.y, myPos.z, myRot);
    followCam.update(dt, myPos);
  } else {
    // Menu backdrop: slow orbit around the island.
    menuYaw += dt * 0.08;
    camera.position.set(Math.sin(menuYaw) * 75, 38, Math.cos(menuYaw) * 75);
    camera.lookAt(0, 4, 0);
  }

  if (net) {
    for (const [id, r] of net.remotes) {
      const rv = remoteViews.get(id);
      if (!rv || !r.buffer.sample(now, pose)) continue;
      // Speed from how far the interpolated pose moved this frame (smoothed), for the walk cycle.
      if (!Number.isNaN(rv.lastX) && dt > 0) {
        const inst = Math.hypot(pose.x - rv.lastX, pose.z - rv.lastZ) / dt;
        rv.speed += (Math.min(inst, PLAYER_WALK_SPEED * 1.5) - rv.speed) * (1 - Math.exp(-dt * 10));
      }
      rv.lastX = pose.x;
      rv.lastZ = pose.z;
      rv.view.setPose(pose.x, pose.y, pose.z, pose.rotY);
      rv.view.update(dt, rv.speed, pose.y > 0.05);
    }
  }

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

renderUi();
void resumeSession();
requestAnimationFrame(frame);
