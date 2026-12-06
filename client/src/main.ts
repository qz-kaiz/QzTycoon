import * as THREE from 'three';
import { render, h } from 'preact';
import {
  GRAVITY,
  JUMP_SPEED,
  PLAYER_COLORS,
  PLAYER_WALK_SPEED,
  PLOT_COUNT,
  clampToIsland,
  pushOutOfVolcano,
  type AccountInfo,
  type ChatMessage,
} from '@qztycoon/shared';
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
import { Chat, type ChatLine } from './ui/Chat';
import { Hud, type HudState } from './ui/Hud';
import { InfoCard } from './ui/InfoCard';
import { Menu, type MenuScreen } from './ui/Menu';
import { Interactor } from './world/Interactor';
import { createIsland } from './world/island';
import { PlotView } from './world/PlotView';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = createRenderer(canvas);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
handleResize(renderer, camera);
addLights(scene);
const island = createIsland(scene);

const followCam = new FollowCamera(camera);
followCam.colliders = island.colliders;
const input = new Input(canvas);
const interactor = new Interactor(canvas, camera);
const cardLayer = document.createElement('div');
cardLayer.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;';
document.body.appendChild(cardLayer);
const infoCard = new InfoCard(cardLayer);

// Plots: ownership comes from the server; the claim button asks the server.
let myPlot = -1;
let myColor: number = PLAYER_COLORS[0];
const plotViews: PlotView[] = [];
for (let i = 0; i < PLOT_COUNT; i++) {
  const view = new PlotView(i, {
    myPlot: () => myPlot,
    myColor: () => myColor,
    claim: (index) => net?.claimPlot(index),
  });
  plotViews.push(view);
  scene.add(view.group);
  interactor.add(view.button);
}
function resetPlots(): void {
  myPlot = -1;
  for (const v of plotViews) v.setState({ index: v.index, ownerId: '', ownerName: '', ownerColor: 0, reserved: false });
}
// Start downloading the avatar while the player is still on the menu.
void loadDwarf();

// ---------- UI state ----------
let screen: MenuScreen = { kind: 'checking', waking: false };
let hud: HudState | null = null;
let session: { token: string; account: AccountInfo } | null = null;
const uiRoot = document.getElementById('hud')!;

// ---------- Chat ----------
const MUTE_KEY = 'dwarfland.muted';
let chatLines: ChatLine[] = [];
let chatOpen = false;
let chatInitial = '';
let localLineId = 0;
const muted = new Set<string>(
  (() => {
    try {
      return JSON.parse(localStorage.getItem(MUTE_KEY) ?? '[]') as string[];
    } catch {
      return [];
    }
  })(),
);
function saveMuted(): void {
  try {
    localStorage.setItem(MUTE_KEY, JSON.stringify([...muted]));
  } catch {
    /* ignore */
  }
}
const isMuted = (m: ChatMessage) => !m.system && muted.has(m.name.toLowerCase());
const toLine = (m: ChatMessage): ChatLine => ({ id: `s${m.id}`, name: m.name, color: m.color, text: m.text, system: m.system });
function addLocalLine(text: string): void {
  chatLines = [...chatLines.slice(-60), { id: `l${++localLineId}`, name: '', color: 0, text, system: true }];
  renderUi();
}
function openChat(initial: string): void {
  chatOpen = true;
  chatInitial = initial;
  input.clear();
  renderUi();
}
function closeChat(): void {
  if (!chatOpen) return;
  chatOpen = false;
  renderUi();
}
function sendChat(text: string): void {
  if (!text.startsWith('/')) {
    net?.sendChat(text);
    return;
  }
  const [cmd, ...rest] = text.slice(1).split(' ');
  const who = rest.join(' ').trim();
  switch (cmd?.toLowerCase()) {
    case 'mute':
      if (!who) return addLocalLine('Usage: /mute Name');
      muted.add(who.toLowerCase());
      saveMuted();
      return addLocalLine(`Muted ${who}. You won't see their messages. (/unmute ${who} to undo)`);
    case 'unmute':
      if (!who) return addLocalLine('Usage: /unmute Name');
      muted.delete(who.toLowerCase());
      saveMuted();
      return addLocalLine(`Unmuted ${who}.`);
    case 'muted':
      return addLocalLine(muted.size ? `Muted: ${[...muted].join(', ')}` : 'Nobody is muted.');
    default:
      return addLocalLine('Commands: /mute Name, /unmute Name, /muted');
  }
}
window.addEventListener('keydown', (e) => {
  if (chatOpen || !net || !meView) return;
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.key === 'Enter' || e.key === '/') {
    e.preventDefault();
    openChat(e.key === '/' ? '/' : '');
  }
});

function renderUi(): void {
  render(
    h('div', null, [
      hud ? h(Hud, { ...hud, onLogout: logout }) : null,
      hud ? h(Chat, { lines: chatLines, open: chatOpen, initial: chatInitial, onSend: sendChat, onClose: closeChat }) : null,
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
let toastId = 0;
function toast(text: string, error = false): void {
  if (!hud) return;
  const id = ++toastId;
  setHud({ toasts: [...hud.toasts.slice(-2), { id, text, error }] });
  setTimeout(() => hud && setHud({ toasts: hud.toasts.filter((t) => t.id !== id) }), 3500);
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
  hud = { status: 'connecting', playerCount: 0, name: account.name, plot: -1, toasts: [] };
  setScreen({ kind: 'hidden' });

  net = new NetClient(token, {
    status: (status) => setHud({ status }),
    playerCount: (playerCount) => setHud({ playerCount }),
    selfSpawn: (p) => {
      myPos.set(p.x, p.y, p.z);
      myRot = p.rotY;
      myVy = 0;
      myColor = p.color;
      followCam.yaw = p.rotY + Math.PI; // start behind the dwarf
      meView?.dispose();
      meView = new PlayerView(p.name, p.color, false);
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
    plotChanged: (plot) => plotViews[plot.index]?.setState(plot),
    selfPlot: (index) => {
      myPlot = index;
      setHud({ plot: index });
    },
    notice: (m) => toast(m.text, m.error),
    chat: (m) => {
      if (isMuted(m)) return;
      chatLines = [...chatLines.slice(-60), toLine(m)];
      renderUi();
      if (m.system) return;
      if (m.from === net?.sessionId) meView?.say(m.text);
      else remoteViews.get(m.from)?.view.say(m.text);
    },
    chatHistory: (lines) => {
      chatLines = lines.filter((m) => !isMuted(m)).map(toLine);
      renderUi();
    },
  });
  net.start();
}

function stopGame(): void {
  net?.stop();
  net = null;
  resetPlots();
  meView?.dispose();
  meView = null;
  for (const r of remoteViews.values()) r.view.dispose();
  remoteViews.clear();
  hud = null;
  chatLines = [];
  chatOpen = false;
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
      // Stay on the island and slide around the volcano instead of walking into it.
      const onIsland = clampToIsland(myPos.x + vel.x * dt, myPos.z + vel.z * dt);
      const outside = pushOutOfVolcano(onIsland.x, onIsland.z);
      myPos.x = outside.x;
      myPos.z = outside.z;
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

  const time = now / 1000;
  island.update(time, camera);
  for (const v of plotViews) v.update(dt, time, camera);
  interactor.active = !!(net && meView);
  const hovered = interactor.update(net && meView ? myPos : null);
  infoCard.update(hovered, camera);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// Dev-only hook for automated playtests (not in production builds).
if (import.meta.env.DEV) {
  Object.assign(window, {
    __dwarfland: {
      get pos() {
        return { x: myPos.x, y: myPos.y, z: myPos.z };
      },
      get plot() {
        return myPlot;
      },
      get hovered() {
        return interactor.current?.info().title ?? null;
      },
      get chat() {
        return chatLines.map((l) => (l.system ? l.text : `${l.name}: ${l.text}`));
      },
    },
  });
}

renderUi();
void resumeSession();
requestAnimationFrame(frame);
