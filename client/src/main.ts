import * as THREE from 'three';
import './ui/theme.css';
import { render, h } from 'preact';
import {
  InviteBook,
  LeaderboardGate,
  MINIMAP_KEY,
  TAG_CLICK_RANGE,
  acceptSteps,
  boardKey,
  elsewhereLines,
  inviteAction,
  minimapWanted,
  partyMembers,
  pickTag,
  pixelsPerUnit,
  regionName,
  tagHint as tagHintText,
  type PlayerInfo,
  type TagBox,
} from './logic/social';
import { defaultSocial, type SocialActions, type SocialHud } from './ui/Social';
import type { MinimapFrame } from './ui/Minimap';
import { LEADERBOARD_IDS, LEADERBOARD_PERIODS, LEADERBOARD_INFO, type LeaderboardId, type LeaderboardPeriod, type LeaderboardMessage } from '@qztycoon/shared';
import {
  GRAVITY,
  JUMP_SPEED,
  PLAYER_COLORS,
  PLAYER_WALK_SPEED,
  MINE_RANGE,
  MINE_SWING_MS,
  ORES,
  ERUPTION_WARNING_MS,
  PLOT_COUNT,
  PLOT_SIZE,
  backpackCapacity,
  DINOS,
  DINO_BY_ID,
  DINO_SHOP_POS,
  SQUAD_STYLE_BY_BODY,
  RARITY_INFO,
  plotLayout,
  clampToIsland,
  formatCash,
  piecesNeeded,
  shopDay,
  pickaxeTier,
  collideRegion,
  isMobKind,
  MOBS,
  MOB_SPAWNS,
  PORTALS,
  PORTAL_RANGE,
  REGIONS,
  ISLAND_CENTERS,
  PLOT_SLOTS,
  ISLAND_IDS,
  ISLAND_REGIONS,
  ISLANDS,
  WILD_SPAWNS,
  isRegionId,
  wildDinoDef,
  type IslandId,
  RESPAWN_MS,
  WEAPONS,
  BOMB_COOLDOWN_MS,
  BOMB_RANGE,
  MOUNT_SPEED_MULT,
  hasSaddles,
  ownedWeapons,
  isWeaponId,
  rockLayout,
  canRide,
  type WeaponId,
  VAULT_THEFT_SHARE,
  maxHp as maxHpFor,
  mineLayer,
  strength as strengthFor,
  dinoLevel,
  type RegionId,
  type AccountInfo,
  type ChatMessage,
  type PlotStateShape,
  CRATER_ORIGIN,
  CRATER_RADIUS,
  UPGRADE_BY_ID,
  UPGRADES,
  hasGrandForge,
  speciesOfIsland,
  type EruptionPhase,
} from '@qztycoon/shared';
import { FollowCamera } from './engine/camera';
import { Input } from './engine/input';
import { addLights, followSun } from './engine/lights';
import { createRenderer, handleResize, renderLimits } from './engine/renderer';
import { loadDwarf } from './entities/dwarfModel';
import { MenuScene } from './world/MenuScene';
import { PlayerView } from './entities/PlayerView';
import { AuthApiError, authApi, loadToken, saveToken } from './net/auth';
import { backoffMs } from './net/backoff';
import { NetClient, type CombatState, type MobTrack, type PlayerLook } from './net/NetClient';
import { SnapshotBuffer } from './net/interpolation';
import type { Pose } from './net/interpolation';
import { Chat, type ChatLine } from './ui/Chat';
import { defaultEndgame, type EndgameHud } from './ui/Endgame';
import { Hud, defaultCombat, type CombatHud, type HudState, type PanelId } from './ui/Hud';
import { DinoTag } from './ui/DinoTag';
import { fossilToast, gainBanner } from './logic/dinos';
import { BoneFx } from './world/BoneFx';
import { DinoShop } from './world/DinoShop';
import { tickShiny } from './entities/dino/DinoModel';
import { PlotDinos, type DinoHit } from './world/PlotDinos';
import { hitStyle } from './logic/squadStyle';
import { rankDinos } from './logic/barn';
import { InfoCard } from './ui/InfoCard';
import { audio } from './audio/engine';
import { rumbleLevel, trackFor } from './audio/tracks';
import { tierPitch } from './audio/mix';
import { GameMenu, LoadingCard, type MenuView } from './ui/GameMenu';
import { DEFAULT_SETTINGS, loadSettings, qualityParams, sanitizeSettings, saveSettings, type Settings } from './logic/settings';
import { TUTORIAL_IDS, newSticky, observe, resolveTutorial, tipText, type TutorialState, type TutorialView } from './logic/tutorial';
import { Menu, type MenuScreen } from './ui/Menu';
import { cheapestAffordable, clearArrowOfBars, edgeArrow, pushOutOfCircles, ROCK_COLLIDE_RADIUS, type EdgeArrow, type OreCounts } from './logic/econ';
import { EdgeArrowEl, WarningOverlay, centerOf, confetti, flyCoins } from './ui/fx';
import { Fx } from './world/Fx';
import { Interactor } from './world/Interactor';
import { RockField } from './world/RockField';
import { createIsland } from './world/island';
import { PlotView, plotLod } from './world/PlotView';
import { createShowcase, type Showcase } from './dev/showcase';
import { createStress } from './dev/stress';
import { PerfMeter } from './logic/perf';
import { rumbleScale, shakeImpulse, warningGlow, skyTintLevel, ashLevel, dustInterval, rarityGlow, reviveDelay, revivePlan, damageScale } from './logic/momentFx';
import { MomentFx } from './world/MomentFx';
import { lod, setLodCamera } from './logic/lod';
import { createMine, type Mine } from './world/mine';
import { createOuterIsland, type OuterIsland } from './world/outerIsland';
import { createDock } from './world/docks';
import { WildTags } from './ui/WildTags';
import { arrivalYaw, groupVisibility, nextGoal, placeChip, regionCenter, tamedBanner, transitionFor, travelCards, WILD_HINT, type Transition } from './logic/world';
import { MobField, type WildInfo } from './world/mobs';
import { Squads } from './world/Squads';
import { PortalButtons, createCaveEntrance } from './world/portals';
import { createCrater } from './world/crater';
import { createCrack } from './world/crack';
import { EruptionFx } from './world/eruptionFx';
import {
  EruptionClock,
  badgeColors,
  eruptionBanner,
  eruptionChip,
  incomeBreakdown,
  pushPose,
  reforgeEstimate,
  reforgedOverlay,
  rumbleFor,
  startPush,
  welcomeBackText,
  type Push,
  type PushPose,
} from './logic/endgame';
import { BUTTON_LAYER, HoverButton } from './world/HoverButton';
import { FENCE_HALF } from './world/borders';
import {
  canSwing,
  classifyHit,
  damageText,
  decideAttack,
  isMineRegion,
  lowHpVignette,
  plotAt,
  pushOutOfPlotSquare,
  pvpStatus,
  type HitCandidate,
} from './logic/combat';
import { PALETTE } from './world/palette';
import { WeaponFx } from './world/WeaponFx';
import { defaultWeaponHud } from './ui/WeaponBar';
import {
  bombReticle,
  canThrowBomb,
  clampToRange,
  decideWeaponAttack,
  isWeaponRefusal,
  moveSpeed,
  pickMount,
  RIDE_HINT,
  squadWithoutMount,
  weaponForKey,
} from './logic/weapons';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = createRenderer(canvas);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
handleResize(renderer, camera);
const lights = addLights(scene);
const island = createIsland(scene);
/** One group per place (three island surfaces, three mines); only the local player's region is shown. */
interface Place {
  group: THREE.Group;
  colliders: THREE.Object3D[];
  background: THREE.Color | THREE.Texture | null;
  fog: THREE.Fog | null;
}
const outers: Record<'jungle' | 'swamp', OuterIsland> = { jungle: createOuterIsland('jungle'), swamp: createOuterIsland('swamp') };
const mines: Record<IslandId, Mine> = { volcano: createMine('volcano'), jungle: createMine('jungle'), swamp: createMine('swamp') };
const surfaces: Record<IslandId, Place> = {
  volcano: { group: island.group, colliders: island.colliders, background: scene.background, fog: scene.fog as THREE.Fog | null },
  jungle: { group: outers.jungle.group, colliders: outers.jungle.colliders, background: outers.jungle.background, fog: outers.jungle.fog },
  swamp: { group: outers.swamp.group, colliders: outers.swamp.colliders, background: outers.swamp.background, fog: outers.swamp.fog },
};
for (const id of ['jungle', 'swamp'] as const) {
  scene.add(outers[id].group);
  outers[id].group.visible = false;
}
for (const id of ISLAND_IDS) {
  scene.add(mines[id].group);
  mines[id].group.visible = false;
}
const crater = createCrater();
scene.add(crater.group);
crater.group.visible = false;
const crack = createCrack();
crack.group.position.set(0, 0, 10);
mines.volcano.group.add(crack.group);
scene.add(lights.sun.target);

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
const moments = new MomentFx(fx);
scene.add(moments.group);
const warnOverlay = new WarningOverlay(document.body);
const eruptionFx = new EruptionFx(fx);
scene.add(eruptionFx.group);
const weaponFx = new WeaponFx(fx);
scene.add(weaponFx.group);
const rockField = new RockField(fx);
scene.add(rockField.group);
const edgeArrowEl = new EdgeArrowEl(document.body);
const boneFx = new BoneFx();
scene.add(boneFx.group);
const dinoTag = new DinoTag(cardLayer, new THREE.Vector3());
// Phase 4: the mobs, squad dinos and the volcano's cave entrance (each island's mine is built above).
const mobField = new MobField(fx);
scene.add(mobField.group);
const squads = new Squads();
scene.add(squads.group);
squads.onImpact = (i) => {
  if (i.style === 'heavy') {
    // A ground thump: a small dust ring, and a light nudge of the camera for your own squad (the shake setting silences it).
    moments.ring(i.x, 0.12, i.z, 0xd9c7a3, 2.2, 0.5);
    moments.dust(i.x, 0.2, i.z, true);
    if (i.owner === (net?.sessionId ?? '')) followCam.shake(0.1, 0.22);
  } else if (i.style === 'dive') moments.dust(i.x, 0.2, i.z, false);
};
const cave = createCaveEntrance(PORTALS[0]!);
island.group.add(cave.group);
const fadeEl = document.createElement('div');
fadeEl.style.cssText = 'position:fixed;inset:0;z-index:30;background:#000;opacity:0;pointer-events:none;overflow:hidden;';
const boatEl = document.createElement('div');
boatEl.textContent = '⛵';
boatEl.style.cssText = 'position:absolute;left:0;top:52%;font-size:72px;line-height:1;display:none;filter:drop-shadow(0 6px 0 rgba(0,0,0,0.35));';
const waveEl = document.createElement('div');
waveEl.style.cssText = 'position:absolute;left:0;right:0;top:calc(52% + 58px);height:14px;display:none;background:repeating-linear-gradient(90deg,#2f9fd0 0 26px,#5ec8ee 26px 52px);border-radius:7px;opacity:0.9;';
fadeEl.append(waveEl, boatEl);
document.body.appendChild(fadeEl);
// Wild-dino name tags live in their own layer under the HUD (#hud is a stacking context of its own), so they never draw over its columns, minimap or panels.
const wildLayer = document.createElement('div');
wildLayer.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;';
document.body.insertBefore(wildLayer, document.getElementById('hud'));
const wildTags = new WildTags(wildLayer, new THREE.Vector3());
const _wild: WildInfo[] = [];

// ---------- Phase 7: settings, sound, loading, tutorial ----------
// The sound board (?preview=music) works on the live site too; its code is lazy-loaded so it adds nothing to the first load.
const musicPreview = new URLSearchParams(location.search).get('preview') === 'music';
let SoundBoardView: typeof import('./ui/SoundBoard').SoundBoard | null = null;
if (musicPreview) void import('./ui/SoundBoard').then((m) => { SoundBoardView = m.SoundBoard; renderUi(); });
let settings: Settings = loadSettings();
let gameMenu: MenuView | null = null;
const fpsEl = document.createElement('div');
fpsEl.style.cssText = 'position:fixed;right:8px;bottom:6px;z-index:6;pointer-events:none;font:800 12px system-ui,sans-serif;color:#fff;background:#000a;border-radius:8px;padding:2px 8px;display:none;font-variant-numeric:tabular-nums;';
document.body.appendChild(fpsEl);
let shadowRange = 54;
if (import.meta.env.DEV && new URLSearchParams(location.search).get('lod') === 'off') lod.enabled = false;
/** Push the saved settings into the engine, renderer and effects. Called at start and on every change. */
function applySettings(): void {
  audio.setVolumes({ master: settings.master, music: settings.music, sfx: settings.sfx, muted: settings.muted });
  input.sensitivity = settings.camSens;
  const q = qualityParams(settings.quality);
  renderLimits.pixelRatioCap = q.pixelRatioCap;
  window.dispatchEvent(new Event('dwarfland:relayout'));
  const sun = lights.sun;
  sun.castShadow = q.shadows !== 'off';
  if (sun.shadow.mapSize.x !== q.shadowMapSize) {
    sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
  lod.density = q.density;
  fx.density = q.density;
  eruptionFx.density = q.density;
  moments.density = q.density;
  PlotDinos.glowOn = q.density >= 0.5 && !(import.meta.env.DEV && location.search.includes('noglow'));
  shadowRange = q.shadowRange;
  lod.dinoDist = q.dinoDetailDist;
  lod.dwarfDist = q.dwarfDetailDist;
  lod.plotDist = q.plotLiveDist;
  plotLod.liveDist = q.plotLiveDist;
  followCam.shakeEnabled = !settings.reduceShake;
  fpsEl.style.display = settings.showFps ? 'block' : 'none';
}
function changeSettings(patch: Partial<Settings>): void {
  settings = sanitizeSettings({ ...settings, ...patch });
  saveSettings(settings);
  applySettings();
  worldHudKey = '';
  worldHudAt = 0;
  renderUi();
}
function toggleMute(): void {
  changeSettings({ muted: !settings.muted });
  toast(settings.muted ? 'Sound off (N to turn it on)' : 'Sound on');
}
function openGameMenu(view: MenuView = 'menu'): void {
  if (gameMenu === null) {
    audio.play('ui_open');
    input.clear();
    mineHolding = attackHolding = false;
  }
  gameMenu = view;
  renderUi();
}
function closeGameMenu(): void {
  if (gameMenu === null) return;
  gameMenu = null;
  audio.play('ui_close');
  renderUi();
}
/** Esc: from Settings or Controls go back to the menu; from the menu close it. */
function gameMenuBack(): void {
  if (gameMenu === 'settings' || gameMenu === 'controls') {
    gameMenu = 'menu';
    renderUi();
  } else closeGameMenu();
}
// Audio can only start from a user gesture (the browser blocks it before that).
for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, () => audio.start(), { capture: true });
// A soft click on every HUD button, and let go of focus so Space keeps jumping.
window.addEventListener(
  'click',
  (e) => {
    const b = (e.target as HTMLElement | null)?.closest?.('button');
    if (!b || !(b.getRootNode() instanceof Document)) return;
    audio.play('ui_click');
    if (!(b instanceof HTMLInputElement)) setTimeout(() => b.blur(), 0);
  },
  true,
);
HoverButton.onDenied = () => audio.play('no_money');

/** Loading card after Play: real progress (model, connection, spawn, first state) until the first frame is ready. */
interface Loading {
  model: boolean;
  connected: boolean;
  spawned: boolean;
  state: boolean;
  since: number;
}
let loading: Loading | null = null;
let loadingPreview: { frac: number; text: string; waking: boolean } | null = null;
function loadFrac(l: Loading): number {
  return 0.1 + ((l.model ? 1 : 0) + (l.connected ? 1 : 0) + (l.spawned ? 1 : 0) + (l.state ? 1 : 0)) * 0.225;
}
function loadText(l: Loading): string {
  if (!l.model) return 'Sharpening pickaxes…';
  if (!l.connected) return 'Finding the island…';
  if (!l.spawned) return 'Lighting the lava…';
  if (!l.state) return 'Counting your gold…';
  return 'Almost there…';
}
function loadingProps(): { frac: number; text: string; waking: boolean } | null {
  if (loadingPreview) return loadingPreview;
  if (!loading) return null;
  return { frac: loadFrac(loading), text: loadText(loading), waking: hud?.status === 'waking' && !loading.connected };
}
/** Called once per frame after rendering: hides the card when everything has arrived and a frame was drawn. */
function checkLoaded(now: number): void {
  if (!loading) return;
  if (!(loading.model && loading.connected && loading.spawned && loading.state)) return;
  if (now - loading.since < 700) return;
  loading = null;
  renderUi();
}

// Tutorial: the current tip is derived from game state every few hundred ms (never a timer).
const tutorialSticky = newSticky();
let tutorialReady = { stats: false, inventory: false };
let tutorialView: TutorialView = { step: -1, id: null, text: '', done: false, total: 12, frac: null };
let tutorialPrevCarried = 0;
let tutorialPreviewStep = -1;
function tutorialState(): TutorialState {
  const sum = (o: Record<string, number | undefined>) => Object.values(o).reduce<number>((a, b) => a + (b ?? 0), 0);
  return {
    ready: tutorialReady.stats && tutorialReady.inventory,
    plot: myPlot,
    region: myRegion,
    minedTotal: sum(myMined),
    minedStone: myMined.stone ?? 0,
    carried: sum(myCarried),
    vault: plotVault[myPlot] ?? 0,
    cash: myCash,
    owned: myOwned,
    fossilPieces: sum(myFossils),
    dinoCount: Object.keys(myDinos).length,
    found: eg.found.length,
    squadSize: mySquad.length,
    power: myPower,
    islands: myIslands,
  };
}
function refreshTutorial(): void {
  const st = tutorialState();
  observe(tutorialSticky, st, tutorialPrevCarried);
  tutorialPrevCarried = st.carried;
  tutorialView = resolveTutorial(st, tutorialSticky, settings.hideTips);
}
function resetTutorial(): void {
  Object.assign(tutorialSticky, newSticky());
  tutorialReady = { stats: false, inventory: false };
  tutorialPrevCarried = 0;
  tutorialView = { step: -1, id: null, text: '', done: false, total: 12, frac: null };
}

// The local player's economy (server-authoritative; we only display it).
let myCash = 0;
let myCarried: OreCounts = {};
let myMined: OreCounts = {};
const plotOwned: ReadonlySet<string>[] = [];
let myOwned: ReadonlySet<string> = new Set();
const capacity = () => backpackCapacity(myOwned);
// Dinos (server-authoritative).
let myDinos: Record<string, number> = {};
let myFossils: Record<string, number> = {};
let myDust = 0;
let myPower = 0;
let myIslands: string[] = [];
let myWeapon = 'pickaxe';
let myBombs = 0;
let myMount = '';
/** The dino you rode last (R picks it again). */
let lastMount = '';
let bombAiming = false;
let lastBombAt = 0;
let shiftDown = false;
let prevIslands: string[] | null = null;
let shopBought: string[] = [];
const dinosByPlayer = new Map<string, [string, number][]>();
const dinoSeenAt = new Map<string, number>();
const plotOwner: string[] = [];
const plotReserved: boolean[] = [];
type Panel = PanelId;
let panel: Panel = 'none';
function labSummary(): { pieces: number; sets: number; dust: number } {
  let pieces = 0;
  let sets = 0;
  for (const [id, n] of Object.entries(myFossils)) {
    pieces += n;
    if (n >= piecesNeeded(id) && (myDinos[id] ?? 0) < 10) sets++;
  }
  return { pieces, sets, dust: myDust };
}

// Plots: ownership comes from the server; the claim button asks the server.
let myPlot = -1;
let myColor: number = PLAYER_COLORS[0];
const plotViews: PlotView[] = [];
for (let i = 0; i < PLOT_COUNT; i++) {
  const view = new PlotView(i, {
    myPlot: () => myPlot,
    myColor: () => myColor,
    claim: (index) => net?.claimPlot(index),
    openSquad: () => openPanel('squad'),
    stats: () => ({ cash: myCash, carried: myCarried, mined: myMined, capacity: capacity(), lab: labSummary() }),
    openLab: () => openPanel('lab'),
    askReforge: () => setHud({ eg: setEg({ confirm: reforgeEstimate(myCash, plotVault[myPlot] ?? 0, myOwned) }) }),
    steal: (plot) => {
      noteEngaged(net?.sessionId ?? '');
      net?.stealVault(plot);
    },
    canSteal: () => !myKo && !isMineRegion(myRegion),
    bombs: () => myBombs,
    buyBombs: (count) => net?.buyBombs(count),
    shiftHeld: () => shiftDown,
    fx,
    deposit: () => net?.deposit(),
    collect: () => net?.collect(),
    buy: (id) => net?.buy(id),
    addButton: (b) => interactor.add(b),
    removeButton: (b) => interactor.remove(b),
  });
  plotViews.push(view);
  view.dinos.onLevelUp = (x, y, z, color) => moments.levelUp(x, y, z, color);
  view.stations.onFirstDrop = (x, y, z, ore) => {
    const o = ORES[ore];
    moments.firstOre(x, y, z, o.color, `+1 ${o.name}!`);
    audio.play('ore_pickup');
  };
  scene.add(view.group);
  interactor.add(view.button);
}
const dinoShop = new DinoShop({
  cash: () => myCash,
  boughtToday: () => shopBought,
  copies: (id) => myDinos[id] ?? 0,
  buy: (id) => net?.buyDino(id),
  addButton: (b) => interactor.add(b),
  removeButton: (b) => interactor.remove(b),
});
scene.add(dinoShop.group);
dinoShop.setDay(shopDay(Date.now()));
function resetPlots(): void {
  myPlot = -1;
  for (const v of plotViews) {
    v.setState({ index: v.index, ownerId: '', ownerName: '', ownerColor: 0, reserved: false, owned: [], vault: 0, furnace: new Map() });
    v.dinos.clear();
  }
  plotOwner.length = 0;
  plotReserved.length = 0;
  dinosByPlayer.clear();
  dinoSeenAt.clear();
  myDinos = {};
  myFossils = {};
  myDust = 0;
  myPower = 0;
  myIslands = [];
  myWeapon = 'pickaxe';
  myBombs = 0;
  myMount = '';
  prevIslands = null;
  for (const v of plotViews) v.stations.setIslands([]);
  shopBought = [];
  plotOwned.length = 0;
  myOwned = new Set();
  myCash = 0;
  myCarried = {};
  myMined = {};
}
const portalButtons = new PortalButtons({
  region: () => myRegion,
  pos: () => myPos,
  alive: () => !myKo,
  craterOpen: () => eruptionClock.phase === 'open',
  enter: (id) => net?.enterPortal(id),
  addButton: (b: HoverButton) => interactor.add(b),
});
scene.add(portalButtons.group);
// A pier with a moored boat and a hovering "Sail" button on every island.
const docks = ISLAND_IDS.map((id) => {
  const dock = createDock(id, {
    region: () => myRegion,
    pos: () => (devPreview ? previewPos : myPos),
    alive: () => !myKo,
    open: () => openPanel('travel'),
    addButton: (b: HoverButton) => interactor.add(b),
  });
  surfaces[id].group.add(dock.group);
  return dock;
});

// ---------- Phase 6: eruptions, Embers, hats (server-authoritative; we display it) ----------
const eruptionClock = new EruptionClock();
let prevPhase: EruptionPhase = 'calm';
let eg: EndgameHud = defaultEndgame();
/** Everyone's hat, species ever owned and Ember items, by session id. */
const looks = new Map<string, PlayerLook>();
const plotVault: number[] = [];
let egAt = 0;
let egKey = '';
let bigId = 0;
let lavaPush: Push | null = null;
const _pp: PushPose = { x: 0, z: 0, hop: 0, done: false };
/** Dev previews: a button whose info card is shown without a hover. */
let previewHover: HoverButton | null = null;
/** Merge into the endgame HUD state and return it (callers pass it to setHud). */
function setEg(patch: Partial<EndgameHud>): EndgameHud {
  eg = { ...eg, ...patch };
  return eg;
}
function showBig(text: string, ms = 4500): void {
  const id = ++bigId;
  setHud({ eg: setEg({ big: { id, text } }) });
  setTimeout(() => eg.big?.id === id && setHud({ eg: setEg({ big: null }) }), ms);
}
/** Put a player's hat, name-tag badges and plot Ember machines on their views. */
function applyLook(id: string): void {
  const look = looks.get(id);
  if (!look) return;
  const view = id === net?.sessionId ? meView : remoteViews.get(id)?.view;
  view?.setHat(look.hat);
  view?.setBadges(badgeColors(look.found));
  const idx = plotOwner.findIndex((o) => o === id);
  if (idx >= 0) plotViews[idx]!.stations.setEmberItems(look.emberItems);
}
function emberBurst(view: PlotView): void {
  const c = view.stations.forgeWorld(new THREE.Vector3());
  fx.burst(c.x, c.y, c.z, 0xff7a1a, 40, 7, 0.3, 1.2);
  fx.burst(c.x, c.y, c.z, 0xffd27a, 24, 5, 0.2, 1.0);
  fx.burst(c.x, c.y + 1, c.z, 0xffffff, 10, 3, 0.4, 1.0, 1.6);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const p = view.group.localToWorld(new THREE.Vector3(Math.cos(a) * 6, 0.6, Math.sin(a) * 6));
    fx.burst(p.x, p.y, p.z, k % 2 ? 0xff5a14 : 0xffb347, 6, 4, 0.22, 1.0);
  }
}
/** The eruption part of the HUD: banner, chip, income line (a few times a second, only when something changed). */
function syncEndgameHud(now: number): void {
  if (!hud || now - egAt < 250) return;
  egAt = now;
  const snap = eruptionClock.snapshot(now);
  const banner = eruptionClock.known ? eruptionBanner(snap.phase, snap.endsInMs, myRegion === 'crater') : null;
  const chip = eruptionChip(snap.phase, snap.endsInMs, eruptionClock.known);
  const income = incomeBreakdown(myPower, eg.found, eg.embersEarned, eg.emberItems);
  const hasForge = hasGrandForge(myOwned);
  const key = JSON.stringify([banner, chip, income.text, hasForge]);
  if (key === egKey) return;
  egKey = key;
  setHud({ eg: setEg({ banner, chip, income, hasForge }) });
}
/** Buying: a ring and a dust puff where the new machine lands (the machine itself scales in with an overshoot). */
function buyFx(view: PlotView, id: string): void {
  const def = UPGRADE_BY_ID.get(id);
  if (!def || myRegion !== 'volcano') return;
  // Remote purchases have no local button. The slot survives the patch that removes it.
  const bp = view.stations.slotWorld(def.slot, 0, _v);
  const color = def.dropperOre ? ORES[def.dropperOre].color : 0xffd23f;
  moments.ring(bp.x, 0.15, bp.z, color, 2.2, 0.5);
  moments.flash(bp.x, 1.3, bp.z, 0xffc05c, 3.6, 0.42);
  fx.burst(bp.x, 0.65, bp.z, 0xffec99, 11, 2.6, 0.13, 0.82);
  moments.dust(bp.x, 0.4, bp.z, true);
}
/** The finish of a revive (or a gift): flash, shock rings, confetti in the rarity colour, the dino hops. */
function reviveBurstAt(view: PlotView, id: string): void {
  const def = DINO_BY_ID.get(id);
  if (!def) return;
  const lab = view.stations.labWorld(_lab);
  const plan = revivePlan(def.rarity);
  moments.reviveBurst(lab.x, lab.y, lab.z, RARITY_INFO[def.rarity].color, def.rarity);
  if (plan.screenConfetti > 0 && !devPreview) confetti(plan.screenConfetti);
  followCam.shake(0.05 + plan.rings * 0.03, 0.3);
  view.dinos.celebrate(id);
}
const _lab = new THREE.Vector3();
/** Revive at the Fossil Lab: the bones fly together, snap with a flash and a ring, hold a beat, then the dino pops out. */
function reviveFx(view: PlotView, id: string): void {
  const def = DINO_BY_ID.get(id);
  if (!def) return;
  const lab = view.stations.labWorld(new THREE.Vector3());
  const plan = revivePlan(def.rarity);
  view.dinos.expectPop(id, reviveDelay(def.rarity));
  boneFx.gather(lab, lab, 9, 0.9, () => {
    moments.flash(lab.x, lab.y + 0.3, lab.z, 0xfff1a8, 2.6, 0.3);
    moments.ring(lab.x, lab.y - 0.3, lab.z, 0xfff1a8, 1.6, 0.4);
    setTimeout(() => reviveBurstAt(view, id), plan.hold * 1000);
  });
}
/** A stolen dino: a purple-black puff where it stood, then a streak flies to the thief and puffs in on arrival. */
function stolenFx(from: { x: number; y: number; z: number }, thief: { x: number; y: number; z: number } | null): void {
  const puff = (x: number, y: number, z: number) => {
    fx.burst(x, y, z, 0x3a1f55, 14, 2.6, 0.5, 1.0, 1.8);
    fx.burst(x, y, z, 0xb072ff, 10, 3.2, 0.2, 0.8);
    moments.ring(x, 0.2, z, 0xb072ff, 1.8, 0.5);
  };
  puff(from.x, from.y + 0.8, from.z);
  const to = thief ? { x: thief.x, y: thief.y + 1.4, z: thief.z } : { x: from.x + 10, y: from.y + 4, z: from.z };
  moments.streak({ x: from.x, y: from.y + 1, z: from.z }, to, 0xb072ff, 0.8, puff);
}
/** Phase changes: a bump when the crater opens, a short rumble when it starts to warn. */
function onPhaseChange(from: EruptionPhase, to: EruptionPhase): void {
  if (to === 'warning') {
    audio.play('horn');
    audio.duck(3400, 0.3);
  }
  if (to === 'open') {
    const k = shakeImpulse('open', settings.reduceShake);
    followCam.shake(k.amp * (rumbleFor('open', myRegion) > 0.015 ? 1 : 0.4), k.seconds);
    if (myRegion === 'volcano') fx.burst(0, 17, 0, 0xff7a1a, 30, 9, 0.35, 1.4);
  } else if (to === 'warning') {
    const k = shakeImpulse('warning', settings.reduceShake);
    followCam.shake(k.amp, k.seconds);
  }
  void from;
}
eruptionFx.onLand = (d) => {
  if (myRegion === 'volcano') audio.play('lava_drop', { x: d.x, z: d.z });
  if (!net || !meView || myRegion !== 'volcano' || myKo || lavaPush) return;
  const push = startPush(myPos.x, myPos.z, d.x, d.z, performance.now());
  if (push) {
    lavaPush = push;
    meView.setPose(myPos.x, myPos.y, myPos.z, myRot);
    followCam.shake(0.18, 0.2);
  }
};

// ---------- Combat state (server-authoritative; we display it) ----------
let myRegion: RegionId = 'volcano';
let myKo = false;
let mySquad: string[] = [];
const combatHud: CombatHud = defaultCombat();
let combatKey = '';
const combatOf = new Map<string, CombatState>();
/** Players recently in a fight on the surface: their squads show until this time (ms). */
const engagedUntil = new Map<string, number>();
const ENGAGE_MS = 8000;
let hitPulse = 0;
function noteEngaged(id: string): void {
  if (id) engagedUntil.set(id, performance.now() + ENGAGE_MS);
}
function regionOfPlayer(id: string): string {
  return combatOf.get(id)?.region ?? 'volcano';
}
/** Switch what is drawn: exactly one island surface or one mine (plots and shop only on Volcano Island). */
function applyRegion(r: RegionId): void {
  myRegion = r;
  const vis = groupVisibility(r);
  const inMine = vis.mine !== null || vis.crater;
  crater.group.visible = vis.crater;
  for (const id of ISLAND_IDS) {
    surfaces[id].group.visible = vis.surface === id;
    mines[id].group.visible = vis.mine === id;
  }
  for (const v of plotViews) v.group.visible = vis.plots;
  dinoShop.group.visible = vis.shop;
  lights.sun.visible = lights.hemi.visible = !inMine;
  const place: Place = vis.crater ? crater : inMine ? mines[vis.mine!] : surfaces[vis.surface!];
  scene.background = place.background;
  scene.fog = place.fog;
  followCam.colliders = place.colliders;
  setCraterCamera(vis.crater);
  if (!inMine) {
    const c = regionCenter(r);
    lights.sun.target.position.set(c.x, 0, c.z);
    lights.sun.position.set(c.x + 50, 80, c.z + 30);
  }
  mobField.setRegion(r);
  rockField.setRegion(r);
  audio.setTrack(trackFor(r, eruptionClock.known ? eruptionClock.phase : 'calm'));
  weaponFx.clear();
  weaponHudKey = '';
  combatHud.inMine = inMine;
  worldHudKey = '';
  pushCombat(true);
}
/** Inside the crater the camera stays in the bowl, looks down more steeply and sits closer. */
function setCraterCamera(on: boolean): void {
  followCam.bounds = on ? { x: CRATER_ORIGIN.x, z: CRATER_ORIGIN.z, r: CRATER_RADIUS - 1 } : null;
  followCam.minPitch = on ? 0.8 : 0.12;
  followCam.maxDist = on ? 14 : 26;
  if (on) {
    followCam.distance = Math.min(followCam.distance, 11);
    followCam.pitch = Math.max(followCam.pitch, 0.9);
  }
}
function pushCombat(force = false): void {
  const key = `${combatHud.hp}|${combatHud.maxHp}|${combatHud.squadPower}|${combatHud.squad.join(',')}|${combatHud.inMine}|${combatHud.pvp}|${Math.round(combatHud.vignette * 20)}|${combatHud.boss ? `${combatHud.boss.hp}/${combatHud.boss.maxHp}` : ''}|${combatHud.ko ? combatHud.ko.until : ''}`;
  if (!force && key === combatKey) return;
  combatKey = key;
  if (hud) {
    hud.combat = { ...combatHud };
    renderUi();
  }
}
function nameOf(id: string): string {
  if (id === net?.sessionId) return session?.account.name ?? 'You';
  const rp = net?.remotes.get(id);
  if (rp) return rp.name;
  const mob = net?.mobs.get(id);
  if (mob && isMobKind(mob.kind)) return MOBS[mob.kind].name;
  return 'someone';
}
function copiesOf(owner: string): (id: string) => number {
  if (owner === net?.sessionId || (!net && owner === 'dev')) return (id) => myDinos[id] ?? 0;
  const list = dinosByPlayer.get(owner);
  return (id) => list?.find(([d]) => d === id)?.[1] ?? 1;
}
function refreshSquad(owner: string): void {
  const st = combatOf.get(owner);
  if (st) squads.setSquad(owner, squadWithoutMount(st.squad, st.mount), copiesOf(owner));
}
/** World position of a mob or player (for effects), at about chest height. */
function entityPos(id: string, out: THREE.Vector3): THREE.Vector3 | null {
  if (id === net?.sessionId) return out.set(myPos.x, myPos.y + 1, myPos.z);
  const rv = remoteViews.get(id);
  if (rv) return rv.view.root.getWorldPosition(out).add(_up1);
  return mobField.position(id, out);
}
const _up1 = new THREE.Vector3(0, 1, 0);
/**
 * Black cover that hides a snap between places: a quick blink for caves, a short fade for respawns,
 * and for a boat trip a little boat bobbing across waves. The move itself has already happened.
 */
let transitionTimer = 0;
function runTransition(t: Transition): void {
  clearTimeout(transitionTimer);
  fadeEl.style.transition = 'none';
  fadeEl.style.opacity = '1';
  const boat = t.kind === 'boat';
  boatEl.style.display = waveEl.style.display = boat ? 'block' : 'none';
  if (boat) {
    const total = t.holdMs + t.outMs;
    boatEl.animate(
      [
        { transform: 'translate(-12vw, 4px) rotate(-8deg)', offset: 0 },
        { transform: 'translate(25vw, -14px) rotate(7deg)', offset: 0.35 },
        { transform: 'translate(58vw, 6px) rotate(-7deg)', offset: 0.7 },
        { transform: 'translate(108vw, -10px) rotate(6deg)', offset: 1 },
      ],
      { duration: total, easing: 'ease-in-out', fill: 'both' },
    );
  }
  transitionTimer = window.setTimeout(() => {
    fadeEl.style.transition = `opacity ${t.outMs}ms ease-out`;
    fadeEl.style.opacity = '0';
    transitionTimer = window.setTimeout(() => (boatEl.style.display = waveEl.style.display = 'none'), t.outMs);
  }, t.holdMs);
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
      hud ? h(Hud, { ...hud, muted: settings.muted, onMenu: () => (gameMenu ? closeGameMenu() : openGameMenu()), onMute: toggleMute, onHideTips: () => changeSettings({ hideTips: true }), socialActions, onLogout: logout, onPanel: openPanel, onSaveSquad: (ids) => net?.setSquad(ids), onRevive: (id) => net?.revive(id), onCraft: (id) => net?.craftPiece(id), onSail, onEquip: equipWeapon, onBomb: toggleBombAim, onRide: rideDino, onBuyEmber: (id) => net?.buyEmber(id), onSetHat: (id) => net?.setHat(id), onReforgeConfirm: () => { net?.reforge(); setHud({ eg: setEg({ confirm: null }) }); }, onReforgeCancel: () => setHud({ eg: setEg({ confirm: null }) }), onWelcomeClose: () => setHud({ eg: setEg({ welcome: null }) }) }) : null,
      hud ? h(Chat, { lines: chatLines, open: chatOpen, initial: chatInitial, onSend: sendChat, onClose: closeChat }) : null,
      h(Menu, { screen, onSignedIn, onPlay: () => session && startGame(), onLogout: logout }),
      hud && gameMenu ? h(GameMenu, { view: gameMenu, settings, onChange: changeSettings, onView: (v: MenuView) => { gameMenu = v; renderUi(); }, onClose: closeGameMenu, onLogout: () => { gameMenu = null; logout(); } }) : null,
      loadingProps() ? h(LoadingCard, loadingProps()!) : null,
      SoundBoardView ? h(SoundBoardView, { initialTrack: new URLSearchParams(location.search).get('track') ?? '' }) : null,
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

let bannerId = 0;
function showBanner(text: string, color: number): void {
  if (!hud) return;
  const id = ++bannerId;
  setHud({ banner: { id, text, color } });
  setTimeout(() => hud && hud.banner?.id === id && setHud({ banner: null }), 4200);
}
const REFUSAL_NOTICES = new Set<string>(['buy_island_locked', 'travel_not_at_dock', 'travel_same_island', 'travel_need_power', 'travel_too_poor']);
const isRefusal = (code: string) => REFUSAL_NOTICES.has(code) || isWeaponRefusal(code);
function onSail(id: string): void {
  net?.travel(id);
  openPanel('none');
}
// Place chip, next-island goal line and the Travel panel's cards (cards only while the panel is open).
let worldHudAt = 0;
let worldHudKey = '';
function syncWorldHud(now: number): void {
  if (net) syncWeaponHud();
  if (!hud || now - worldHudAt < 250) return;
  worldHudAt = now;
  const place = placeChip(myRegion);
  const goal = nextGoal(myIslands, myPower);
  const p = devPreview ? previewPos : myPos;
  const travel = panel === 'travel' ? travelCards(myRegion, p.x, p.z, myIslands, myPower, myCash) : hud.travel.length ? [] : hud.travel;
  if (tutorialPreviewStep < 0) refreshTutorial();
  const tip = tutorialView.step >= 0 ? { text: tutorialView.text, step: tutorialView.step, total: tutorialView.total, frac: tutorialView.frac } : null;
  const key = JSON.stringify([place, goal, travel, tip]);
  if (key === worldHudKey) return;
  worldHudKey = key;
  setHud({ place, goal, travel, tip });
}
function openPanel(p: Panel): void {
  if (p !== panel) audio.play(p === 'none' ? 'ui_close' : 'ui_open');
  panel = p;
  worldHudKey = '';
  worldHudAt = 0;
  closeCard();
  setHud({ panel: p });
  syncWorldHud(performance.now());
  syncSocial(true);
}
window.addEventListener('keydown', (e) => {
  if (!net || !meView || chatOpen) return;
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
    toggleMute();
    return;
  }
  if (gameMenu) {
    if (e.key === 'Escape') gameMenuBack();
    return;
  }
  if (e.key === 'b' || e.key === 'B') {
    e.preventDefault();
    openPanel(panel === 'dex' ? 'none' : 'dex');
  } else if ((e.key === 'h' || e.key === 'H') && !e.ctrlKey && !e.metaKey && !e.altKey && (eg.embersEarned > 0 || eg.hasForge)) {
    e.preventDefault();
    openPanel(panel === 'embers' ? 'none' : 'embers');
  } else if (e.key === 'Escape' && eg.confirm !== null) {
    setHud({ eg: setEg({ confirm: null }) });
  } else if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    openPanel(panel === 'party' ? 'none' : 'party');
  } else if ((e.key === 'l' || e.key === 'L') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    openPanel(panel === 'leaderboard' ? 'none' : 'leaderboard');
  } else if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    socialActions.onToggleMap();
  } else if (e.key === 'Escape' && socialCard) {
    closeCard();
  } else if (e.key === 'k' || e.key === 'K') {
    e.preventDefault();
    openPanel(panel === 'squad' ? 'none' : 'squad');
  } else if (e.key === 'Escape' && bombAiming) {
    setBombAim(false);
  } else if (e.key === 'Escape' && panel !== 'none') {
    openPanel('none');
  } else if (e.key === 'Escape') {
    openGameMenu();
  } else if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) {
    return;
  } else if (e.key === '1' || e.key === '2' || e.key === '3') {
    const w = weaponForKey(e.key);
    if (w) equipWeapon(w);
  } else if (e.key === 'g' || e.key === 'G') {
    toggleBombAim();
  } else if (e.key === 'r' || e.key === 'R') {
    toggleRide();
  }
});
window.addEventListener('keydown', (e) => (shiftDown = e.shiftKey), true);
window.addEventListener('keyup', (e) => (shiftDown = e.shiftKey), true);
window.addEventListener('pointerdown', (e) => (shiftDown = e.shiftKey), true);

// ---------- Weapons, bombs and riding (Phase 5, second half) ----------
function ownedWeaponList(): string[] {
  return ownedWeapons(myOwned);
}
let weaponHudKey = '';
/** Push the weapon bar and ride state into the HUD (only when something changed). */
function syncWeaponHud(): void {
  if (!hud) return;
  const owned = ownedWeaponList();
  const surface = !isMineRegion(myRegion);
  const saddles = hasSaddles(myOwned);
  const key = `${owned.join(',')}|${myWeapon}|${myBombs}|${bombAiming}|${saddles}|${surface}|${myMount}`;
  if (key === weaponHudKey) return;
  weaponHudKey = key;
  setHud({ weapons: { owned, equipped: myWeapon, bombs: myBombs, aiming: bombAiming }, ride: { saddles, onSurface: surface, mount: myMount } });
}
function equipWeapon(id: string): void {
  if (!net || !meView || myKo || !isWeaponId(id)) return;
  if (!ownedWeaponList().includes(id)) {
    toast(id === 'hammer' || id === 'crossbow' ? `${WEAPONS[id].name}: buy it at your weapon rack` : 'You do not have that weapon', true);
    return;
  }
  if (id === myWeapon) return;
  setBombAim(false);
  myWeapon = id; // instant feedback; the server's state confirms it
  meView.setWeapon(id);
  net.equip(id);
  syncWeaponHud();
}
function setBombAim(on: boolean): void {
  if (on === bombAiming) return;
  bombAiming = on;
  if (!on) weaponFx.hideReticle();
  mineHolding = attackHolding = false;
  syncWeaponHud();
}
function toggleBombAim(): void {
  if (!net || !meView || myKo) return;
  if (bombAiming) return setBombAim(false);
  if (myBombs <= 0) {
    toast(ownedWeaponList().includes('hammer') ? 'No lava bombs: forge them at your weapon rack' : 'Buy the War Hammer to forge lava bombs', true);
    return;
  }
  setBombAim(true);
}
function rideDino(id: string): void {
  if (!net || !meView || myKo) return;
  if (id) lastMount = id;
  net.mount(id);
}
function toggleRide(): void {
  if (!net || !meView || myKo) return;
  if (myMount) return rideDino('');
  if (!hasSaddles(myOwned)) return toast(RIDE_HINT, true);
  const id = pickMount(myDinos, lastMount);
  if (!id) return toast('You have no dino big enough to ride (Rare or better, a big body)', true);
  rideDino(id);
}
/** Show `id`'s weapon and saddle on its player view (everyone's, from the synced state). */
function applyLoadout(id: string): void {
  const self = id === net?.sessionId;
  const view = self ? meView : remoteViews.get(id)?.view;
  const st = combatOf.get(id);
  if (!view || !st) return;
  view.setWeapon(st.weapon);
  const def = st.mount ? DINO_BY_ID.get(st.mount) : undefined;
  const copies = self ? (myDinos[st.mount] ?? 1) : (dinosByPlayer.get(id)?.find(([d]) => d === st.mount)?.[1] ?? 1);
  view.setMount(def ?? null, dinoLevel(Math.max(1, copies)));
}
const _vsp = new THREE.Vector3();
function bindView(view: PlayerView, isSelf: () => boolean): void {
  view.onImpact = (kind) => {
    if (kind === 'pickaxe') {
      // Pickaxe tink: your own pitch follows the rock's ore tier, other players' are quieter and panned.
      const p = view.root.position;
      if (isSelf()) audio.play('pick_hit', { pitch: mineTarget >= 0 ? tierPitch(ORES[rockLayout(mineTarget).ore].pickaxeTier) : 1 });
      else audio.play('pick_hit', { x: p.x, z: p.z });
      return;
    }
    if (kind !== 'hammer') return;
    const r = view.root.rotation.y;
    const p = view.root.position;
    weaponFx.smash(p.x + Math.sin(r) * 1.9, p.z + Math.cos(r) * 1.9);
    if (isSelf()) followCam.shake(0.08, 0.2);
  };
}
weaponFx.onShake = (x, z, mag, seconds) => {
  const p = devPreview ? previewPos : myPos;
  const d = Math.hypot(x - p.x, z - p.z);
  if (d < 26) followCam.shake(mag * (1 - d / 26), seconds);
};
void _vsp;
/** The ground point under the mouse (flat ground at y = 0), or null when looking at the sky. */
const _groundPt = new THREE.Vector3();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function groundUnderPointer(): THREE.Vector3 | null {
  pickRay.setFromCamera(pointer, camera);
  return pickRay.ray.intersectPlane(_groundPlane, _groundPt);
}
/** Per frame while aiming a bomb: ring under the mouse, red past BOMB_RANGE. */
function updateBombAim(time: number): void {
  if (!bombAiming || !net || !meView || myKo) {
    if (bombAiming) setBombAim(false);
    return;
  }
  const g = groundUnderPointer();
  if (!g) return weaponFx.hideReticle();
  const r = bombReticle(myPos.x, myPos.z, g.x, g.z);
  if (!r.valid) {
    const c = clampToRange(myPos.x, myPos.z, g.x, g.z, BOMB_RANGE + 6);
    weaponFx.showReticle(c.x, c.z, false, time);
  } else weaponFx.showReticle(r.x, r.z, true, time);
}
function tryThrowBomb(now: number): void {
  const g = groundUnderPointer();
  if (!g || !net) return;
  const r = bombReticle(myPos.x, myPos.z, g.x, g.z);
  const ok = canThrowBomb(myBombs, r, now, lastBombAt);
  if (!ok.ok) {
    if (ok.reason === 'too_far') toast('Too far to throw: get closer', true);
    else if (ok.reason === 'none') {
      toast('No lava bombs left', true);
      setBombAim(false);
    }
    return;
  }
  lastBombAt = now;
  myRot = Math.atan2(r.x - myPos.x, r.z - myPos.z);
  meView?.toss();
  net.throwBomb(r.x, r.z);
  noteEngaged(net.sessionId ?? '');
  if (myBombs <= 1) setBombAim(false);
}
void BOMB_COOLDOWN_MS;
void MOUNT_SPEED_MULT;
void canRide;

// ---------- Dinos on plots ----------
/** Show the owner's strongest dinos on a plot (called when the plot's owner or their dinos change). */
function syncPlotDinos(index: number): void {
  const view = plotViews[index];
  if (!view) return;
  const owner = plotOwner[index] ?? '';
  if (!owner) {
    if (!plotReserved[index]) view.dinos.clear(); // free plot; a reserved plot keeps its dinos while the owner is away
    return;
  }
  const list = dinosByPlayer.get(owner);
  if (!list) return;
  const seen = dinoSeenAt.get(owner) ?? performance.now();
  view.dinos.setHerd(rankDinos(list), performance.now() - seen > 2500);
}
const _ownerLocal = { x: 0, z: 0 };
const _ownerW = new THREE.Vector3();
/** Plot owner's position in plot-local space, or null if they are away or far. */
function ownerLocal(index: number): { x: number; z: number } | null {
  const owner = plotOwner[index];
  if (!owner) return null;
  let wx: number;
  let wz: number;
  if (owner === net?.sessionId) {
    wx = myPos.x;
    wz = myPos.z;
  } else {
    const rv = remoteViews.get(owner);
    if (!rv || Number.isNaN(rv.lastX)) return null;
    wx = rv.lastX;
    wz = rv.lastZ;
  }
  const view = plotViews[index]!;
  _ownerW.set(wx, 0, wz);
  view.group.worldToLocal(_ownerW);
  if (Math.abs(_ownerW.x) > 20 || Math.abs(_ownerW.z) > 20) return null;
  _ownerLocal.x = _ownerW.x;
  _ownerLocal.z = _ownerW.z;
  return _ownerLocal;
}
/** Other players hold the pickaxe their plot has bought. */
function refreshRemotePickaxes(): void {
  for (let i = 0; i < plotViews.length; i++) {
    const owner = plotOwner[i];
    const rv = owner ? remoteViews.get(owner) : undefined;
    if (rv && plotOwned[i]) rv.view.setPickaxe(pickaxeTier(plotOwned[i]!));
  }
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
  lastRot: number;
  speed: number;
}
const remoteViews = new Map<string, RemoteView>();

function startGame(): void {
  if (!session) return;
  stopGame();
  const { token, account } = session;
  hud = { status: 'connecting', playerCount: 0, name: account.name, plot: -1, toasts: [], cash: 0, carried: {}, mined: {}, capacity: backpackCapacity([]), power: 0, boneDust: 0, dinos: {}, fossils: {}, panel: 'none', combat: defaultCombat(), banner: null, place: placeChip('volcano'), goal: null, travel: [], weapons: defaultWeaponHud(), ride: { saddles: false, onSurface: true, mount: '' } };
  panel = 'none';
  gameMenu = null;
  resetTutorial();
  loading = { model: false, connected: false, spawned: false, state: false, since: performance.now() };
  void loadDwarf().then(
    () => loading && ((loading.model = true), renderUi()),
    () => loading && ((loading.model = true), renderUi()),
  );
  audio.start();
  myWeapon = 'pickaxe';
  myBombs = 0;
  myMount = '';
  bombAiming = false;
  eg = defaultEndgame();
  egKey = '';
  looks.clear();
  lavaPush = null;
  Object.assign(combatHud, defaultCombat());
  combatKey = '';
  setScreen({ kind: 'hidden' });
  myRegion = 'volcano';
  myKo = false;
  applyRegion('volcano');

  net = new NetClient(token, {
    status: (status) => {
      if (loading && status === 'connected') loading.connected = true;
      setHud({ status });
    },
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
      bindView(meView, () => true);
      applyLoadout(net?.sessionId ?? '');
      applyLook(net?.sessionId ?? '');
      scene.add(meView.root);
      followCam.snapTo(myPos);
      if (loading) {
        loading.spawned = true;
        renderUi();
      }
    },
    correctPosition: (x, y, z) => {
      myPos.set(x, y, z);
      myVy = 0;
    },
    partyInvite: (m) => {
      audio.play('invite');
      inviteBook.receive(m.from, m.name, m.expiresInMs, performance.now());
      syncSocial(true);
    },
    leaderboard: (m) => {
      boardGate.reply(m, performance.now());
      syncSocial(true);
    },
    remoteAdded: (p) => {
      const view = new PlayerView(p.name, p.color);
      remoteViews.set(p.id, { view, lastX: NaN, lastZ: NaN, lastRot: 0, speed: 0 });
      scene.add(view.root);
      bindView(view, () => false);
      refreshRemotePickaxes();
      applyLoadout(p.id);
      applyLook(p.id);
      applyPartyMarks();
    },
    remoteRemoved: (id) => {
      remoteViews.get(id)?.view.dispose();
      remoteViews.delete(id);
      combatOf.delete(id);
      squads.removeOwner(id);
      inviteBook.remove(id);
      if (socialCard?.id === id) closeCard();
      syncSocial(true);
    },
    playerCombat: (id, st, self) => {
      const prev = combatOf.get(id);
      combatOf.set(id, st);
      if (!prev || prev.party !== st.party) {
        applyPartyMarks();
        syncSocial(true);
      }
      if (!prev || prev.squad.join(',') !== st.squad.join(',') || prev.mount !== st.mount) refreshSquad(id);
      if (!prev || prev.weapon !== st.weapon || prev.mount !== st.mount) applyLoadout(id);
      if (self) {
        mySquad = st.squad;
        combatHud.hp = st.hp;
        combatHud.maxHp = st.maxHp || maxHpFor(st.squadPower);
        combatHud.squadPower = st.squadPower;
        combatHud.strength = strengthFor(st.squadPower);
        combatHud.squad = st.squad;
        if (st.region !== myRegion && isRegionId(st.region)) applyRegion(st.region);
        if (st.ko !== myKo) {
          myKo = st.ko;
          if (!st.ko) {
            combatHud.ko = null;
            audio.play('respawn');
          }
        }
        pushCombat();
      } else {
        const rv = remoteViews.get(id);
        if (rv && prev && prev.ko && !st.ko) fx.burst(rv.view.root.position.x, 1, rv.view.root.position.z, 0xffffff, 6, 2, 0.3, 0.6, 1.2);
      }
    },
    eruption: (e) => eruptionClock.update(e.phase, e.endsAt, e.serverTime, e.cycle, performance.now()),
    selfEndgame: (e) => {
      setHud({ eg: setEg({ found: e.found, embers: e.embers, embersEarned: e.embersEarned, emberItems: e.emberItems, hat: e.hat }) });
      egAt = 0;
    },
    playerLook: (id, look) => {
      looks.set(id, look);
      applyLook(id);
    },
    welcomeBack: (m) => setHud({ eg: setEg({ welcome: welcomeBackText(m.awayMs, m.countedMs, m.cash) }) }),
    reforged: (m) => {
      const idx = plotOwner.findIndex((o) => o === m.player);
      const view = plotViews[idx];
      if (view) emberBurst(view);
      if (m.player === net?.sessionId) {
        const o = reforgedOverlay(m.embers, m.embersEarned);
        const id = ++bigId;
        setHud({ eg: setEg({ reforged: { id, ...o }, confirm: null }) });
        followCam.shake(0.3, 0.5);
        confetti(60);
        setTimeout(() => eg.reforged?.id === id && setHud({ eg: setEg({ reforged: null }) }), 5000);
      }
    },
    mobChanged: (t: MobTrack) => mobField.setMob(t),
    mobRemoved: (id) => mobField.removeMob(id),
    teleport: (m) => {
      if (m.via === 'boat') audio.play('boat');
      else if (m.via !== 'respawn') audio.play('portal');
      runTransition(transitionFor(m.via));
      myPos.set(m.x, m.y, m.z);
      myVy = 0;
      applyRegion(m.region);
      if (panel === 'travel') openPanel('none');
      myRot = arrivalYaw(m.region, m.x, m.z, m.via);
      // In the crater the camera comes in a little from the side, so the exit button at the spawn doesn't cover the dwarf.
      followCam.yaw = myRot + Math.PI + (m.region === 'crater' ? 0.85 : 0);
      meView?.setPose(myPos.x, myPos.y, myPos.z, myRot);
      followCam.snapTo(myPos);
      mineHolding = attackHolding = false;
    },
    hit: onHit,
    bomb: onBomb,
    knockout: onKnockout,
    mobLoot: (m) => {
      const p = mobField.position(m.mob, _v);
      if (p) fx.text(`+${formatCash(m.cash)}`, '#ffd23f', p.x, p.y + 2, p.z);
      const to = centerOf('cash-counter');
      if (p && to) flyCoins(project(p), to, 5);
      toast(`+${formatCash(m.cash)} from ${nameOf(m.mob)}`);
    },
    vaultStolen: onVaultStolen,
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
      const ownerChanged = plotOwner[plot.index] !== plot.ownerId;
      plotOwner[plot.index] = plot.ownerId;
      if (plot.ownerName) plotNames[plot.index] = plot.ownerName;
      plotReserved[plot.index] = plot.reserved;
      plotVault[plot.index] = plot.vault ?? 0;
      if (ownerChanged || !plot.ownerId) syncPlotDinos(plot.index);
      refreshRemotePickaxes();
      if (ownerChanged && plot.ownerId) applyLook(plot.ownerId);
      if (plot.index === myPlot) onOwnedChanged();
      if (plot.index === myPlot) syncWeaponHud();
    },
    selfPlot: (index) => {
      myPlot = index;
      for (const v of plotViews) v.refresh();
      onOwnedChanged();
      setHud({ plot: index });
    },
    selfStats: (st) => {
      const total = (o: Record<string, number | undefined>) => Object.values(o).reduce<number>((a, b) => a + (b ?? 0), 0);
      const was = total(myCarried);
      const now = total(st.carried);
      if (tutorialReady.stats) {
        if (now < was && !myKo) audio.play('deposit');
        else if (now >= capacity() && was < capacity()) audio.play('pack_full');
      }
      tutorialReady.stats = true;
      if (loading && tutorialReady.inventory) loading.state = true;
      myCash = st.cash;
      myCarried = st.carried;
      myMined = st.mined;
      setHud({ cash: st.cash, carried: st.carried, mined: st.mined });
    },
    rockChanged: (r) => rockField.setRock(r),
    mined: (m) => {
      rockField.hit(m.rock, m.broke);
      if (m.broke) audio.play('rock_break');
      if (m.gained > 0) {
        audio.play('ore_pickup', { delay: 0.12 });
        const p = rockField.position(m.rock, _v);
        fx.text(`+${m.gained} ${ORES[m.ore].name}`, hexCss(ORES[m.ore].color), p.x, p.y + 1.4, p.z);
      }
    },
    bought: (m) => {
      if (m.plot === myPlot) audio.play('buy');
      const view = plotViews[m.plot];
      view?.stations.onBought(m.id);
      if (m.plot === myPlot) {
        const from = centerOf('cash-counter');
        const to = view?.stations.buttonWorld(m.id, _v);
        if (from && to) flyCoins(from, project(to), 6);
      }
      if (view) buyFx(view, m.id);
    },
    collected: (m) => {
      tutorialSticky.collected = true;
      audio.play(m.auto ? 'coins_auto' : 'coins');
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
      // These come with their own banners, overlays or effects.
      if (m.code === 'knocked_out' || m.code === 'dino_stolen' || m.code === 'dino_won' || m.code === 'vault_stolen_from_you') return;
      // The banner (tamed dino, welcome to the new island) already says it.
      if (m.code === 'tamed' || m.code === 'tamed_maxed' || m.code === 'island_unlocked') return;
      if (m.code === 'crater_sealed') return showBig('The crater sealed! You made it out with your ore.');
      toast(m.text, m.error || m.code === 'intruder' || isRefusal(m.code));
    },
    selfInventory: (inv) => {
      tutorialReady.inventory = true;
      if (loading && tutorialReady.stats) loading.state = true;
      myDinos = inv.dinos;
      myFossils = inv.fossils;
      myDust = inv.boneDust;
      myPower = inv.power;
      myWeapon = inv.weapon;
      myBombs = inv.bombs;
      myMount = inv.mount;
      myIslands = inv.islands;
      if (inv.mount) lastMount = inv.mount;
      applyLoadout(net?.sessionId ?? '');
      syncWeaponHud();
      for (const v of plotViews) v.stations.setIslands(inv.islands);
      const fresh = prevIslands ? inv.islands.filter((i) => !prevIslands!.includes(i)) : [];
      prevIslands = inv.islands;
      for (const id of fresh) {
        if (!(id in ISLANDS)) continue;
        showBanner(`Welcome to ${ISLANDS[id as IslandId].name}!`, 0x7be07b);
        confetti(90);
      }
      worldHudKey = '';
      worldHudAt = 0;
      refreshSquad(net?.sessionId ?? '');
      shopBought = inv.shopBought;
      setHud({ dinos: inv.dinos, fossils: inv.fossils, boneDust: inv.boneDust, power: inv.power });
    },
    playerDinos: (id, list) => {
      if (!dinoSeenAt.has(id)) dinoSeenAt.set(id, performance.now());
      dinosByPlayer.set(id, list);
      if (combatOf.get(id)?.mount) applyLoadout(id);
      for (let i = 0; i < plotOwner.length; i++) if (plotOwner[i] === id) syncPlotDinos(i);
      refreshSquad(id);
    },
    shopDay: (day) => dinoShop.setDay(day),
    fossilFound: (m) => {
      audio.play('fossil');
      const def = DINO_BY_ID.get(m.id);
      const name = def?.name ?? m.id;
      const color = def ? RARITY_INFO[def.rarity].color : 0xffffff;
      if (mineTarget >= 0) {
        const p = rockField.position(mineTarget, _v);
        boneFx.pop(p.x, p.y + 0.8, p.z);
        fx.burst(p.x, p.y + 0.8, p.z, color, 10, 2.5, 0.16, 0.6);
        fx.text(`🦴 ${name}`, hexCss(color), p.x, p.y + 2.2, p.z);
      }
      toast(fossilToast(name, m.pieces, m.need, m.dust));
      if (m.firstFind) {
        showBanner(`New species found! ${name}`, color);
        addLocalLine(`New species found: ${name}! It's in your Dino-dex now.`);
      }
    },
    dinoGained: (m) => {
      const def = DINO_BY_ID.get(m.id);
      if (!def) return;
      const color = RARITY_INFO[def.rarity].color;
      const mine = m.player === net?.sessionId;
      if (mine) {
        if (m.how === 'revived') {
          audio.play('revive');
          audio.duck(2400, 0.25);
        } else audio.play(m.how === 'tamed' ? 'tame' : 'dino_gain');
      }
      if (m.how === 'tamed') {
        // Hearts and sparkles where the wild dino stood; the new dino then pops up on its owner's plot.
        if (m.wild) mobField.tame(m.wild);
        if (mine) showBanner(tamedBanner(def.name, m.level, m.dust), color);
        plotViews[plotOwner.findIndex((o) => o === m.player)]?.dinos.expectPop(m.id, 0.25);
        return;
      }
      const plotIndex = plotOwner.findIndex((o) => o === m.player);
      const view = plotViews[plotIndex];
      if (!view) {
        if (mine) showBanner(gainBanner(m.id, m.level, RARITY_INFO[def.rarity].name), color);
        return;
      }
      const lab = view.stations.labWorld(new THREE.Vector3());
      if (!mine) {
        // Someone else's dino: a small puff on their plot.
        fx.burst(lab.x, lab.y, lab.z, color, 8, 2, 0.16, 0.6);
        view.dinos.expectPop(m.id, 0.3);
        setTimeout(() => view.dinos.celebrate(m.id), 400);
        return;
      }
      showBanner(gainBanner(m.id, m.level, RARITY_INFO[def.rarity].name), color);
      if (m.how === 'revived') reviveFx(view, m.id);
      else {
        view.dinos.expectPop(m.id, 0.25);
        reviveBurstAt(view, m.id);
      }
    },
    chat: (m) => {
      if (isMuted(m)) return;
      chatLines = [...chatLines.slice(-60), toLine(m)];
      renderUi();
      if (m.system) return;
      if (m.from !== net?.sessionId) audio.play('chat');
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
  mobField.clear();
  squads.clear();
  weaponFx.clear();
  bombAiming = false;
  combatOf.clear();
  engagedUntil.clear();
  myKo = false;
  applyRegion('volcano');
  meView?.dispose();
  meView = null;
  for (const r of remoteViews.values()) r.view.dispose();
  remoteViews.clear();
  hud = null;
  loading = null;
  gameMenu = null;
  audio.setTrack('');
  audio.setRumble(0);
  eg = defaultEndgame();
  looks.clear();
  plotVault.length = 0;
  lavaPush = null;
  eruptionClock.update(undefined, undefined, undefined, undefined, 0);
  panel = 'none';
  chatLines = [];
  chatOpen = false;
  inviteBook.clear();
  boardGate.clear();
  socialCard = null;
  tagHoverId = null;
  socialKey = '';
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


// ---------- Combat events ----------
/** Dev only: the last squad HITs (which dino, which attack style), for headless checks. */
const devHitLog: { t: number; dino: string; style: string }[] = [];
const _hp = new THREE.Vector3();
const _hp2 = new THREE.Vector3();
function onHit(h: import('@qztycoon/shared').HitMessage): void {
  if (import.meta.env.DEV && h.kind === 'squad') {
    devHitLog.push({ t: Math.round(performance.now()), dino: h.dino ?? '', style: hitStyle(h.dino) });
    if (devHitLog.length > 60) devHitLog.shift();
  }
  const selfId = net?.sessionId ?? '';
  const targetRegion = net?.mobs.get(h.target)?.region ?? regionOfPlayer(h.target);
  if (targetRegion !== myRegion) return;
  const tp = entityPos(h.target, _hp);
  const side = classifyHit(h, selfId);
  const squadHit = h.kind === 'squad';
  const tx = tp?.x ?? 0;
  const ty = tp?.y ?? 0;
  const tz = tp?.z ?? 0;
  const hasTp = !!tp;
  // Sound, number and sparks. A squad dino's strike shows them when it lands (after its wind-up), the rest at once.
  const hitFx = (): void => {
    const style = hitStyle(h.dino);
    if (side === 'taken') audio.play('hit_taken');
    else if (side === 'mine') audio.play('hit_land');
    else if (side === 'squad') audio.play(style === 'heavy' ? 'hit_heavy' : 'hit_land', { vol: style === 'heavy' ? 0.7 : 0.6 });
    else if (hasTp) audio.play('hit_land', { x: tx, z: tz, vol: 0.8 });
    if (hasTp) {
      const dmg = damageText(side, h.damage);
      fx.text(dmg.text, dmg.color, tx + (Math.random() - 0.5) * 0.6, ty + 1.1, tz, damageScale(h.damage));
      moments.hitSparks(tx, ty, tz, side === 'taken' ? 0xff4d5e : side === 'squad' ? 0xffa13a : 0xffe08a, h.damage);
    }
  };
  if (squadHit && hasTp) {
    if (!squads.lunge(h.attacker, h.dino, tx, tz, hitFx)) hitFx();
  } else hitFx();
  if (net?.mobs.has(h.target)) mobField.onHit(h.target);
  const weapon: WeaponId = h.weapon && isWeaponId(h.weapon) ? h.weapon : 'pickaxe';
  if (net?.mobs.has(h.attacker)) mobField.onAttack(h.attacker);
  else if (h.kind === 'player' && h.attacker !== selfId && tp) {
    const rv = remoteViews.get(h.attacker);
    rv?.view.faceToward(tp.x, tp.z);
    rv?.view.swing(weapon);
  }
  if (h.kind === 'player' && weapon === 'crossbow' && tp) {
    // A bolt from the shooter (anyone we can see) to the target.
    const from = entityPos(h.attacker, _hp2);
    if (from) weaponFx.bolt(from.x, from.y + 0.4, from.z, tp.x, tp.y + 0.2, tp.z);
  }
  if (h.kind === 'player' && weapon === 'hammer' && tp) {
    if (h.attacker === selfId) followCam.shake(h.killed ? 0.4 : 0.22, 0.3);
    else weaponFx.onShake?.(tp.x, tp.z, 0.16, 0.25);
    if (!h.killed) fx.burst(tp.x, 0.3, tp.z, 0xbfae98, 8, 2.6, 0.26, 0.6, 1.4);
  }
  if (h.killed && h.kind !== 'mob') squads.celebrate(h.attacker);
  if (side === 'taken') {
    hitPulse = 1;
    if (selfId) noteEngaged(selfId);
  }
  if (!net?.mobs.has(h.attacker)) noteEngaged(h.attacker);
  if (!net?.mobs.has(h.target)) noteEngaged(h.target);
}

/** A lava bomb landed somewhere in a region (anyone's): arc from the thrower, then blow up. */
function onBomb(m: import('@qztycoon/shared').BombMessage): void {
  if (m.region !== myRegion) return;
  const self = m.thrower === net?.sessionId;
  let fromX = m.x;
  let fromZ = m.z;
  let fromY = 1.2;
  if (self) {
    fromX = myPos.x;
    fromZ = myPos.z;
    fromY = myPos.y + 1.4 + (meView?.mounted ? 1.2 : 0);
  } else {
    const rv = remoteViews.get(m.thrower);
    if (rv && !Number.isNaN(rv.lastX)) {
      fromX = rv.lastX;
      fromZ = rv.lastZ;
      fromY = rv.view.root.position.y + 1.4;
      rv.view.faceToward(m.x, m.z);
      rv.view.toss();
    }
  }
  weaponFx.bomb(fromX, fromY, fromZ, m.x, m.z);
  audio.play('bomb_throw', self ? {} : { x: fromX, z: fromZ });
  audio.play('bomb_boom', { x: m.x, z: m.z, delay: 0.7, vol: self ? 1.4 : 1 });
}

function onKnockout(k: import('@qztycoon/shared').KnockoutMessage): void {
  const selfId = net?.sessionId ?? '';
  const p = entityPos(k.victim, _hp);
  if (p) {
    // A cartoon cloud with little stars.
    fx.burst(p.x, 1, p.z, 0xffffff, 16, 2.4, 0.55, 1.0, 1.8);
    fx.burst(p.x, 1.4, p.z, 0xffd23f, 10, 4, 0.2, 0.9);
    fx.text('POOF!', '#ffffff', p.x, p.y + 1.4, p.z);
    moments.stars(p.x, p.y + 2.1, p.z, 2.4);
    if (k.stolenDino) {
      stolenFx(p, entityPos(k.by, _hp2));
    }
  }
  const by = nameOf(k.by);
  const dinoName = k.stolenDino ? (DINO_BY_ID.get(k.stolenDino)?.name ?? 'a dino') : '';
  const dinoColor = k.stolenDino ? RARITY_INFO[DINO_BY_ID.get(k.stolenDino)?.rarity ?? 'common'].color : 0xee4266;
  if (k.victim === selfId) {
    audio.play('ko');
    if (k.stolenDino) audio.play('steal_lose', { delay: 0.5 });
    myKo = true;
    combatHud.ko = { by, until: performance.now() + RESPAWN_MS };
    pushCombat(true);
    if (k.stolenDino) {
      showBanner(`${by} took your ${dinoName}!`, 0xee4266);
      const dir = _hp2.set(Math.sin(myRot), 0, Math.cos(myRot)).multiplyScalar(-1);
      squads.runAway(k.stolenDino, myDinos[k.stolenDino] ?? 1, myPos.x, myPos.z, dir.x + (Math.random() - 0.5), dir.z + (Math.random() - 0.5), (x, z) => fx.burst(x, 1, z, 0xffffff, 14, 2.4, 0.5, 0.9, 1.6));
    }
    if (k.lostOre > 0) toast(`You dropped ${k.lostOre} ore`, true);
  } else {
    const rv = remoteViews.get(k.victim);
    if (rv) rv.view.root.visible = false;
    if (k.by === selfId) {
      if (k.stolenDino) audio.play('steal_win', { delay: 0.3 });
      if (k.stolenDino) showBanner(`You won ${nameOf(k.victim)}'s ${dinoName}!`, dinoColor);
      if (k.lostOre > 0) toast(`+${k.lostOre} ore from ${nameOf(k.victim)}`);
      squads.celebrate(selfId);
    }
  }
}

function onVaultStolen(m: import('@qztycoon/shared').VaultStolenMessage): void {
  const selfId = net?.sessionId ?? '';
  const view = plotViews[m.plot];
  if (!view) return;
  const vault = view.stations.vaultWorld(new THREE.Vector3());
  const thiefName = nameOf(m.thief);
  fx.burst(vault.x, vault.y, vault.z, 0xffd23f, 18, 5, 0.22, 0.9);
  fx.text(`-${formatCash(m.amount)}`, '#ff4d5e', vault.x, vault.y + 1, vault.z);
  if (m.thief === selfId) {
    const to = centerOf('cash-counter');
    if (to) flyCoins(project(vault), to, 8);
    toast(`You stole ${formatCash(m.amount)} from ${plotViews[m.plot] ? (plotOwnerName(m.plot) || 'a vault') : 'a vault'}!`);
  } else if (plotOwner[m.plot] === selfId) {
    toast(`${thiefName} stole ${formatCash(m.amount)} from your vault!`, true);
    showBanner(`${thiefName} robbed your vault!`, 0xee4266);
  }
}
const plotNames: string[] = [];
function plotOwnerName(i: number): string {
  return plotNames[i] ?? '';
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
// Combat: press on a mob or player and hold to keep swinging at it.
let attackHolding = false;
let attackTarget: string | null = null;
let lastAttackAt = 0;
let lastCloseToast = 0;
const _cands: HitCandidate[] = [];
const _sphere = new THREE.Sphere();
const _hitPt = new THREE.Vector3();
/** Living mobs and other players in my region (positions are what is drawn now). */
function combatants(): HitCandidate[] {
  mobField.candidates(_cands);
  for (const [id, rv] of remoteViews) {
    if (Number.isNaN(rv.lastX) || regionOfPlayer(id) !== myRegion || combatOf.get(id)?.ko || isPartyMate(id)) continue;
    _cands.push({ kind: 'player', id, x: rv.lastX, z: rv.lastZ, radius: 0.7, cy: 1.0, pickR: 0.9 });
  }
  return _cands;
}
function combatPick(): HitCandidate | null {
  pickRay.setFromCamera(pointer, camera);
  let best: HitCandidate | null = null;
  let bestT = Infinity;
  for (const c of combatants()) {
    _sphere.center.set(c.x, c.cy ?? 1, c.z);
    _sphere.radius = c.pickR ?? 0.9;
    if (!pickRay.ray.intersectSphere(_sphere, _hitPt)) continue;
    const t = pickRay.ray.origin.distanceTo(_hitPt);
    if (t < bestT) {
      bestT = t;
      best = c;
    }
  }
  if (best) {
    // A rock in front of it wins.
    const rock = rockField.pick(pickRay.ray);
    if (rock >= 0 && pickRay.ray.origin.distanceTo(rockField.position(rock, _v)) < bestT) return null;
  }
  return best;
}
function setPointer(e: PointerEvent): void {
  const r = canvas.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
}
input.dragFilter = (e) => {
  if (bombAiming && e.button === 0) return true;
  if (e.button === 0 && net && meView && tagUnderPointer(e) !== null) return true;
  if (!net || !meView || myKo || interactor.current || e.button !== 0) return false;
  setPointer(e);
  return combatPick() !== null || rockUnderPointer() >= 0;
};
canvas.addEventListener('pointerdown', (e) => {
  if (bombAiming) {
    setPointer(e);
    if (e.button === 0) tryThrowBomb(performance.now());
    else if (e.button === 2) setBombAim(false);
    return;
  }
  // A name-tag click comes first: it opens the player card and never swings, mines or presses a button.
  if (e.button === 0 && net && meView && !myKo) {
    const id = tagUnderPointer(e);
    interactor.blockClick = id !== null;
    if (id !== null) {
      openCard(id, e.clientX, e.clientY);
      return;
    }
    if (socialCard) closeCard();
  }
  if (!net || !meView || myKo || interactor.current || e.button !== 0) return;
  setPointer(e);
  const c = combatPick();
  if (c) {
    attackHolding = true;
    attackTarget = c.id;
    mineHolding = false;
  } else if (rockUnderPointer() >= 0) mineHolding = true;
});
canvas.addEventListener('pointermove', setPointer);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('pointerup', () => {
  mineHolding = false;
  attackHolding = false;
});
window.addEventListener('blur', () => {
  mineHolding = false;
  attackHolding = false;
});

function updateAttack(now: number): void {
  if (!attackHolding || !net || !meView || myKo || bombAiming) return;
  const pick = combatPick();
  if (pick) attackTarget = pick.id;
  const live = attackTarget ? combatants().find((c) => c.id === attackTarget) : undefined;
  if (!live) {
    attackHolding = false;
    return;
  }
  const weapon: WeaponId = isWeaponId(myWeapon) ? myWeapon : 'pickaxe';
  const d = decideWeaponAttack(weapon, live, { x: myPos.x, z: myPos.z, region: myRegion }, now, lastAttackAt);
  if (d.action === 'too_far') {
    if (now - lastCloseToast > 1500) {
      lastCloseToast = now;
      toast(WEAPONS[weapon].ranged ? 'Too far to shoot' : 'Get closer to hit it', true);
    }
    return;
  }
  if (d.action === 'blocked') {
    // The crossbow can't see it: show a small red marker over the target instead of firing.
    if (now - lastBlockedAt > 700) {
      lastBlockedAt = now;
      fx.text('✕', '#ff4d5e', live.x, (live.cy ?? 1) + 1.2, live.z);
      if (now - lastCloseToast > 1500) {
        lastCloseToast = now;
        toast('Something is in the way', true);
      }
    }
    return;
  }
  if (d.action !== 'attack') return;
  lastAttackAt = now;
  myRot = Math.atan2(live.x - myPos.x, live.z - myPos.z);
  meView.swing(weapon);
  net.attack(d.target);
  noteEngaged(net.sessionId ?? '');
}
let lastBlockedAt = 0;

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
  meView.swing('pickaxe');
  net.mine(mineTarget);
}

let pointerInside = false;
canvas.addEventListener('pointerenter', () => (pointerInside = true));
canvas.addEventListener('pointerleave', () => (pointerInside = false));
function updateDinoTag(hoveredButton: unknown): void {
  if (hoveredButton || !pointerInside || (!showcase && (!net || !meView)) || panel !== 'none') return dinoTag.hide();
  pickRay.setFromCamera(pointer, camera);
  let best: DinoHit | null = null;
  for (const v of plotViews) {
    const hit = v.dinos.pick(pickRay.ray, 70);
    if (hit && (!best || hit.t < best.t)) best = hit;
  }
  if (best) dinoTag.show(best.rig.def, best.level, best.tagWorld, camera);
  else dinoTag.hide();
}

/** "Wild Velociraptor" tags: near the player, hovered or hurt; hovering also shows how to tame it. */
function updateWildTags(hoveredButton: unknown): void {
  wildTags.begin();
  const live = !!(showcase || (net && meView)) && panel === 'none';
  if (live) {
    const p = devPreview ? previewPos : myPos;
    let hoverId: string | null = null;
    if (pointerInside && !hoveredButton) hoverId = combatPick()?.id ?? null;
    for (const w of mobField.wild(_wild)) {
      const hurt = w.hp < w.maxHp;
      const hover = w.id === hoverId;
      if (!hover && !hurt && Math.hypot(w.x - p.x, w.z - p.z) > 20) continue;
      _v.set(w.x, w.top, w.z);
      wildTags.show(w.text, w.color, _v, camera, hurt ? w.hp / w.maxHp : null, hover ? WILD_HINT : null);
    }
  }
  wildTags.end();
}

/** Per frame: phase changes, the volcano's smoke, fountain and lava rain, and the crack in the Volcano Mine. */
function updateEruption(dt: number, time: number, now: number): void {
  const phase: EruptionPhase = eruptionClock.known ? eruptionClock.phase : 'calm';
  if (phase !== prevPhase) {
    if (eruptionClock.known) onPhaseChange(prevPhase, phase);
    prevPhase = phase;
  }
  eruptionFx.update(dt, time, phase, eruptionClock.cycle, eruptionClock.openElapsedMs(now), myRegion === 'volcano');
  if (myRegion === 'volcano_mine') crack.update(dt, time, phase);
  // Screen glow and sky tint on every surface and mine; ash only where the volcano's smoke reaches (the island and its mine).
  const total = phase === 'warning' ? ERUPTION_WARNING_MS : 0;
  const left = eruptionClock.known ? eruptionClock.snapshot(now).endsInMs : 0;
  const quiet = myRegion === 'crater' ? 0.6 : 1;
  warnOverlay.set(warningGlow(phase, left, total, time) * quiet * (0.4 + 0.6 * moments.density), skyTintLevel(phase, left, total) * quiet);
  moments.updateAsh(dt, camera.position, myRegion === 'volcano' || myRegion === 'volcano_mine' ? ashLevel(phase, left, total) : 0);
}

const arrowState: EdgeArrow = { visible: false, x: 0, y: 0, angle: 0 };
/** Where the tutorial wants you to look right now (a world point on the volcano island), or null. */
function tutorialTarget(out: THREE.Vector3): string | null {
  if (!net || !meView || myRegion !== 'volcano') return null;
  const plot = plotViews[myPlot];
  switch (tutorialView.id) {
    case 'claim': {
      let best = -1;
      let bd = Infinity;
      for (let i = 0; i < plotViews.length; i++) {
        if (plotOwner[i] || plotReserved[i]) continue;
        const l = plotLayout(i);
        const d = Math.hypot(l.x - myPos.x, l.z - myPos.z);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      if (best < 0) return null;
      const l = plotLayout(best);
      out.set(l.x, 3, l.z);
      return 'Free plot';
    }
    case 'mine': {
      let bd = Infinity;
      let found = false;
      const circles = rockField.circles;
      for (let i = 0; i < circles.length; i++) {
        if (!circles[i]!.solid) continue;
        const l = rockLayout(i);
        if (l.region !== 'volcano') continue;
        const d = Math.hypot(l.x - myPos.x, l.z - myPos.z);
        if (d < bd) {
          bd = d;
          out.set(l.x, 2, l.z);
          found = true;
        }
      }
      return found ? 'Rock' : null;
    }
    case 'furnace':
      return plot ? (plot.stations.slotWorld('furnace', 4, out), 'Furnace') : null;
    case 'vault':
      return plot ? (plot.stations.slotWorld('vault', 4, out), 'Vault') : null;
    case 'dropper':
      return plot ? (plot.stations.slotWorld(myOwned.has('conveyor') ? 'dropper_stone' : 'conveyor', 4, out), 'Conveyor') : null;
    case 'revive':
      return plot ? (plot.stations.slotWorld('fossil_lab', 4, out), 'Fossil Lab') : null;
    case 'cave':
      out.set(PORTALS[0]!.x, 4, PORTALS[0]!.z);
      return 'Cave';
    case 'boat':
      out.set(ISLANDS.volcano.dock.x, 3, ISLANDS.volcano.dock.z);
      return 'Dock';
    default:
      return null;
  }
}
function updateArrow(): void {
  const label = tutorialTarget(_v);
  if (label) {
    _v2.copy(_v).project(camera);
    edgeArrow(_v2.x, _v2.y, _v2.z > 1, window.innerWidth, window.innerHeight, 44, arrowState);
    clearArrowOfBars(arrowState, window.innerWidth, window.innerHeight);
    if (arrowState.visible) return edgeArrowEl.show(arrowState.x, arrowState.y, arrowState.angle, label);
    edgeArrowEl.hide();
    if (tutorialView.id !== 'upgrade') return;
  }
  const plot = plotViews[myPlot];
  const up = plot && net && meView && myRegion === 'volcano' ? cheapestAffordable(myOwned, myMined, myCash, myIslands) : null;
  if (!plot || !up) return edgeArrowEl.hide();
  plot.stations.slotWorld(up.slot, 4, _v);
  _v2.copy(_v).project(camera);
  const behind = _v2.z > 1;
  edgeArrow(_v2.x, _v2.y, behind, window.innerWidth, window.innerHeight, 44, arrowState);
  if (!arrowState.visible) return edgeArrowEl.hide();
  clearArrowOfBars(arrowState, window.innerWidth, window.innerHeight);
  edgeArrowEl.show(arrowState.x, arrowState.y, arrowState.angle, up.name);
}
const _push = { x: 0, z: 0 };
let dustT = 0;
/** Footstep dust puffs while running on the ground. */
function stepDust(dt: number, speed: number, airborne: boolean, x: number, z: number): void {
  const every = dustInterval(speed, airborne, moments.density);
  if (every <= 0) {
    dustT = 0;
    return;
  }
  dustT += dt;
  if (dustT >= every) {
    dustT = 0;
    moments.dust(x, 0.12, z);
  }
}


// ---------- Per-frame combat views ----------
const previewPos = new THREE.Vector3();
let devPreview = false;
const _ownerPose = { x: 0, z: 0, rotY: 0 };
function poseOfOwner(owner: string): { x: number; z: number; rotY: number } | null {
  if (owner === net?.sessionId || (devPreview && owner === 'dev')) {
    _ownerPose.x = devPreview ? previewPos.x : myPos.x;
    _ownerPose.z = devPreview ? previewPos.z : myPos.z;
    _ownerPose.rotY = devPreview ? previewRot : myRot;
    return _ownerPose;
  }
  const rv = remoteViews.get(owner);
  if (!rv || Number.isNaN(rv.lastX)) return null;
  _ownerPose.x = rv.lastX;
  _ownerPose.z = rv.lastZ;
  _ownerPose.rotY = rv.lastRot;
  return _ownerPose;
}
let previewRot = 0;
/** Hide players in other regions, show HP bars and squads where fights happen. */
function syncCombatViews(now: number): void {
  const selfId = net?.sessionId ?? '';
  const mineHere = isMineRegion(myRegion);
  for (const [id, rv] of remoteViews) {
    const st = combatOf.get(id);
    const here = (st?.region ?? 'volcano') === myRegion;
    rv.view.root.visible = here && !st?.ko;
    rv.view.setHp(here && st && st.maxHp > 0 && (mineHere || st.hp < st.maxHp) ? st.hp / st.maxHp : null);
  }
  for (const [id, st] of combatOf) {
    const here = st.region === myRegion;
    const fighting = mineHere || (engagedUntil.get(id) ?? 0) > now;
    squads.setVisible(id, here && fighting && !st.ko && (id === selfId || remoteViews.has(id)));
  }
}
/** Borders: other players' bordered plots are solid squares for us. */
const _bpush = { x: 0, z: 0 };
function pushOutOfBorders(): void {
  for (let i = 0; i < PLOT_COUNT; i++) {
    if (i === myPlot || !(plotOwner[i] || plotReserved[i]) || !plotOwned[i]?.has('borders')) continue;
    const l = plotLayout(i);
    if (pushOutOfPlotSquare(myPos.x, myPos.z, l.x, l.z, l.rotY, PLOT_SIZE / 2 + 0.2, _bpush)) {
      myPos.x = _bpush.x;
      myPos.z = _bpush.z;
    }
  }
}
void FENCE_HALF;
function updateCombatHud(dt: number): void {
  if (!hud && !devPreview) return;
  const px = devPreview ? previewPos.x : myPos.x;
  const pz = devPreview ? previewPos.z : myPos.z;
  const plot = myRegion === 'volcano' ? plotAt(px, pz) : -1;
  combatHud.pvp = pvpStatus(myRegion, plot, myPlot, plot >= 0 && !!(plotOwner[plot] || plotReserved[plot]), plot >= 0 && !!plotOwned[plot]?.has('borders'));
  hitPulse = Math.max(0, hitPulse - dt * 3);
  combatHud.vignette = Math.max(lowHpVignette(combatHud.hp, combatHud.maxHp), hitPulse * 0.55);
  const boss = isMineRegion(myRegion) ? mobField.boss() : null;
  const near = boss && boss.alive && Math.hypot(boss.x - px, boss.z - pz) < 45 && mineLayer(myRegion, pz) === 3;
  combatHud.boss = near && boss ? { name: boss.name, hp: boss.hp, maxHp: boss.maxHp } : null;
  pushCombat();
}

// ---------- Parties, minimap and leaderboards (Phase 6, wave 2) ----------
const inviteBook = new InviteBook();
const boardGate = new LeaderboardGate((b, p) => net?.leaderboard(b, p));
let socialCard: { id: string; x: number; y: number } | null = null;
let tagHoverId: string | null = null;
let tagHintShown: { id: string; x: number; y: number } | null = null;
let socialKey = '';
let socialAt = 0;
/** Fake players for the dev previews (no server). */
let previewSocial: { selfId: string; infos: PlayerInfo[]; frame: MinimapFrame | null; invites: boolean; card: boolean } | null = null;
const _tagBoxes: TagBox[] = [];
const _tagV = new THREE.Vector3();
const _tagV2 = new THREE.Vector3();
const _tagSize = { w: 0, h: 0 };

function selfIdNow(): string {
  return previewSocial?.selfId ?? net?.sessionId ?? '';
}
/** Everyone I know about (me and the players in the room), with their party and combat state. */
function playerInfos(): PlayerInfo[] {
  if (previewSocial) return previewSocial.infos;
  const selfId = net?.sessionId ?? '';
  const out: PlayerInfo[] = [];
  for (const [id, st] of combatOf) {
    const remote = net?.remotes.get(id);
    if (id !== selfId && !remote) continue;
    out.push({ id, name: id === selfId ? (session?.account.name ?? 'You') : remote!.name, color: id === selfId ? myColor : remote!.color, party: st.party, region: st.region, hp: st.hp, maxHp: st.maxHp, ko: st.ko, power: st.power });
  }
  return out;
}
function myPartyId(): string {
  return playerInfos().find((p) => p.id === selfIdNow())?.party ?? '';
}
function isPartyMate(id: string): boolean {
  const mine = combatOf.get(net?.sessionId ?? '')?.party ?? '';
  return mine !== '' && combatOf.get(id)?.party === mine;
}
/** Party members' name tags get the party colour and mark. */
function applyPartyMarks(): void {
  for (const [id, rv] of remoteViews) rv.view.setParty(isPartyMate(id));
}
function closeCard(): void {
  if (!socialCard) return;
  socialCard = null;
  syncSocial(true);
}
function openCard(id: string, x: number, y: number): void {
  socialCard = { id, x, y };
  syncSocial(true);
}

/** Name tags of players in my region within TAG_CLICK_RANGE, as screen boxes (reused objects). */
function buildTagBoxes(): TagBox[] {
  _tagBoxes.length = 0;
  const rect = canvas.getBoundingClientRect();
  const fov = camera.fov;
  let n = 0;
  for (const [id, rv] of remoteViews) {
    if (Number.isNaN(rv.lastX) || regionOfPlayer(id) !== myRegion || combatOf.get(id)?.ko) continue;
    if (Math.hypot(rv.lastX - myPos.x, rv.lastZ - myPos.z) > TAG_CLICK_RANGE) continue;
    if (!rv.view.labelBox(_tagV, _tagSize)) continue;
    _tagV2.copy(_tagV).applyMatrix4(camera.matrixWorldInverse);
    const depth = -_tagV2.z;
    if (depth <= 0.1) continue;
    _tagV.project(camera);
    const ppu = pixelsPerUnit(rect.height, fov, depth);
    let b = _tagBoxes[n];
    if (!b) b = _tagBoxes[n] = { id: '', sx: 0, sy: 0, hw: 0, hh: 0, depth: 0 };
    b.id = id;
    b.sx = rect.left + ((_tagV.x + 1) / 2) * rect.width;
    b.sy = rect.top + ((1 - _tagV.y) / 2) * rect.height;
    b.hw = (_tagSize.w * ppu) / 2;
    b.hh = (_tagSize.h * ppu) / 2;
    b.depth = depth;
    n++;
  }
  _tagBoxes.length = n;
  return _tagBoxes;
}
function tagUnderPointer(e: { clientX: number; clientY: number }): string | null {
  if (!net || !meView || bombAiming) return null;
  return pickTag(e.clientX, e.clientY, buildTagBoxes());
}
let lastClientX = 0;
let lastClientY = 0;
window.addEventListener('pointermove', (e) => {
  lastClientX = e.clientX;
  lastClientY = e.clientY;
});

/** Per frame: hover the name tag under the pointer (bigger tag, pointer cursor, hint). */
function updateTagHover(): void {
  let id: string | null = null;
  if (pointerInside && net && meView && !myKo && panel === 'none' && !bombAiming) id = pickTag(lastClientX, lastClientY, buildTagBoxes());
  if (id !== tagHoverId) {
    if (tagHoverId) remoteViews.get(tagHoverId)?.view.setLabelHover(false);
    tagHoverId = id;
    if (id) remoteViews.get(id)?.view.setLabelHover(true);
    canvas.style.cursor = id ? 'pointer' : interactor.current ? canvas.style.cursor : '';
  }
  const box = id ? _tagBoxes.find((b) => b.id === id) : undefined;
  const moved = !!box && (!tagHintShown || tagHintShown.id !== id || Math.hypot(tagHintShown.x - box.sx, tagHintShown.y - (box.sy + box.hh)) > 4);
  if (!box && tagHintShown) {
    tagHintShown = null;
    syncSocial(true);
  } else if (box && moved) {
    tagHintShown = { id: id!, x: box.sx, y: box.sy + box.hh };
    syncSocial(true);
  }
}

function buildSocial(now: number): SocialHud {
  const selfId = selfIdNow();
  const infos = playerInfos();
  const members = partyMembers(selfId, infos);
  const me = infos.find((p) => p.id === selfId);
  const myParty = me?.party ?? '';
  const inParty = members.length > 0;
  const mineRegion = previewSocial?.frame?.region ?? myRegion;
  const rows = members.map((m) => ({ id: m.id, name: m.name, color: m.color, region: m.region, regionName: regionName(m.region), away: m.region !== mineRegion, hp: m.hp, maxHp: m.maxHp, ko: m.ko, isSelf: m.id === selfId }));
  const invites = previewSocial?.invites ? previewInvites() : inviteBook.shown(now);
  const everyone =
    panel === 'party'
      ? infos
          .filter((p) => p.id !== selfId)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((p) => ({ id: p.id, name: p.name, regionName: regionName(p.region), power: p.power, party: myParty !== '' && p.party === myParty, action: inviteAction(p, myParty, members.length, inviteBook.sentLive(p.id, now), true) }))
      : [];
  let card: SocialHud['card'] = null;
  if (previewSocial?.card) {
    const t = infos.find((p) => p.id !== selfId);
    if (t) card = { id: t.id, name: t.name, power: t.power, badges: [0x7be07b, 0x4aa3ff], x: 640, y: 300, action: inviteAction(t, myParty, members.length, false) };
  } else if (socialCard) {
    const t = infos.find((p) => p.id === socialCard!.id);
    if (t) card = { id: t.id, name: t.name, power: t.power, badges: badgeColors(looks.get(t.id)?.found ?? []), x: socialCard.x, y: socialCard.y, action: inviteAction(t, myParty, members.length, inviteBook.sentLive(t.id, now)) };
    else socialCard = null;
  }
  const hoverT = tagHintShown && !card ? infos.find((p) => p.id === tagHintShown!.id) : undefined;
  const boards: Record<string, LeaderboardMessage> = panel === 'leaderboard' ? boardGate.all() : {};
  const boardsLoading: string[] = [];
  if (panel === 'leaderboard') for (const b of LEADERBOARD_IDS) for (const p of LEADERBOARD_PERIODS) if (boardGate.loading(b, p, now)) boardsLoading.push(boardKey(b, p));
  const saved = (() => {
    try {
      return localStorage.getItem(MINIMAP_KEY);
    } catch {
      return null;
    }
  })();
  return {
    inParty,
    members: rows,
    elsewhere: elsewhereLines(members, mineRegion, selfId),
    everyone,
    invites,
    leavesParty: inParty,
    minimap: minimapWanted(saved, inParty),
    card,
    tagHint: hoverT && tagHintShown ? { text: tagHintText(hoverT.name, myParty !== '' && hoverT.party === myParty), x: tagHintShown.x, y: tagHintShown.y } : null,
    boards,
    boardsLoading,
  };
}
function previewInvites() {
  const now = performance.now();
  return [
    { from: 'p2', name: 'Dvalin', expiresAt: now + 52_000 },
    { from: 'p1', name: 'Thorin', expiresAt: now + 31_000 },
  ];
}
/** Push the social state into the HUD when it changed (about 4 times a second, or right away when forced). */
function syncSocial(force = false): void {
  const now = performance.now();
  if (!hud || (!force && now - socialAt < 250)) return;
  socialAt = now;
  if (!previewSocial) {
    if (inviteBook.prune(now)) force = true;
    boardGate.tick(now);
  }
  const next = buildSocial(now);
  const key = JSON.stringify(next);
  if (key === socialKey) return;
  socialKey = key;
  setHud({ social: next });
}
function updateSocial(now: number): void {
  if (net && meView) updateTagHover();
  if (hud) syncSocial(false);
  void now;
}
function minimapFrame(): MinimapFrame | null {
  if (previewSocial) return previewSocial.frame;
  if (!net || !meView) return null;
  const selfId = net.sessionId ?? '';
  const members: MinimapFrame['members'] = [];
  for (const m of partyMembers(selfId, playerInfos())) {
    if (m.id === selfId || m.region !== myRegion || m.ko) continue;
    const rv = remoteViews.get(m.id);
    if (rv && !Number.isNaN(rv.lastX)) members.push({ id: m.id, name: m.name, color: m.color, x: rv.lastX, z: rv.lastZ });
  }
  return { region: myRegion, eruptionOpen: eruptionClock.known && eruptionClock.phase === 'open', self: { x: myPos.x, z: myPos.z, rot: myRot }, myPlot, members };
}
const socialActions: SocialActions = {
  onInvite: (id) => {
    inviteBook.noteSent(id, performance.now());
    net?.partyInvite(id);
    syncSocial(true);
  },
  onRespond: (from, accept) => {
    inviteBook.remove(from);
    if (net) {
      if (accept) for (const step of acceptSteps(myPartyId() !== '')) step === 'leave' ? net.partyLeave() : net.partyRespond(from, true);
      else net.partyRespond(from, false);
    }
    syncSocial(true);
  },
  onLeaveParty: () => net?.partyLeave(),
  onToggleMap: () => {
    const now = !(hud?.social?.minimap ?? false);
    try {
      localStorage.setItem(MINIMAP_KEY, now ? 'on' : 'off');
    } catch {
      /* private mode */
    }
    syncSocial(true);
  },
  onCloseCard: closeCard,
  onBoard: (board, period, force) => {
    boardGate.request(board, period, performance.now(), force);
    // Called from an effect while the panel renders: update the HUD on the next tick.
    setTimeout(() => syncSocial(true), 0);
  },
  getMinimap: minimapFrame,
};
void LEADERBOARD_INFO;

// ---------- Frame loop ----------
const vel = { x: 0, z: 0 };
const pose: Pose = { x: 0, y: 0, z: 0, rotY: 0 };
let last = performance.now();
let menuYaw = 0;
let menuScene: MenuScene | null = null;

const perfMeter = new PerfMeter();
function frame(): void {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  const portrait = !net && !showcase && screen.kind !== 'hidden' && innerWidth > 800;
  if (portrait) camera.layers.disable(BUTTON_LAYER);
  else camera.layers.enable(BUTTON_LAYER);
  if (!portrait && menuScene) {
    menuScene.dispose();
    menuScene = null;
  }
  if (net && meView) {
    followCam.orbit(input.consumeYaw(), input.consumePitch());
    followCam.zoom(input.consumeZoom());
    // A lava drop's push slides you along (through the region's walls) and ignores walking meanwhile.
    let pushing = false;
    if (lavaPush) {
      pushPose(lavaPush, now, _pp);
      const c = collideRegion(myRegion, _pp.x, _pp.z);
      myPos.x = c.x;
      myPos.z = c.z;
      pushing = !_pp.done;
      if (_pp.done) lavaPush = null;
    }
    const moving = !myKo && !pushing && input.getVelocity(followCam.yaw, vel);
    const mounted = myMount !== '';
    if (moving && mounted) {
      vel.x *= MOUNT_SPEED_MULT;
      vel.z *= MOUNT_SPEED_MULT;
    }
    followCam.setRiding(mounted);
    if (moving) {
      // Stay inside the region (island circle + volcano, or the mine's walls and rock pillars).
      const inside = collideRegion(myRegion, myPos.x + vel.x * dt, myPos.z + vel.z * dt);
      pushOutOfCircles(inside.x, inside.z, rockField.circles, ROCK_COLLIDE_RADIUS, _push);
      myPos.x = _push.x;
      myPos.z = _push.z;
      myRot = Math.atan2(vel.x, vel.z);
    }
    if (myRegion === 'volcano') pushOutOfBorders();
    // Jump + gravity (flat ground at y = 0).
    if (input.consumeJump() && !myKo && myPos.y <= 0.001) myVy = JUMP_SPEED;
    if (myPos.y > 0 || myVy > 0) {
      myVy -= GRAVITY * dt;
      myPos.y += myVy * dt;
      if (myPos.y <= 0) {
        myPos.y = 0;
        myVy = 0;
      }
    }
    if (pushing) {
      myPos.y = _pp.hop;
      myVy = 0;
    }
    if (!myKo) {
      updateMining(now);
      updateAttack(now);
    }
    meView.root.visible = !myKo;
    meView.setPose(myPos.x, myPos.y, myPos.z, myRot);
    meView.update(dt, moving ? moveSpeed(mounted) : 0, myPos.y > 0.05);
    stepDust(dt, moving && !mounted ? moveSpeed(mounted) : 0, myPos.y > 0.05, myPos.x, myPos.z);
    net.sendMove(now, myPos.x, myPos.y, myPos.z, myRot);
    followCam.update(dt, myPos);
  } else {
    if (showcase) {
      showcase.update(dt, now / 1000, camera);
    } else if (portrait) {
      menuScene ??= new MenuScene(scene);
      menuScene.update(camera, dt, now / 1000);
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
        rv.speed += (Math.min(inst, PLAYER_WALK_SPEED * MOUNT_SPEED_MULT * 1.1) - rv.speed) * (1 - Math.exp(-dt * 10));
      }
      rv.lastX = pose.x;
      rv.lastZ = pose.z;
      rv.lastRot = pose.rotY;
      rv.view.setPose(pose.x, pose.y, pose.z, pose.rotY);
      rv.view.update(dt, rv.speed, pose.y > 0.05);
    }
  }

  const time = now / 1000;
  setLodCamera(camera.position.x, camera.position.z);
  if (lights.sun.castShadow && lights.sun.visible) {
    // The shadow box follows you (or, in previews, the spot the camera looks at).
    if (!lod.enabled) {
      const c = regionCenter(myRegion);
      followSun(lights.sun, c.x, c.z, 54);
    } else if (net && meView) followSun(lights.sun, myPos.x, myPos.z, shadowRange);
    else {
      camera.getWorldDirection(_sunDir);
      const t = _sunDir.y < -0.05 ? Math.min(60, camera.position.y / -_sunDir.y) : 25;
      followSun(lights.sun, camera.position.x + _sunDir.x * t, camera.position.z + _sunDir.z * t, shadowRange);
    }
  }
  if (!showcase) syncCombatViews(now);
  const vis = groupVisibility(myRegion);
  if (vis.surface === 'volcano' || !(net && meView) && !devPreview) island.update(time, camera);
  else if (vis.surface) outers[vis.surface].update(time, camera);
  if (vis.mine) mines[vis.mine].update(time, camera, net && meView ? myPos : previewPos);
  if (vis.crater) crater.update(time, camera, net && meView ? myPos : previewPos);
  updateEruption(dt, time, now);
  if (vis.surface) {
    cave.update(time);
    for (const d of docks) d.update(dt, time, camera);
  }
  mobField.update(dt, now, time, !devPreview);
  weaponFx.update(dt);
  updateBombAim(time);
  squads.update(dt, time, poseOfOwner);
  portalButtons.update(dt, time, camera);
  rockField.update(dt, camera);
  fx.update(dt);
  moments.update(dt);
  if (vis.plots) for (let i = 0; i < plotViews.length; i++) {
    const v = plotViews[i]!;
    v.update(dt, time, camera);
    v.dinos.update(dt, time, camera.position, ownerLocal(i));
  }
  tickShiny(time);
  if (vis.shop) dinoShop.update(dt, time, camera);
  boneFx.update(dt);
  interactor.active = !!(net && meView) && panel === 'none' && !myKo && gameMenu === null;
  const hovered = interactor.update(net && meView ? myPos : null);
  infoCard.update(hovered ?? previewHover, camera);
  updateDinoTag(hovered);
  updateArrow();
  updateCombatHud(dt);
  updateWildTags(hovered);
  syncWorldHud(now);
  updateSocial(now);
  if (!showcase || devPreview) syncEndgameHud(now);
  // Eruption rumble: shake the final camera pose a little (the follow camera and previews rebuild it every frame).
  const rumble = rumbleFor(eruptionClock.known ? eruptionClock.phase : 'calm', myRegion) * rumbleScale(settings.reduceShake);
  if (rumble > 0) {
    camera.position.x += (Math.random() - 0.5) * 2 * rumble;
    camera.position.y += (Math.random() - 0.5) * 2 * rumble;
    camera.position.z += (Math.random() - 0.5) * 2 * rumble;
  }

  updateAudio(now);
  const renderStart = performance.now();
  renderer.render(scene, camera);
  const doneAt = performance.now();
  perfMeter.add(now, doneAt - now, renderer.info.render.calls, renderer.info.render.triangles, doneAt - renderStart);
  fpsFrames++;
  if (now - fpsAt >= 500) {
    if (settings.showFps) fpsEl.textContent = `${Math.round((fpsFrames * 1000) / (now - fpsAt))} FPS`;
    fpsFrames = 0;
    fpsAt = now;
  }
  checkLoaded(now);
  requestAnimationFrame(frame);
}
const _sunDir = new THREE.Vector3();
let fpsFrames = 0;
let fpsAt = performance.now();
/** Per frame: where the listener is, which track plays, and the eruption rumble. */
function updateAudio(now: number): void {
  if (!audio.started) return;
  const live = !!(net && meView);
  const p = devPreview ? previewPos : myPos;
  audio.setListener(p.x, p.z, followCam.yaw);
  const phase: EruptionPhase = eruptionClock.known ? eruptionClock.phase : 'calm';
  if (live) {
    audio.setTrack(trackFor(myRegion, phase));
    audio.setRumble(rumbleLevel(phase, myRegion));
  }
  void now;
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
        return rockField.circles.map((c, i) => {
          const l = rockLayout(i);
          return { i, alive: c.solid, region: l.region, x: l.x, z: l.z };
        });
      },
      get plotViews() {
        return plotViews;
      },
      get dinos() {
        return { ...myDinos };
      },
      get fossils() {
        return { ...myFossils };
      },
      get boneDust() {
        return myDust;
      },
      get power() {
        return myPower;
      },
      get islands() {
        return [...myIslands];
      },
      get weapon() {
        return myWeapon;
      },
      get bombs() {
        return myBombs;
      },
      /** The dino being ridden ('' = on foot). (`mount(id)` below sends the request.) */
      get mounted() {
        return myMount;
      },
      get scene() {
        return scene;
      },
      get lodState() {
        return { ...lod, shadow: lights.sun.castShadow, range: lights.sun.shadow.camera.right };
      },
      get cam() {
        return camera;
      },
      get hitLog() {
        return devHitLog;
      },
      /** Averages over the last second: draw calls, triangles, CPU ms per frame (update + render submit), quality. */
      get perf() {
        const m = renderer.info.memory;
        return { ...perfMeter.last, quality: settings.quality, geometries: m.geometries, textures: m.textures, programs: renderer.info.programs?.length ?? 0 };
      },
      get camera() {
        return { x: camera.position.x, y: camera.position.y, z: camera.position.z, pitch: followCam.pitch, yaw: followCam.yaw };
      },
      get eruption() {
        const sn = eruptionClock.snapshot(performance.now());
        return { phase: sn.phase, endsInMs: Math.round(sn.endsInMs), cycle: sn.cycle };
      },
      get embers() {
        return eg.embers;
      },
      get embersEarned() {
        return eg.embersEarned;
      },
      get emberItems() {
        return [...eg.emberItems];
      },
      get hat() {
        return eg.hat;
      },
      get found() {
        return eg.found.length;
      },
      reforge() {
        net?.reforge();
      },
      buyEmber(id: string) {
        net?.buyEmber(id);
      },
      setHat(id: string) {
        net?.setHat(id);
      },
      travel(island: string) {
        net?.travel(island);
      },
      equip(w: string) {
        net?.equip(w);
      },
      throwBomb(x: number, z: number) {
        net?.throwBomb(x, z);
      },
      buyBombs(n: number) {
        net?.buyBombs(n);
      },
      mount(id: string) {
        net?.mount(id);
      },
      get region() {
        return myRegion;
      },
      get hp() {
        return combatHud.hp;
      },
      get maxHp() {
        return combatHud.maxHp;
      },
      get squad() {
        return [...mySquad];
      },
      get ko() {
        return myKo;
      },
      get mobs() {
        return [...(net?.mobs.values() ?? [])].map((m) => {
          const p = mobField.position(m.id, new THREE.Vector3());
          return { id: m.id, kind: m.kind, species: m.species, region: m.region, alive: m.alive, x: p?.x ?? NaN, z: p?.z ?? NaN, hp: m.hp };
        });
      },
      get party() {
        const selfId = net?.sessionId ?? '';
        const infos = playerInfos();
        const me = infos.find((p) => p.id === selfId);
        const members = partyMembers(selfId, infos).map((m) => ({ id: m.id, name: m.name, region: m.region, hp: m.hp, maxHp: m.maxHp, ko: m.ko }));
        return { id: me?.party ?? '', members };
      },
      get invites() {
        return inviteBook.snapshot(performance.now());
      },
      get leaderboards() {
        return boardGate.all();
      },
      get minimap() {
        return !!hud?.social?.minimap;
      },
      get players() {
        return playerInfos().map((p) => ({ id: p.id, name: p.name, party: p.party, region: p.region }));
      },
      /** Screen x/y of a player's name tag (viewport pixels), or null when it is not on screen / out of range. */
      nameTagScreen(id: string) {
        const b = buildTagBoxes().find((t) => t.id === id);
        const onScreen = b && b.sx >= 0 && b.sx <= window.innerWidth && b.sy >= 0 && b.sy <= window.innerHeight;
        return b && onScreen ? { x: b.sx, y: b.sy } : null;
      },
      get card() {
        return socialCard ? { ...socialCard } : null;
      },
      get chat() {
        return chatLines.map((l) => (l.system ? l.text : `${l.name}: ${l.text}`));
      },
      get audio() {
        return audio.snapshot();
      },
      get tutorial() {
        return { step: tutorialView.step, id: tutorialView.id, text: tutorialView.text, done: tutorialView.done };
      },
      get settings() {
        return { ...settings };
      },
      get menu() {
        return gameMenu;
      },
      get loading() {
        return loading ? { ...loading } : null;
      },
      openMenu(view: MenuView = 'menu') {
        openGameMenu(view);
      },
      defaults: DEFAULT_SETTINGS,
    },
  });
}


/**
 * Dev preview of the Dino Barn: ?preview=barn. A fully built plot with 35 dinos (20 roam, 15 rest in the barn, one swaps every
 * few seconds). `&view=card` shows the barn's hover card, `&view=close` looks at the barn from the door side, `&swap=1`
 * swaps quickly.
 */
function createBarnPreview(q: URLSearchParams): Showcase {
  devPreview = true;
  applyRegion('volcano');
  const owned = q.get('full') === '0' ? ['furnace', 'vault', 'pickaxe', 'backpack', 'conveyor', 'dropper_stone', 'dropper_copper'] : UPGRADES.map((u) => u.id);
  const view = plotViews[0]!;
  plotOwner[0] = 'dev';
  plotOwned[0] = new Set(owned);
  myPlot = 0;
  myOwned = new Set(owned);
  view.setState({ index: 0, ownerId: 'dev', ownerName: 'Tester', ownerColor: 0x44aaff, reserved: false, owned, vault: 1000, furnace: new Map() });
  view.refresh();
  const count = Math.max(0, Math.min(DINOS.length, Number(q.get('count') ?? 35)));
  const picks = DINOS.filter((_, i) => i % 7 === 0).slice(0, count).map((d, i) => [d.id, 1 + (i % 6)] as [string, number]);
  const dinos: Record<string, number> = {};
  for (const [id, c] of picks) dinos[id] = c;
  myDinos = dinos;
  hud = previewHud('volcano', { plot: 0, cash: 5000 });
  hud = { ...hud, dinos, panel: q.get('panel') === 'squad' ? 'squad' : 'none' };
  view.dinos.setHerd(rankDinos(picks), false);
  if (q.get('swap') === '1') view.dinos.speedUpSwaps();
  const lay = plotLayout(0);
  const mode = q.get('view') ?? 'plot';
  if (mode === 'card') previewHover = view.barn.button;
  const dwarf = new PlayerView('Tester', 0x44aaff, false);
  scene.add(dwarf.root);
  dwarf.setPose(lay.x + 1, 0, lay.z + 3, 0.5);
  previewPos.set(lay.x + 1, 0, lay.z + 3);
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  return {
    rigs: [],
    names: [],
    update: (dt, _t, cam) => {
      dwarf.update(dt, 0, false);
      if (mode === 'top') {
        view.group.localToWorld(pos.set(0, 30, 0.1));
        cam.position.copy(pos);
        view.group.localToWorld(look.set(0, 0, 0));
        cam.lookAt(look);
      } else if (mode === 'close' || mode === 'card') {
        const cp = (q.get('cam') ?? '-2,11,6').split(',').map(Number);
        view.group.localToWorld(pos.set(cp[0]!, cp[1]!, cp[2]!));
        cam.position.copy(pos);
        view.group.localToWorld(look.set(-7.5, 1.6, -1.0));
        cam.lookAt(look);
      } else {
        view.group.localToWorld(pos.set(6, 17, 19));
        cam.position.copy(pos);
        view.group.localToWorld(look.set(-1.5, 0, 0));
        cam.lookAt(look);
      }
    },
  };
}

/**
 * Dev preview of the squad attack styles: ?preview=squadstyles. Four dummies in a row, one squad dino per style (heavy,
 * steady, quick, dive); each takes a strike in turn, forever. `&only=heavy|steady|quick|dive` loops one style.
 */
function createSquadStylesPreview(q: URLSearchParams): Showcase {
  devPreview = true;
  const mineRegion = ISLAND_REGIONS.volcano.mine;
  applyRegion(mineRegion);
  const origin = REGIONS[mineRegion].origin;
  const styles = ['heavy', 'steady', 'quick', 'dive'] as const;
  const want = q.get('only');
  const picks = styles.map((st) => DINOS.find((d) => SQUAD_STYLE_BY_BODY[d.body] === st && d.rarity === 'epic') ?? DINOS.find((d) => SQUAD_STYLE_BY_BODY[d.body] === st)!);
  const ids = picks.map((d) => d.id);
  const dinos: Record<string, number> = {};
  for (const id of ids) dinos[id] = 3;
  myDinos = dinos;
  meView?.dispose();
  meView = null;
  const dwarf = new PlayerView('Tester', 0x44aaff, false);
  scene.add(dwarf.root);
  const cx = origin.x;
  const cz = origin.z + 20;
  dwarf.setPose(cx, 0, cz, 0);
  previewPos.set(cx, 0, cz);
  previewRot = 0;
  squads.setSquad('dev', ids, () => 3);
  squads.setVisible('dev', true);
  hud = previewHud(mineRegion, { plot: 0 });
  const mobIds: string[] = [];
  const spots: [number, number][] = [];
  styles.forEach((_, i) => {
    const id = `dummy${i}`;
    const def = MOBS.magma_slime;
    mobField.setMob({ id, kind: 'magma_slime', region: mineRegion, buffer: new SnapshotBuffer(100), hp: def.hp, maxHp: def.hp, alive: true, target: '', species: '' });
    const sx = cx + (i - 1.5) * 4.6;
    const sz = cz + 6.5;
    mobField.setPose(id, sx, sz, Math.PI);
    mobIds.push(id);
    spots.push([sx, sz]);
  });
  followCam.yaw = Math.PI;
  followCam.distance = 15;
  followCam.pitch = 0.5;
  followCam.snapTo(previewPos);
  let clock = 0;
  let step = 0;
  const _p = new THREE.Vector3();
  return {
    rigs: [],
    names: [],
    update: (dt, t) => {
      dwarf.update(dt, 0, false);
      followCam.update(dt, previewPos);
      mobIds.forEach((id, i) => mobField.setPose(id, spots[i]![0], spots[i]![1], Math.PI));
      clock += dt;
      if (clock > 1.7) {
        clock = 0;
        const i = want ? Math.max(0, styles.indexOf(want as (typeof styles)[number])) : step % 4;
        step++;
        const id = mobIds[i]!;
        if (mobField.position(id, _p)) {
          const tx = _p.x;
          const tz = _p.z;
          const landed = () => {
            mobField.onHit(id);
            const dm = damageText('squad', 12 + i * 3);
            fx.text(dm.text, dm.color, tx, 1.8, tz);
            moments.hitSparks(tx, 0.8, tz, 0xffa13a, 12 + i * 3);
            audio.play(styles[i] === 'heavy' ? 'hit_heavy' : 'hit_land', { vol: 0.6 });
          };
          squads.lunge('dev', ids[i], tx, tz, landed);
        }
      }
      mobField.update(dt, performance.now(), t, false);
    },
  };
}

/**
 * Dev preview of the mine, no server needed: ?preview=mine (or ?dinos=mine). A dwarf with a squad
 * patrols the mine while the mobs wander and take fake hits. `&at=<z>` parks the dwarf at a depth
 * (try 12, 52, 90) and `&yaw=<radians>` turns the camera.
 */
function createMinePreview(q: URLSearchParams): Showcase {
  devPreview = true;
  const isl = ISLAND_IDS.find((i) => i === q.get('island')) ?? 'volcano';
  const mineRegion = ISLAND_REGIONS[isl].mine;
  applyRegion(mineRegion);
  const origin = REGIONS[mineRegion].origin;
  const SPAWNS = MOB_SPAWNS.filter((sp) => sp.region === mineRegion);
  const ids = ['tyrannosaurus', 'triceratops', 'stegosaurus', 'velociraptor', 'pteranodon'].filter((id) => DINO_BY_ID.has(id));
  const squadIds = (ids.length >= 3 ? ids : DINOS.slice(-5).map((d) => d.id)).slice(0, 5);
  const copies = (id: string) => 1 + (id.length % 6);
  const dinos: Record<string, number> = {};
  for (const id of squadIds) dinos[id] = copies(id);
  myDinos = dinos;
  const mobIds: string[] = [];
  for (const sp of SPAWNS) {
    const def = MOBS[sp.kind];
    mobField.setMob({ id: sp.id, kind: sp.kind, region: sp.region, buffer: new SnapshotBuffer(100), hp: def.hp * 0.8, maxHp: def.hp, alive: true, target: '', species: '' });
    mobField.setPose(sp.id, sp.x, sp.z, 0);
    mobIds.push(sp.id);
  }
  meView?.dispose();
  const dwarf = new PlayerView('Tester', 0x44aaff, false);
  dwarf.setPickaxe(4);
  scene.add(dwarf.root);
  meView = null;
  const ownedSquad = squadIds;
  const power = ownedSquad.reduce((p, id) => p + (DINO_BY_ID.get(id) ? 1500 * copies(id) : 0), 0);
  combatOf.set('dev', { region: mineRegion, hp: Math.round(maxHpFor(power) * 0.7), maxHp: maxHpFor(power), ko: false, squad: ownedSquad, squadPower: power, weapon: 'pickaxe', mount: '', party: '', power });
  squads.setSquad('dev', ownedSquad, copies);
  squads.setVisible('dev', true);
  Object.assign(combatHud, { hp: Math.round(maxHpFor(power) * 0.7), maxHp: maxHpFor(power), squadPower: power, strength: strengthFor(power), squad: ownedSquad, inMine: true });
  hud = { status: 'connected', playerCount: 2, name: 'Tester', plot: 0, toasts: [], cash: 12345, carried: { obsidian: 6, ruby: 2 }, mined: {}, capacity: 20, power: 8800, boneDust: 175, dinos, fossils: {}, panel: q.get('panel') === 'squad' ? 'squad' : 'none', combat: { ...combatHud }, banner: null, place: placeChip(mineRegion), goal: nextGoal([], 8800), travel: [], weapons: defaultWeaponHud(), ride: { saddles: false, onSurface: true, mount: '' } };
  const at = q.get('at');
  let z = at !== null ? Number(at) : 6;
  let dir = 1;
  const yaw = Number(q.get('yaw') ?? 0);
  previewPos.set(origin.x, 0, origin.z + z);
  followCam.yaw = Math.PI + yaw;
  followCam.distance = 12;
  followCam.pitch = Number(q.get('pitch') ?? 0.42);
  followCam.snapTo(previewPos);
  let hitClock = 0;
  let step = 0;
  const _p = new THREE.Vector3();
  return {
    rigs: [],
    names: [],
    update: (dt, t) => {
      if (at === null) {
        z += dir * 7 * dt;
        if (z > 112) dir = -1;
        if (z < 4) dir = 1;
      }
      previewRot = dir > 0 ? 0 : Math.PI;
      previewPos.set(origin.x + Math.sin(t * 0.5) * (at === null ? 1.5 : 0), 0, origin.z + z);
      dwarf.setPose(previewPos.x, 0, previewPos.z, previewRot);
      dwarf.update(dt, at === null ? 7 : 0, false);
      if (at === null) followCam.yaw = Math.PI + (dir > 0 ? 0 : Math.PI) + Math.sin(t * 0.2) * 0.5;
      followCam.update(dt, previewPos);
      mobIds.forEach((id, i) => {
        const sp = SPAWNS[i]!;
        const a = t * (sp.kind === 'cave_bat' ? 1.1 : 0.5) + i * 1.7;
        const r = MOBS[sp.kind].boss ? 3 : 2.5;
        mobField.setPose(id, sp.x + Math.cos(a) * r, sp.z + Math.sin(a) * r, -a + Math.PI);
      });
      hitClock += dt;
      if (hitClock > 0.9) {
        hitClock = 0;
        step++;
        const nearby = SPAWNS.map((sp, i) => ({ sp, i })).sort((a, b) => Math.abs(a.sp.z - z - origin.z) - Math.abs(b.sp.z - z - origin.z))[0]!;
        const id = nearby.sp.id;
        if (mobField.position(id, _p)) {
          mobField.onHit(id);
          const mine = step % 3 !== 0;
          const dmg = damageText(mine ? 'mine' : 'squad', 12 + (step % 9));
          fx.text(dmg.text, dmg.color, _p.x, _p.y + 1.2, _p.z);
          fx.burst(_p.x, _p.y, _p.z, 0xffe08a, 6, 3, 0.16, 0.5);
          if (!mine) squads.lunge('dev', squadIds[step % squadIds.length], _p.x, _p.z);
          else dwarf.swing();
          if (step % 4 === 0) mobField.onAttack(id);
          if (step % 7 === 0) {
            const dm = damageText('taken', 8);
            fx.text(dm.text, dm.color, previewPos.x, 2.4, previewPos.z);
          }
        }
        const demo = SPAWNS[0]!;
        const def = MOBS[demo.kind];
        if (step % 17 === 0) mobField.setMob({ id: demo.id, kind: demo.kind, region: demo.region, buffer: new SnapshotBuffer(100), hp: 0, maxHp: def.hp, alive: false, target: '', species: '' });
        else if (step % 17 === 3) mobField.setMob({ id: demo.id, kind: demo.kind, region: demo.region, buffer: new SnapshotBuffer(100), hp: def.hp, maxHp: def.hp, alive: true, target: '', species: '' });
      }
      void camera;
    },
  };
}


/**
 * Dev preview of an island surface, no server needed: ?preview=jungle|swamp|volcano (or just
 * ?panel=travel for the dock on Volcano Island). `&view=dock|tree|cave|wild|orbit` picks the camera,
 * `&panel=travel` opens the Travel panel. A few wild dinos wander their spots.
 */
function createSurfacePreview(q: URLSearchParams): Showcase {
  devPreview = true;
  const isl = ISLAND_IDS.find((i) => i === q.get('preview')) ?? 'volcano';
  applyRegion(ISLAND_REGIONS[isl].surface);
  const c = ISLAND_CENTERS[isl];
  const dock = ISLANDS[isl].dock;
  const out = { x: dock.x - c.x, z: dock.z - c.z };
  const outLen = Math.hypot(out.x, out.z) || 1;
  out.x /= outLen;
  out.z /= outLen;
  const view = q.get('view') ?? (q.get('panel') === 'travel' ? 'dock' : 'orbit');
  previewPos.set(dock.x - out.x * 3, 0, dock.z - out.z * 3);
  previewRot = Math.atan2(out.x, out.z);
  const dwarf = new PlayerView('Tester', 0x44aaff, false);
  dwarf.setPickaxe(4);
  scene.add(dwarf.root);
  dwarf.setPose(previewPos.x, 0, previewPos.z, previewRot);
  const ids = ['velociraptor', 'triceratops', 'stegosaurus', 'ankylosaurus', 'tyrannosaurus', 'pteranodon'].filter((id) => DINO_BY_ID.has(id));
  const spots = WILD_SPAWNS.filter((w) => w.island === isl).slice(0, 4);
  spots.forEach((sp, i) => {
    const species = ids[i % ids.length] ?? DINOS[i]!.id;
    const max = wildDinoDef(species, isl).hp;
    mobField.setMob({ id: sp.id, kind: 'wild_dino', region: sp.region, buffer: new SnapshotBuffer(100), hp: i === 1 ? Math.round(max * 0.6) : max, maxHp: max, alive: true, target: '', species });
    mobField.setPose(sp.id, sp.x, sp.z, 0);
  });
  myIslands = isl === 'volcano' ? ['jungle'] : ['jungle', 'swamp'];
  myPower = 2200;
  myCash = 12345;
  const place = placeChip(ISLAND_REGIONS[isl].surface);
  const wantTravel = q.get('panel') === 'travel';
  hud = { status: 'connected', playerCount: 3, name: 'Tester', plot: -1, toasts: [], cash: myCash, carried: {}, mined: {}, capacity: 20, power: myPower, boneDust: 175, dinos: {}, fossils: {}, panel: wantTravel ? 'travel' : 'none', combat: { ...combatHud }, banner: q.get('banner') ? { id: 1, text: tamedBanner('Velociraptor', 2, 40), color: 0x4aa3ff } : null, place, goal: nextGoal(myIslands, myPower), travel: [], weapons: defaultWeaponHud(), ride: { saddles: false, onSurface: true, mount: '' } };
  panel = wantTravel ? 'travel' : 'none';
  followCam.colliders = [];
  const land = view === 'tree' || view === 'cave';
  return {
    rigs: [],
    names: [],
    update: (_dt, t, cam) => {
      spots.forEach((sp, i) => {
        const a = t * 0.4 + i * 1.7;
        mobField.setPose(sp.id, sp.x + Math.cos(a) * 2.5, sp.z + Math.sin(a) * 2.5, -a + Math.PI);
      });
      if (view === 'dock') {
        const px = -out.z;
        const pz = out.x;
        cam.position.set(dock.x + out.x * 4 + px * 14, 9, dock.z + out.z * 4 + pz * 14);
        cam.lookAt(dock.x + out.x * 6, 1.5, dock.z + out.z * 6);
      } else if (view === 'wild' && spots[0]) {
        const s0 = spots[0];
        const dx = s0.x - c.x;
        const dz = s0.z - c.z;
        const l = Math.hypot(dx, dz) || 1;
        cam.position.set(s0.x + (dx / l) * 9, 4.5, s0.z + (dz / l) * 9);
        cam.lookAt(s0.x, 1.5, s0.z);
      } else if (land) {
        const yaw = Number(q.get('yaw') ?? 0.3);
        const dist = view === 'cave' ? 17 : 34;
        cam.position.set(c.x + Math.sin(yaw) * dist, view === 'cave' ? 5 : 15, c.z + Math.cos(yaw) * dist + 8);
        cam.lookAt(c.x, view === 'cave' ? 3 : 8, c.z + 6);
      } else {
        const a = t * 0.12 + Number(q.get('yaw') ?? 0);
        cam.position.set(c.x + Math.sin(a) * 78, 42, c.z + Math.cos(a) * 78);
        cam.lookAt(c.x, 3, c.z);
      }
    },
  };
}

/** A patch of open ground near a dock, for the weapons and riding previews (no server). */
function previewGround(): { x: number; z: number; out: { x: number; z: number } } {
  applyRegion('volcano');
  const l = plotLayout(3);
  const len = Math.hypot(l.x, l.z) || 1;
  return { x: l.x - (l.x / len) * 4, z: l.z - (l.z / len) * 4, out: { x: l.x / len, z: l.z / len } };
}

/**
 * Dev preview of the weapons, no server needed: ?preview=weapons. Three dwarfs hold the pickaxe, War
 * Hammer and Crossbow and swing at a wild dino; a fourth lobs lava bombs that blow up in a loop.
 * `&aim=1` shows the bomb reticle, `&view=hammer|bomb|bolt` frames one thing closer.
 */
function createWeaponsPreview(q: URLSearchParams): Showcase {
  devPreview = true;
  const g = previewGround();
  const side = { x: -g.out.z, z: g.out.x };
  const at = (u: number, v: number) => ({ x: g.x + side.x * u + g.out.x * v, z: g.z + side.z * u + g.out.z * v });
  const face = Math.atan2(g.out.x, g.out.z) + Math.PI; // toward the dock's centre... away from the sea
  const kinds: WeaponId[] = ['pickaxe', 'hammer', 'crossbow'];
  const dwarfs = kinds.map((k, i) => {
    const d = new PlayerView(['Pick', 'Hammer', 'Bow'][i]!, [0x44aaff, 0xee6644, 0x55cc77][i]!, true);
    d.setPickaxe(3);
    d.setWeapon(k);
    scene.add(d.root);
    const p = at(-6 + i * 4.2, 0);
    d.setPose(p.x, 0, p.z, face);
    bindView(d, () => false);
    return { d, p, k };
  });
  const thrower = new PlayerView('Bomber', 0xffcc33, true);
  thrower.setPickaxe(3);
  scene.add(thrower.root);
  const tp = at(7.5, 0);
  thrower.setPose(tp.x, 0, tp.z, face);
  const wild = at(-1, -9);
  mobField.setMob({ id: 'dev-wild', kind: 'wild_dino', region: 'volcano', buffer: new SnapshotBuffer(100), hp: 80, maxHp: 100, alive: true, target: '', species: 'triceratops' });
  mobField.setPose('dev-wild', wild.x, wild.z, face + Math.PI);
  const blast = at(5, -11);
  const view = q.get('view') ?? 'all';
  hud = { status: 'connected', playerCount: 2, name: 'Tester', plot: 0, toasts: [], cash: 1_250_000, carried: {}, mined: {}, capacity: 20, power: 8800, boneDust: 175, dinos: {}, fossils: {}, panel: 'none', combat: { ...combatHud }, banner: null, place: placeChip('volcano'), goal: null, travel: [], weapons: { owned: ['pickaxe', 'hammer', 'crossbow'], equipped: q.get('equipped') ?? 'hammer', bombs: 4, aiming: q.get('aim') === '1' }, ride: { saddles: false, onSurface: true, mount: '' } };
  followCam.colliders = [];
  const clock = { swing: [0.4, 1.0, 0.7], bomb: 0.2 };
  // `&view=rack`: your plot with the weapon rack and the forge-bomb hover button (cash and bomb count from &cash= and &carry=).
  const rackView = q.get('view') === 'rack';
  if (rackView) {
    const owned = ['war_hammer', 'crossbow', 'saddle_workshop', 'pickaxe_2'];
    plotOwner[3] = 'dev';
    plotOwned[3] = new Set(owned);
    myPlot = 3;
    myOwned = new Set(owned);
    myCash = Number(q.get('cash') ?? 1_250_000);
    myBombs = Number(q.get('carry') ?? 3);
    myIslands = ['jungle', 'swamp'];
    plotViews[3]!.setState({ index: 3, ownerId: 'dev', ownerName: 'Tester', ownerColor: 0x44aaff, reserved: false, owned, vault: 0, furnace: new Map() });
    plotViews[3]!.stations.setIslands(myIslands);
    hud!.weapons.bombs = myBombs;
  }
  return {
    rigs: [],
    names: [],
    update: (dt, t, cam) => {
      mobField.setPose('dev-wild', wild.x, wild.z, face + Math.PI);
      dwarfs.forEach((w, i) => {
        w.d.update(dt, 0, false);
        clock.swing[i]! -= dt;
        if (clock.swing[i]! <= 0) {
          clock.swing[i] = kinds[i] === 'hammer' ? 2.6 : 1.5;
          w.d.faceToward(wild.x, wild.z);
          w.d.swing();
          if (kinds[i] === 'crossbow') weaponFx.bolt(w.p.x, 1.1, w.p.z, wild.x, 1.2, wild.z);
          if (kinds[i] !== 'crossbow') {
            const dmg = damageText('mine', kinds[i] === 'hammer' ? 42 : 14);
            fx.text(dmg.text, dmg.color, wild.x + (Math.random() - 0.5) * 0.6, 2.8, wild.z);
          }
        }
      });
      thrower.update(dt, 0, false);
      clock.bomb -= dt;
      if (clock.bomb <= 0) {
        clock.bomb = 3.4;
        thrower.faceToward(blast.x, blast.z);
        thrower.toss();
        weaponFx.bomb(tp.x, 1.5, tp.z, blast.x + (Math.random() - 0.5) * 1.5, blast.z + (Math.random() - 0.5) * 1.5);
        mobField.onHit('dev-wild');
      }
      if (q.get('aim') === '1') weaponFx.showReticle(at(2, -6).x, at(2, -6).z, true, t);
      const spots: Record<string, [number, number, number, number, number]> = {
        hammer: [-5.5, -5, -1.8, -0.5, 3.2],
        bomb: [9, 3, 5, -8, 8],
        bolt: [7.5, -5.5, 1, -4.5, 3.4],
        all: [1, 15, 0.5, -3, 8],
      };
      if (rackView) {
        const rack = PLOT_SLOTS.weapon_rack!;
        const w = plotViews[3]!.group.localToWorld(new THREE.Vector3(rack.x, 0, rack.z));
        const dir = plotViews[3]!.group.rotation.y;
        cam.position.set(w.x - Math.sin(dir) * 9 - Math.cos(dir) * 4, 4.5, w.z - Math.cos(dir) * 9 + Math.sin(dir) * 4);
        cam.lookAt(w.x - Math.cos(dir) * 1.2, 2.2, w.z + Math.sin(dir) * 1.2);
        myPos.set(w.x, 0, w.z + 3);
        return;
      }
      const [cu, cv, tu, tv, ch] = spots[view] ?? spots.all!;
      const cp = at(cu, cv);
      const tg = at(tu, tv);
      cam.position.set(cp.x, ch, cp.z);
      cam.lookAt(tg.x, 1.3, tg.z);
      void followCam;
    },
  };
}

/**
 * Dev preview of riding, no server needed: ?preview=ride&dino=tyrannosaurus. A dwarf in a saddle on
 * that dino circles a small loop (try triceratops, brachiosaurus, ankylosaurus, parasaurolophus ...).
 * `&level=` sets the dino level, `&view=side` is a still side-on camera.
 */
function createRidePreview(q: URLSearchParams): Showcase {
  devPreview = true;
  const g = previewGround();
  const id = q.get('dino') ?? 'tyrannosaurus';
  const def = DINO_BY_ID.get(id) ?? DINO_BY_ID.get('tyrannosaurus') ?? DINOS[0]!;
  const level = Number(q.get('level') ?? 1);
  const dwarf = new PlayerView('Rider', 0x44aaff, false);
  dwarf.setPickaxe(3);
  dwarf.setWeapon(q.get('weapon') ?? 'pickaxe');
  dwarf.setMount(def, level);
  scene.add(dwarf.root);
  const cx = g.x;
  const cz = g.z;
  const R = 7;
  const view = q.get('view') ?? 'follow';
  myMount = def.id;
  hud = { status: 'connected', playerCount: 2, name: 'Tester', plot: 0, toasts: [], cash: 1_250_000, carried: {}, mined: {}, capacity: 20, power: 8800, boneDust: 175, dinos: q.get('panel') === 'squad' ? { [def.id]: Math.max(1, level), triceratops: 3, velociraptor: 2, argentinosaurus: 6, pteranodon: 4 } : { [def.id]: Math.max(1, level) }, fossils: {}, panel: q.get('panel') === 'squad' ? 'squad' : 'none', combat: { ...combatHud }, banner: null, place: placeChip('volcano'), goal: null, travel: [], weapons: { owned: ['pickaxe', 'hammer', 'crossbow'], equipped: 'pickaxe', bombs: 2, aiming: false }, ride: { saddles: true, onSurface: true, mount: def.id } };
  if (q.get('panel') === 'squad') myDinos = { [def.id]: Math.max(1, level), triceratops: 3, velociraptor: 2 };
  followCam.colliders = [];
  followCam.setRiding(true);
  followCam.pitch = 0.35;
  followCam.distance = 13;
  let a = 0;
  const speed = 8 * MOUNT_SPEED_MULT;
  previewPos.set(cx + R, 0, cz);
  followCam.snapTo(previewPos);
  return {
    rigs: [],
    names: [],
    update: (dt, _t, cam) => {
      const moving = view !== 'still';
      if (moving) a += (speed / R) * dt;
      previewPos.set(cx + Math.cos(a) * R, 0, cz + Math.sin(a) * R);
      previewRot = Math.atan2(-Math.sin(a), Math.cos(a)) * (moving ? 1 : 0) + (moving ? 0 : Math.PI / 2);
      dwarf.setPose(previewPos.x, 0, previewPos.z, previewRot);
      dwarf.update(dt, moving ? speed : 0, false);
      if (view === 'side') {
        const rx = Math.cos(previewRot);
        const rz = -Math.sin(previewRot);
        const sd = Number(q.get('d') ?? 9);
        cam.position.set(previewPos.x + rx * sd, sd * 0.33, previewPos.z + rz * sd);
        cam.lookAt(previewPos.x, 2.2, previewPos.z);
      } else {
        followCam.yaw = previewRot + Math.PI + 0.5;
        followCam.update(dt, previewPos);
      }
    },
  };
}


// ---------- Phase 6 dev previews (no server): crater, eruption, grandforge, hats, ember panel ----------
/** A HUD with fake numbers for the Phase 6 previews. */
function previewHud(region: RegionId, extra: Partial<HudState> = {}): HudState {
  return { status: 'connected', playerCount: 3, name: 'Tester', plot: 0, toasts: [], cash: 4_250_000_000, carried: { magma_core: 3, gold: 6 }, mined: {}, capacity: 20, power: 8800, boneDust: 175, dinos: {}, fossils: {}, panel: 'none', combat: { ...combatHud, inMine: isMineRegion(region) }, banner: null, place: placeChip(region), goal: null, travel: [], weapons: defaultWeaponHud(), ride: { saddles: false, onSurface: true, mount: '' }, ...extra };
}
/** Fake eruption state: `endsInMs` left of `phase`, anchored to the local clock. */
function fakeEruption(phase: EruptionPhase, endsInMs: number, cycle = 7): void {
  eruptionClock.update(phase, 1_000_000 + endsInMs, 1_000_000, cycle, performance.now());
}

/** ?preview=crater[&view=pillar|exit|pool]: the Crater Depths with a dwarf circling the magma pillar, Magma Core rocks pulsing. */
function createCraterPreview(q: URLSearchParams): Showcase {
  devPreview = true;
  applyRegion('crater');
  fakeEruption('open', 151_000);
  const dwarf = new PlayerView('Tester', 0x44aaff, false);
  dwarf.setPickaxe(5);
  scene.add(dwarf.root);
  hud = previewHud('crater', { eg: { ...defaultEndgame(), banner: eruptionBanner('open', 151_000, true), income: incomeBreakdown(8800, [], 0, []) } });
  const view = q.get('view') ?? 'pillar';
  let a = Number(q.get('a') ?? 0);
  followCam.distance = 14;
  followCam.pitch = Number(q.get('pitch') ?? 0.5);
  followCam.snapTo(previewPos.set(CRATER_ORIGIN.x, 0, CRATER_ORIGIN.z - 8.5));
  return {
    rigs: [],
    names: [],
    update: (dt, _t, cam) => {
      a += dt * 0.3;
      const r = 8.5;
      previewPos.set(CRATER_ORIGIN.x + Math.cos(a) * r, 0, CRATER_ORIGIN.z + Math.sin(a) * r);
      previewRot = Math.atan2(-Math.sin(a), Math.cos(a));
      dwarf.setPose(previewPos.x, 0, previewPos.z, previewRot);
      dwarf.update(dt, 6, false);
      if (view === 'exit') {
        cam.position.set(CRATER_ORIGIN.x + 4, 4.5, CRATER_ORIGIN.z - 11);
        cam.lookAt(CRATER_ORIGIN.x, 3.2, CRATER_ORIGIN.z - 23.5);
      } else if (view === 'overview') {
        cam.position.set(CRATER_ORIGIN.x + 6, 24, CRATER_ORIGIN.z - 30);
        cam.lookAt(CRATER_ORIGIN.x, 2, CRATER_ORIGIN.z);
      } else {
        followCam.yaw = Math.PI / 2 - a;
        followCam.update(dt, previewPos);
      }
    },
  };
}

/** ?preview=eruption&phase=warning|open[&view=ground]: Volcano Island with the banner, smoke, fountain and lava rain. */
function createEruptionPreview(q: URLSearchParams): Showcase {
  devPreview = true;
  applyRegion('volcano');
  const phase: EruptionPhase = q.get('phase') === 'warning' ? 'warning' : q.get('phase') === 'calm' ? 'calm' : 'open';
  fakeEruption(phase, phase === 'warning' ? 47_000 : phase === 'calm' ? 14 * 60_000 : 151_000, Number(q.get('cycle') ?? 7));
  const dwarf = new PlayerView('Tester', 0x44aaff, false);
  dwarf.setPickaxe(4);
  scene.add(dwarf.root);
  previewPos.set(24, 0, 20);
  previewRot = 2.4;
  dwarf.setPose(previewPos.x, 0, previewPos.z, previewRot);
  hud = previewHud('volcano', { plot: -1 });
  followCam.colliders = [];
  const view = q.get('view') ?? 'orbit';
  return {
    rigs: [],
    names: [],
    update: (dt, t, cam) => {
      dwarf.update(dt, 0, false);
      // Keep the clock fed like state patches would.
      if (view === 'ground') {
        cam.position.set(-4, 9, -46);
        cam.lookAt(0, 13, 0);
      } else {
        const a = 0.7 + t * 0.05;
        cam.position.set(Math.sin(a) * 62, 26, Math.cos(a) * 62);
        cam.lookAt(0, 15, 0);
      }
    },
  };
}

/** ?preview=grandforge[&reforge=1]: a late-game plot with the Grand Forge; `reforge=1` shows the Reforge card and dialog. */
/**
 * ?preview=revive&rarity=<r> | buyfx | firstdrop | stolen: one moment effect on loop (no server). The plot shows
 * a conveyor, a Fossil Lab and a few droppers; each loop plays the effect through the same code the game uses.
 */
function createMomentPreview(kind: 'revive' | 'buyfx' | 'firstdrop' | 'stolen', q: URLSearchParams): Showcase {
  devPreview = true;
  applyRegion('volcano');
  const base = ['conveyor', 'fossil_lab', 'dropper_stone'];
  const view = plotViews[0]!;
  plotOwner[0] = 'dev';
  myPlot = 0;
  const setOwned = (ids: string[]) => {
    plotOwned[0] = new Set(ids);
    myOwned = new Set(ids);
    view.setState({ index: 0, ownerId: 'dev', ownerName: 'Tester', ownerColor: 0x44aaff, reserved: false, owned: ids, vault: 0, furnace: new Map() });
    view.refresh();
  };
  setOwned(base);
  hud = previewHud('volcano', { plot: 0, cash: 5000 });
  const rarity = (q.get('rarity') ?? 'epic') as import('@qztycoon/shared').Rarity;
  const def = DINOS.find((d) => d.rarity === rarity) ?? DINOS[0]!;
  const dwarfs = [new PlayerView('Tester', 0x44aaff, false), new PlayerView('Brokk', 0xff6b9e, false)];
  if (kind === 'stolen') for (const d of dwarfs) scene.add(d.root);
  const lay = plotLayout(0);
  dwarfs[0]!.setPose(lay.x - 3, 0, lay.z + 4, 0.8);
  dwarfs[1]!.setPose(lay.x + 5, 0, lay.z + 4, -2.2);
  followCam.colliders = [];
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  let t0 = -1;
  let n = 0;
  return {
    rigs: [],
    names: [],
    update: (dt, t, cam) => {
      for (const d of dwarfs) d.update(dt, 0, false);
      if (t0 < 0 || t - t0 > (kind === 'revive' ? 6 : 4.5)) {
        t0 = t;
        n++;
        if (kind === 'revive') {
          view.dinos.setDinos([], false);
          view.dinos.setDinos([{ id: def.id, copies: 1, power: 1 }], true);
          reviveFx(view, def.id);
        } else if (kind === 'buyfx') {
          setOwned(base);
          setOwned([...base, 'dropper_copper']);
          view.stations.onBought('dropper_copper');
          buyFx(view, 'dropper_copper');
        } else if (kind === 'firstdrop') {
          setOwned(base);
          setOwned([...base, 'dropper_copper']);
          view.stations.onBought('dropper_copper');
        } else {
          const a = dwarfs[0]!.root.position;
          const b = dwarfs[1]!.root.position;
          stolenFx({ x: a.x, y: a.y, z: a.z }, { x: b.x, y: b.y, z: b.z });
          moments.stars(a.x, 2.2, a.z, 2.2);
        }
      }
      void n;
      if (kind === 'stolen') {
        cam.position.set(lay.x + 1, 6, lay.z + 15);
        cam.lookAt(lay.x + 1, 1.8, lay.z + 4);
      } else {
        view.group.localToWorld(pos.set(kind === 'revive' ? 11 : -2, kind === 'revive' ? 6 : 8, kind === 'revive' ? -15 : -17));
        cam.position.copy(pos);
        view.group.localToWorld(look.set(kind === 'revive' ? 6 : -4, kind === 'revive' ? 1.2 : 1.6, kind === 'revive' ? -4 : 3));
        cam.lookAt(look);
      }
    },
  };
}

function createGrandForgePreview(q: URLSearchParams): Showcase {
  devPreview = true;
  applyRegion('volcano');
  const owned = UPGRADES.map((u) => u.id);
  const view = plotViews[0]!;
  plotOwner[0] = 'dev';
  plotOwned[0] = new Set(owned);
  myPlot = 0;
  myOwned = new Set(owned);
  myCash = 2_500_000_000;
  plotVault[0] = 1_200_000_000;
  myIslands = ['jungle', 'swamp'];
  view.setState({ index: 0, ownerId: 'dev', ownerName: 'Tester', ownerColor: 0x44aaff, reserved: false, owned, vault: 1_200_000_000, furnace: new Map() });
  view.stations.setIslands(myIslands);
  view.stations.setEmberItems(q.get('items') === '0' ? [] : ['ember_anvil', 'ember_bellows']);
  view.refresh();
  hud = previewHud('volcano', { plot: 0, cash: myCash, eg: { ...defaultEndgame(), hasForge: true, embers: 22, embersEarned: 31, emberItems: ['ember_anvil', 'ember_bellows'], income: incomeBreakdown(8800, [], 31, ['ember_anvil']) } });
  eg = hud.eg!;
  if (q.get('welcome') === '1') hud.eg = eg = { ...eg, welcome: welcomeBackText(3 * 3_600_000 + 12 * 60_000, 3 * 3_600_000 + 12 * 60_000, 12_400_000) };
  if (q.get('welcome') === '2') hud.eg = eg = { ...eg, welcome: welcomeBackText(9 * 3_600_000, 4 * 3_600_000, 41_000_000) };
  if (q.get('overlay') === '1') hud.eg = eg = { ...eg, reforged: { id: 1, ...reforgedOverlay(31, 62) }, big: { id: 2, text: 'The crater sealed! You made it out with your ore.' } };
  const wantReforge = q.get('reforge') === '1';
  if (wantReforge) {
    previewHover = view.stations.reforgeButton;
    const n = reforgeEstimate(myCash, plotVault[0]!, myOwned);
    hud.eg = { ...hud.eg!, confirm: n };
    eg = hud.eg;
  }
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  followCam.colliders = [];
  return {
    rigs: [],
    names: [],
    update: (_dt, t, cam) => {
      view.group.localToWorld(pos.set(8 + Math.sin(t * 0.2) * 2, 9, -23));
      cam.position.copy(pos);
      view.group.localToWorld(look.set(0, 3.2, -2.6));
      cam.lookAt(look);
    },
  };
}

/** ?preview=hats: a row of dwarfs wearing every hat (plain cap first), with name-tag badges on some. */
function createHatsPreview(): Showcase {
  devPreview = true;
  const g = previewGround();
  const side = { x: -g.out.z, z: g.out.x };
  const at = (u: number, v: number) => ({ x: g.x + side.x * u + g.out.x * v, z: g.z + side.z * u + g.out.z * v });
  const hats = ['', 'lava_helm', 'leaf_crown', 'mushroom_cap', 'golden_helm', 'ember_crown'];
  const badgeSets: Record<number, number[]> = { 2: [0x3ec46d], 4: [0xff6a1a, 0x3ec46d, 0xb86bff] };
  const face = Math.atan2(g.out.x, g.out.z);
  const dwarfs = hats.map((h, i) => {
    const d = new PlayerView(h ? h.replace('_', ' ') : 'plain cap', [0x44aaff, 0xee6644, 0x55cc77, 0xc977ff, 0xffc83d, 0xff7a3a][i]!, true);
    d.setPickaxe(2);
    d.setHat(h);
    d.setBadges(badgeSets[i] ?? []);
    scene.add(d.root);
    const p = at((i - 2.5) * 2.6, 0);
    d.setPose(p.x, 0, p.z, face + Math.sin(i) * 0.25);
    return d;
  });
  hud = previewHud('volcano');
  followCam.colliders = [];
  const closeUp = new URLSearchParams(location.search).get('view') === 'close';
  return {
    rigs: [],
    names: [],
    update: (dt, _t, cam) => {
      for (const d of dwarfs) d.update(dt, 0, false);
      const c = closeUp ? at(1.5, 5) : at(0, 9);
      cam.position.set(c.x, closeUp ? 2.6 : 2.4, c.z);
      const t = closeUp ? at(1.5, 0) : at(0, 0);
      cam.lookAt(t.x, closeUp ? 2.0 : 1.7, t.z);
    },
  };
}

/** ?panel=embers: the Ember shop open over a slow island orbit, with fake Embers and a few hats unlocked. */
function createEmberPanelPreview(): Showcase {
  devPreview = true;
  applyRegion('volcano');
  const found = [...speciesOfIsland('jungle')];
  hud = previewHud('volcano', { panel: 'embers', eg: { ...defaultEndgame(), hasForge: true, embers: 22, embersEarned: 31, emberItems: ['ember_bellows', 'golden_helm'], found, hat: 'leaf_crown', income: incomeBreakdown(8800, found, 31, ['ember_bellows']) } });
  eg = hud.eg!;
  panel = 'embers';
  let a = 0;
  return {
    rigs: [],
    names: [],
    update: (dt, _t, cam) => {
      a += dt * 0.1;
      cam.position.set(Math.sin(a) * 75, 38, Math.cos(a) * 75);
      cam.lookAt(0, 4, 0);
    },
  };
}

/**
 * Social previews with fake data (no server): ?preview=minimap&region=<id>, ?preview=invite,
 * ?preview=playercard, ?panel=party, ?panel=leaderboard.
 */
function fakeBoard(board: LeaderboardId, period: LeaderboardPeriod): LeaderboardMessage {
  const names = ['Thorin', 'Dvalin', 'Brokk', 'Sindri', 'Nori', 'Dori', 'Ori', 'Balin', 'Fili', 'Kili'];
  const base = board === 'richest' ? 9_000_000_000 : board === 'power' ? 400_000 : 260;
  const scale = period === 'week' ? 0.12 : 1;
  const rows: { rank: number; name: string; value: number }[] = [];
  for (let i = 0; i < 50; i++) {
    // Every few rows two players tie (they share a rank).
    const slot = i % 7 === 4 ? i - 1 : i;
    const value = Math.max(1, Math.round((base * scale) / (1 + slot * 0.35)));
    const prev = rows[i - 1];
    rows.push({ rank: prev && prev.value === value ? prev.rank : i + 1, name: `${names[i % names.length]}${i >= names.length ? ` ${Math.floor(i / names.length) + 1}` : ''}`, value });
  }
  return { board, period, week: '2026-W50', entries: rows, me: { rank: 73, name: 'Tester', value: Math.max(1, Math.round(rows[49]!.value * 0.6)) } };
}
function createSocialPreview(q: URLSearchParams): Showcase {
  devPreview = true;
  const preview = q.get('preview') ?? '';
  const regionParam = q.get('region') ?? 'volcano';
  const region = (isRegionId(regionParam) ? regionParam : 'volcano') as RegionId;
  applyRegion(region);
  const r = REGIONS[region];
  const cx = r.rect ? (r.rect.minX + r.rect.maxX) / 2 : r.circle ? r.circle.x : r.origin.x;
  const cz = r.rect ? r.rect.minZ + 30 : r.circle ? r.circle.z : r.origin.z;
  const spread = r.rect ? 12 : 22;
  previewPos.set(cx + spread * 0.3, 0, cz + (r.rect ? 0 : 8));
  previewRot = 0.8;
  const mk = (id: string, name: string, color: number, party: string, reg: string, hp: number): PlayerInfo => ({ id, name, color, party, region: reg, hp, maxHp: 100, ko: false, power: 12_400 + hp * 31 });
  const grouped = preview === 'minimap' || preview === 'playercard' ? 'p1' : '';
  const infos = [
    mk('me', 'Tester', 0xffd23f, preview === 'minimap' ? 'p1' : '', region, 100),
    mk('b', 'Brokk', 0x44aaff, grouped && preview === 'minimap' ? 'p1' : '', region, 72),
    mk('c', 'Dvalin', 0xff6b9e, preview === 'minimap' ? 'p1' : '', preview === 'minimap' ? 'jungle' : region, 35),
    mk('d', 'Sindri', 0x7be07b, '', region, 100),
  ];
  const frame: MinimapFrame = {
    region,
    eruptionOpen: region === 'crater',
    self: { x: previewPos.x, z: previewPos.z, rot: previewRot },
    myPlot: 0,
    members: [{ id: 'b', name: 'Brokk', color: 0x44aaff, x: cx - spread, z: cz + (r.rect ? 22 : -10) }],
  };
  previewSocial = { selfId: 'me', infos, frame, invites: preview === 'invite', card: preview === 'playercard' };
  for (const i of infos) combatOf.set(i.id, { region: i.region, hp: i.hp, maxHp: i.maxHp, ko: i.ko, squad: [], squadPower: 0, weapon: 'pickaxe', mount: '', party: i.party, power: i.power });
  const panelParam = q.get('panel');
  const wantPanel: Panel = panelParam === 'party' ? 'party' : panelParam === 'leaderboard' ? 'leaderboard' : 'none';
  hud = previewHud(region, { panel: wantPanel });
  panel = wantPanel;
  for (const b of LEADERBOARD_IDS) for (const p of LEADERBOARD_PERIODS) {
    const msg = fakeBoard(b, p);
    boardGate.reply(msg, performance.now() + 1e9);
  }
  // Fake dwarves standing around.
  const dwarves: PlayerView[] = [];
  const spots: [number, number, number][] = [[previewPos.x, previewPos.z, 0.8], [frame.members[0]!.x, frame.members[0]!.z, 2.2], [previewPos.x + 5, previewPos.z - 3, 4]];
  for (let i = 0; i < spots.length; i++) {
    const d = new PlayerView(i === 0 ? 'Tester' : i === 1 ? 'Brokk' : 'Sindri', [0xffd23f, 0x44aaff, 0x7be07b][i]!, i !== 0);
    d.setParty(i === 1 && preview === 'minimap');
    d.setPose(spots[i]![0], 0, spots[i]![1], spots[i]![2]);
    scene.add(d.root);
    dwarves.push(d);
  }
  return {
    rigs: [],
    names: [],
    update: (dt, _t, cam) => {
      for (const d of dwarves) d.update(dt, 0, false);
      const above = r.rect ? 46 : region === 'volcano' ? 36 : 30;
      cam.position.set(previewPos.x + 6, above, previewPos.z + (r.rect ? 26 : 30));
      cam.lookAt(previewPos.x, 1, previewPos.z);
    },
  };
}
// Saved settings (quality, volumes, camera speed) take effect from the first frame.
applySettings();
// Dev-only art review (no login or server needed). See dev/showcase.ts:
//   ?dinos=all|every|<body>  models   ?dinos=herd  a roaming plot   ?dinos=dex|lab|hud  the UI with fake data
let showcase: Showcase | null = null;
const phase6Mode = ((): string | null => {
  const sp = new URLSearchParams(location.search);
  const pv = sp.get('preview') ?? '';
  if (pv === 'music') return 'music';
  if (['loading', 'tutorial'].includes(pv) || (!pv && ['menu', 'settings', 'controls'].includes(sp.get('panel') ?? ''))) return 'p7';
  if (['crater', 'eruption', 'grandforge', 'hats', 'stress', 'revive', 'buyfx', 'firstdrop', 'stolen', 'barn', 'squadstyles'].includes(pv)) return pv;
  if (['minimap', 'invite', 'playercard'].includes(pv) || (!pv && ['party', 'leaderboard'].includes(sp.get('panel') ?? ''))) return 'social';
  return sp.get('panel') === 'embers' && !pv ? 'embers' : null;
})();
const devMode = import.meta.env.DEV
  ? (new URLSearchParams(location.search).get('dinos') ??
      phase6Mode ??
      (['jungle', 'swamp', 'volcano'].includes(new URLSearchParams(location.search).get('preview') ?? '') || new URLSearchParams(location.search).get('panel') === 'travel'
        ? 'surface'
        : new URLSearchParams(location.search).get('preview') === 'mine'
          ? 'mine'
          : ['weapons', 'ride'].includes(new URLSearchParams(location.search).get('preview') ?? '')
            ? (new URLSearchParams(location.search).get('preview') as string)
            : null))
  : null;
if (devMode === null && musicPreview) {
  // Production sound board: the world behind it is just a still camera, no login or server.
  showcase = { rigs: [], names: [], update: (_dt, _t, cam) => { cam.position.set(0, 40, 70); cam.lookAt(0, 0, 0); } };
  screen = { kind: 'hidden' };
  renderUi();
} else if (devMode !== null) {
  const q = new URLSearchParams(location.search);
  if (devMode === 'music') {
    showcase = { rigs: [], names: [], update: (_dt, _t, cam) => { cam.position.set(0, 40, 70); cam.lookAt(0, 0, 0); } };
  } else if (devMode === 'p7') {
    showcase = createSurfacePreview(q);
    const pv = q.get('preview') ?? '';
    if (pv === 'loading') loadingPreview = { frac: Number(q.get('frac') ?? 0.6), text: q.get('text') ?? 'Lighting the lava…', waking: q.get('waking') === '1' };
    else if (pv === 'tutorial') {
      const step = Math.max(0, Math.min(TUTORIAL_IDS.length - 1, Number(q.get('step') ?? 0)));
      const id = TUTORIAL_IDS[step]!;
      const fake: TutorialState = { ready: true, plot: 0, region: 'volcano', minedTotal: 12, minedStone: 12, carried: 0, vault: 0, cash: 0, owned: new Set(), fossilPieces: 0, dinoCount: 0, found: 0, squadSize: 0, power: 900, islands: ['volcano'] };
      tutorialPreviewStep = step;
      tutorialView = { step, id, text: tipText(id, fake), done: false, total: TUTORIAL_IDS.length, frac: id === 'power' ? 0.6 : null };
    } else gameMenu = q.get('panel') as MenuView;
  } else if (devMode === 'crater') {
    showcase = createCraterPreview(q);
  } else if (devMode === 'eruption') {
    showcase = createEruptionPreview(q);
  } else if (devMode === 'grandforge') {
    showcase = createGrandForgePreview(q);
  } else if (devMode === 'revive' || devMode === 'buyfx' || devMode === 'firstdrop' || devMode === 'stolen') {
    showcase = createMomentPreview(devMode, q);
  } else if (devMode === 'barn') {
    showcase = createBarnPreview(q);
  } else if (devMode === 'squadstyles') {
    showcase = createSquadStylesPreview(q);
  } else if (devMode === 'stress') {
    devPreview = true;
    applyRegion('volcano');
    hud = previewHud('volcano', { plot: -1 });
    showcase = createStress(scene, plotViews, fx, q.get('view') === 'plot' ? 'plot' : 'orbit');
  } else if (devMode === 'hats') {
    showcase = createHatsPreview();
  } else if (devMode === 'embers') {
    showcase = createEmberPanelPreview();
  } else if (devMode === 'social') {
    showcase = createSocialPreview(q);
  } else if (devMode === 'weapons') {
    showcase = createWeaponsPreview(q);
  } else if (devMode === 'ride') {
    showcase = createRidePreview(q);
  } else if (devMode === 'mine') {
    showcase = createMinePreview(q);
  } else if (devMode === 'surface') {
    showcase = createSurfacePreview(q);
  } else if (devMode === 'cave') {
    const portal = PORTALS[0]!;
    const len = Math.hypot(portal.x, portal.z);
    showcase = {
      rigs: [],
      names: [],
      update: (_dt, t, cam) => {
        const a = 0.5 + Math.sin(t * 0.3) * 0.2;
        cam.position.set(portal.x + (portal.x / len) * 13 + Math.cos(a) * 3, 6, portal.z + (portal.z / len) * 13 - 2);
        cam.lookAt(portal.x, 3, portal.z);
      },
    };
  } else if (devMode === 'shop') {
    const dx = DINO_SHOP_POS.x;
    const dz = DINO_SHOP_POS.z;
    const len = Math.hypot(dx, dz);
    showcase = {
      rigs: [],
      names: [],
      update: (_dt, _t, cam) => {
        cam.position.set(dx - (dx / len) * 13, 7, dz - (dz / len) * 13);
        cam.lookAt(dx, 2.2, dz);
      },
    };
  } else if (devMode === 'herd') {
    const view = plotViews[0]!;
    view.setState({ index: 0, ownerId: 'dev', ownerName: 'Tester', ownerColor: 0x44aaff, reserved: false, owned: (q.get('owned') ?? '').split(',').filter(Boolean), vault: 0, furnace: new Map() });
    plotOwner[0] = 'dev';
    const picks = DINOS.filter((_, i) => i % 13 === 0).slice(0, 22).map((d, i) => [d.id, 1 + (i % 10)] as [string, number]);
    view.dinos.setHerd(rankDinos(picks), false);
    const lay = plotLayout(0);
    showcase = {
      rigs: [],
      names: [],
      update: (_dt, _t, cam) => {
        cam.position.set(lay.x - Math.sin(lay.rotY) * 0 + 4, 20, lay.z + 22);
        cam.lookAt(lay.x, 0, lay.z);
      },
    };
  } else {
    showcase = createShowcase(scene, ['dex', 'lab', 'hud'].includes(devMode) ? new URLSearchParams('dinos=all') : q);
    if (['dex', 'lab', 'hud'].includes(devMode)) {
      const dinos: Record<string, number> = {};
      const fossils: Record<string, number> = {};
      DINOS.forEach((d, i) => {
        if (i % 7 === 0) dinos[d.id] = 1 + (i % 10);
        else if (i % 5 === 0) fossils[d.id] = 1 + (i % piecesNeeded(d.id));
      });
      hud = { status: 'connected', playerCount: 3, name: 'Tester', plot: 0, toasts: [], cash: 12345, carried: {}, mined: {}, capacity: 10, power: 8800, boneDust: 175, dinos, fossils, panel: devMode === 'dex' ? 'dex' : devMode === 'lab' ? 'lab' : 'none', combat: defaultCombat(), banner: devMode === 'hud' ? { id: 1, text: 'New dino! Stegosaurus · Legendary · +1,000 power', color: 0xf5a623 } : null, place: placeChip('volcano'), goal: nextGoal([], 8800), travel: [], weapons: defaultWeaponHud(), ride: { saddles: false, onSurface: true, mount: '' } };
      myDinos = dinos;
      myFossils = fossils;
    }
  }
  screen = { kind: 'hidden' };
  renderUi();
} else {
  renderUi();
  void resumeSession();
}
requestAnimationFrame(frame);
