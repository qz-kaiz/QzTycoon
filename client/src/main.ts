import * as THREE from 'three';
import { render, h } from 'preact';
import {
  GRAVITY,
  JUMP_SPEED,
  PLAYER_COLORS,
  PLAYER_WALK_SPEED,
  MINE_RANGE,
  MINE_SWING_MS,
  ORES,
  PLOT_COUNT,
  backpackCapacity,
  clampToIsland,
  formatCash,
  pickaxeTier,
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
import { cheapestAffordable, edgeArrow, pushOutOfCircles, ROCK_COLLIDE_RADIUS, type EdgeArrow, type OreCounts } from './logic/econ';
import { EdgeArrowEl, centerOf, flyCoins } from './ui/fx';
import { Fx } from './world/Fx';
import { Interactor } from './world/Interactor';
import { RockField } from './world/RockField';
import { createIsland } from './world/island';
import { PlotView } from './world/PlotView';
import { createShowcase, type Showcase } from './dev/showcase';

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
const fx = new Fx();
scene.add(fx.group);
const rockField = new RockField(fx);
scene.add(rockField.group);
const edgeArrowEl = new EdgeArrowEl(document.body);

// The local player's economy (server-authoritative; we only display it).
let myCash = 0;
let myCarried: OreCounts = {};
let myMined: OreCounts = {};
const plotOwned: ReadonlySet<string>[] = [];
let myOwned: ReadonlySet<string> = new Set();
const capacity = () => backpackCapacity(myOwned);

// Plots: ownership comes from the server; the claim button asks the server.
let myPlot = -1;
let myColor: number = PLAYER_COLORS[0];
const plotViews: PlotView[] = [];
for (let i = 0; i < PLOT_COUNT; i++) {
  const view = new PlotView(i, {
    myPlot: () => myPlot,
    myColor: () => myColor,
    claim: (index) => net?.claimPlot(index),
    stats: () => ({ cash: myCash, carried: myCarried, mined: myMined, capacity: capacity() }),
    deposit: () => net?.deposit(),
    collect: () => net?.collect(),
    buy: (id) => net?.buy(id),
    addButton: (b) => interactor.add(b),
    removeButton: (b) => interactor.remove(b),
  });
  plotViews.push(view);
  scene.add(view.group);
  interactor.add(view.button);
}
function resetPlots(): void {
  myPlot = -1;
  for (const v of plotViews) v.setState({ index: v.index, ownerId: '', ownerName: '', ownerColor: 0, reserved: false, owned: [], vault: 0, furnace: new Map() });
  plotOwned.length = 0;
  myOwned = new Set();
  myCash = 0;
  myCarried = {};
  myMined = {};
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
  hud = { status: 'connecting', playerCount: 0, name: account.name, plot: -1, toasts: [], cash: 0, carried: {}, mined: {}, capacity: backpackCapacity([]) };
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
      meView.setPickaxe(pickaxeTier(myOwned));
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
    plotChanged: (plot) => {
      plotOwned[plot.index] = new Set(Array.from(plot.owned ?? []));
      plotViews[plot.index]?.setState(plot);
      if (plot.index === myPlot) onOwnedChanged();
    },
    selfPlot: (index) => {
      myPlot = index;
      for (const v of plotViews) v.refresh();
      onOwnedChanged();
      setHud({ plot: index });
    },
    selfStats: (st) => {
      myCash = st.cash;
      myCarried = st.carried;
      myMined = st.mined;
      setHud({ cash: st.cash, carried: st.carried, mined: st.mined });
    },
    rockChanged: (r) => rockField.setRock(r),
    mined: (m) => {
      rockField.hit(m.rock, m.broke);
      if (m.gained > 0) {
        const p = rockField.position(m.rock, _v);
        fx.text(`+${m.gained} ${ORES[m.ore].name}`, hexCss(ORES[m.ore].color), p.x, p.y + 1.4, p.z);
      }
    },
    bought: (m) => {
      const view = plotViews[m.plot];
      view?.stations.onBought(m.id);
      if (m.plot === myPlot) {
        const from = centerOf('cash-counter');
        const to = view?.stations.buttonWorld(m.id, _v);
        if (from && to) flyCoins(from, project(to), 6);
      }
    },
    collected: (m) => {
      const to = centerOf('cash-counter');
      const view = plotViews[myPlot];
      if (to && view) {
        const from = project(view.stations.vaultWorld(_v));
        flyCoins(from, to, m.auto ? 2 : Math.min(10, 3 + Math.floor(Math.log10(m.amount + 1) * 2)));
      }
      toast(`+${formatCash(m.amount)}`);
    },
    notice: (m) => {
      if (m.code === 'mine_weak_pickaxe' && mineTarget >= 0) rockField.rejectHit(mineTarget);
      toast(m.text, m.error);
    },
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

function hexCss(c: number): string {
  return `#${c.toString(16).padStart(6, '0')}`;
}
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
function project(p: THREE.Vector3): { x: number; y: number } {
  _v2.copy(p).project(camera);
  return { x: (_v2.x * 0.5 + 0.5) * window.innerWidth, y: (-_v2.y * 0.5 + 0.5) * window.innerHeight };
}

function onOwnedChanged(): void {
  myOwned = plotOwned[myPlot] ?? new Set();
  meView?.setPickaxe(pickaxeTier(myOwned));
  setHud({ capacity: capacity() });
}

// ---------- Mining: press on a rock (within range) and hold to keep swinging ----------
const pointer = new THREE.Vector2();
const pickRay = new THREE.Raycaster();
let mineHolding = false;
let mineTarget = -1;
let lastSwingAt = 0;
let lastFarToast = 0;
function rockUnderPointer(): number {
  pickRay.setFromCamera(pointer, camera);
  return rockField.pick(pickRay.ray);
}
function setPointer(e: PointerEvent): void {
  const r = canvas.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
}
input.dragFilter = (e) => {
  if (!net || !meView || interactor.current || e.button !== 0) return false;
  setPointer(e);
  return rockUnderPointer() >= 0;
};
canvas.addEventListener('pointerdown', (e) => {
  if (!net || !meView || interactor.current || e.button !== 0) return;
  setPointer(e);
  if (rockUnderPointer() >= 0) mineHolding = true;
});
canvas.addEventListener('pointermove', setPointer);
window.addEventListener('pointerup', () => {
  mineHolding = false;
});
window.addEventListener('blur', () => {
  mineHolding = false;
});

function updateMining(now: number): void {
  if (!mineHolding || !net || !meView) return;
  const under = rockUnderPointer();
  if (under >= 0) mineTarget = under;
  if (mineTarget < 0 || !rockField.isAlive(mineTarget)) return;
  if (now - lastSwingAt < MINE_SWING_MS) return;
  if (rockField.distanceTo(mineTarget, myPos.x, myPos.z) > MINE_RANGE) {
    if (now - lastFarToast > 1500) {
      lastFarToast = now;
      toast('Walk closer to the rock', true);
    }
    return;
  }
  lastSwingAt = now;
  myRot = Math.atan2(rockField.position(mineTarget, _v).x - myPos.x, _v.z - myPos.z);
  meView.swing();
  net.mine(mineTarget);
}

const arrowState: EdgeArrow = { visible: false, x: 0, y: 0, angle: 0 };
function updateArrow(): void {
  const plot = plotViews[myPlot];
  const up = plot && net && meView ? cheapestAffordable(myOwned, myMined, myCash) : null;
  if (!plot || !up) return edgeArrowEl.hide();
  plot.stations.slotWorld(up.slot, 4, _v);
  _v2.copy(_v).project(camera);
  const behind = _v2.z > 1;
  edgeArrow(_v2.x, _v2.y, behind, window.innerWidth, window.innerHeight, 44, arrowState);
  if (!arrowState.visible) return edgeArrowEl.hide();
  edgeArrowEl.show(arrowState.x, arrowState.y, arrowState.angle, up.name);
}
const _push = { x: 0, z: 0 };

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
      pushOutOfCircles(outside.x, outside.z, rockField.circles, ROCK_COLLIDE_RADIUS, _push);
      myPos.x = _push.x;
      myPos.z = _push.z;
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
    updateMining(now);
    meView.setPose(myPos.x, myPos.y, myPos.z, myRot);
    meView.update(dt, moving ? PLAYER_WALK_SPEED : 0, myPos.y > 0.05);
    net.sendMove(now, myPos.x, myPos.y, myPos.z, myRot);
    followCam.update(dt, myPos);
  } else {
    if (showcase) {
      showcase.update(dt, now / 1000, camera);
    } else {
      // Menu backdrop: slow orbit around the island.
      menuYaw += dt * 0.08;
      camera.position.set(Math.sin(menuYaw) * 75, 38, Math.cos(menuYaw) * 75);
      camera.lookAt(0, 4, 0);
    }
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
  rockField.update(dt, camera);
  fx.update(dt);
  for (const v of plotViews) v.update(dt, time, camera);
  interactor.active = !!(net && meView);
  const hovered = interactor.update(net && meView ? myPos : null);
  infoCard.update(hovered, camera);
  updateArrow();

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// Dev-only hook for automated playtests (not in production builds).
if (import.meta.env.DEV) {
  Object.assign(window, {
    __dwarfland: {
      /** Dev-only: lets headless playtests send game messages directly. */
      get net() {
        return net;
      },
      get pos() {
        return { x: myPos.x, y: myPos.y, z: myPos.z };
      },
      get plot() {
        return myPlot;
      },
      get hovered() {
        return interactor.current?.info().title ?? null;
      },
      get cash() {
        return myCash;
      },
      get carried() {
        return { ...myCarried };
      },
      get mined() {
        return { ...myMined };
      },
      get owned() {
        return [...myOwned];
      },
      get rocks() {
        return rockField.circles.map((c, i) => ({ i, alive: c.solid, x: c.x, z: c.z }));
      },
      get chat() {
        return chatLines.map((l) => (l.system ? l.text : `${l.name}: ${l.text}`));
      },
    },
  });
}

// Dev-only art review (?dinos=all): no login or server needed.
let showcase: Showcase | null = null;
if (import.meta.env.DEV && new URLSearchParams(location.search).has('dinos')) {
  showcase = createShowcase(scene, new URLSearchParams(location.search));
  screen = { kind: 'hidden' };
  renderUi();
} else {
  renderUi();
  void resumeSession();
}
requestAnimationFrame(frame);
