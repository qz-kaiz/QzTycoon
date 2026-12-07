/** Player settings: volumes, graphics quality, camera sensitivity, FPS counter, tutorial tips. Saved in localStorage. */

export const SETTINGS_KEY = 'dwarfland.settings';

export type Quality = 'low' | 'medium' | 'high';
export const QUALITIES: readonly Quality[] = ['low', 'medium', 'high'];

export interface Settings {
  /** 0..1 each. */
  master: number;
  music: number;
  sfx: number;
  muted: boolean;
  quality: Quality;
  /** Camera drag sensitivity multiplier. */
  camSens: number;
  showFps: boolean;
  hideTips: boolean;
  /** No camera shake (eruption rumble, hits, explosions). */
  reduceShake: boolean;
}

export const CAM_SENS_MIN = 0.4;
export const CAM_SENS_MAX = 2.5;

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  master: 1,
  music: 0.4,
  sfx: 0.7,
  muted: false,
  quality: 'high',
  camSens: 1,
  showFps: false,
  hideTips: false,
  reduceShake: false,
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback;
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

/** Fix up anything that came out of storage: unknown or bad fields fall back to the defaults. */
export function sanitizeSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ...d };
  const r = raw as Record<string, unknown>;
  return {
    master: num(r.master, 0, 1, d.master),
    music: num(r.music, 0, 1, d.music),
    sfx: num(r.sfx, 0, 1, d.sfx),
    muted: bool(r.muted, d.muted),
    quality: QUALITIES.includes(r.quality as Quality) ? (r.quality as Quality) : d.quality,
    camSens: num(r.camSens, CAM_SENS_MIN, CAM_SENS_MAX, d.camSens),
    showFps: bool(r.showFps, d.showFps),
    hideTips: bool(r.hideTips, d.hideTips),
    reduceShake: bool(r.reduceShake, d.reduceShake),
  };
}

interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

export function loadSettings(storage: StorageLike | null = safeStorage()): Settings {
  try {
    const text = storage?.getItem(SETTINGS_KEY);
    return sanitizeSettings(text ? JSON.parse(text) : null);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings, storage: StorageLike | null = safeStorage()): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked: settings still apply this session */
  }
}

function safeStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export interface QualityParams {
  /** Highest device pixel ratio the renderer uses. */
  pixelRatioCap: number;
  shadows: 'off' | 'on' | 'big';
  shadowMapSize: number;
  /** Multiplier on particle bursts and lava rain (0..1). */
  density: number;
  /** Distance (blocks) beyond which a plot's animated machine parts are not drawn or updated. */
  plotLiveDist: number;
  /** Beyond this distance dinos are drawn as one frozen mesh instead of a posed rig. */
  dinoDetailDist: number;
  /** Same for dwarfs. */
  dwarfDetailDist: number;
  /** Half-width (blocks) of the area around you that casts and receives shadows. */
  shadowRange: number;
}

export function qualityParams(q: Quality): QualityParams {
  switch (q) {
    case 'low':
      return { pixelRatioCap: 1, shadows: 'off', shadowMapSize: 1024, density: 0.35, plotLiveDist: 28, dinoDetailDist: 12, dwarfDetailDist: 20, shadowRange: 24 };
    case 'medium':
      return { pixelRatioCap: 1.5, shadows: 'on', shadowMapSize: 2048, density: 0.7, plotLiveDist: 40, dinoDetailDist: 20, dwarfDetailDist: 30, shadowRange: 34 };
    default:
      return { pixelRatioCap: 2, shadows: 'big', shadowMapSize: 4096, density: 1, plotLiveDist: 75, dinoDetailDist: 45, dwarfDetailDist: 55, shadowRange: 54 };
  }
}

/** Scale a particle count by the effects density (never below 1 for a non-empty burst). */
export function scaledCount(n: number, density: number): number {
  if (n <= 0) return 0;
  return Math.max(1, Math.round(n * density));
}

/** The renderer's pixel ratio: the device's, capped by the quality setting. */
export function pixelRatioFor(q: Quality, devicePixelRatio: number): number {
  return Math.min(devicePixelRatio || 1, qualityParams(q).pixelRatioCap);
}
