/** Pure sound maths: volumes, distance and panning, voice and rate limiting. No WebAudio in here. */

/** Slider (0..1) to linear gain. A squared curve feels even to the ear. */
export function sliderGain(v: number): number {
  const c = Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
  return c * c;
}

export interface VolumeMix {
  master: number;
  music: number;
  sfx: number;
}

/** The gains to set on the buses. Muting silences both. */
export function busGains(master: number, music: number, sfx: number, muted: boolean): { master: number; music: number; sfx: number } {
  if (muted) return { master: 0, music: 0, sfx: 0 };
  return { master: sliderGain(master), music: sliderGain(music), sfx: sliderGain(sfx) };
}

/** Sounds from other players and mobs are heard up to this far away (blocks). */
export const HEAR_RANGE = 40;
/** Inside this distance a sound is at full volume. */
export const HEAR_NEAR = 5;
/** The quietest a world sound gets before it is skipped. */
export const MIN_AUDIBLE = 0.02;
/** Other players' sounds are never louder than this share of your own. */
export const WORLD_SHARE = 0.7;

export interface Listener {
  x: number;
  z: number;
  /** Camera yaw (the camera looks toward (-sin yaw, -cos yaw)). */
  yaw: number;
}

export interface Spatial {
  gain: number;
  /** -1 (left) .. 1 (right). */
  pan: number;
}

/** Distance gain and left/right pan of a sound at (x, z) as heard from the camera. */
export function spatial(l: Listener, x: number, z: number, out: Spatial = { gain: 0, pan: 0 }): Spatial {
  const dx = x - l.x;
  const dz = z - l.z;
  const d = Math.hypot(dx, dz);
  if (d >= HEAR_RANGE) {
    out.gain = 0;
    out.pan = 0;
    return out;
  }
  const k = d <= HEAR_NEAR ? 1 : 1 - (d - HEAR_NEAR) / (HEAR_RANGE - HEAR_NEAR);
  out.gain = k * k * WORLD_SHARE;
  // The camera's right vector is (cos yaw, -sin yaw).
  const right = (dx * Math.cos(l.yaw) - dz * Math.sin(l.yaw)) / Math.max(d, HEAR_NEAR);
  out.pan = Math.max(-0.9, Math.min(0.9, right));
  return out;
}

/** Pitch multiplier for a pickaxe hit by ore tier (1 = softest ore). Each tier is about a whole tone higher. */
export function tierPitch(tier: number): number {
  const t = Math.max(1, Math.min(8, Math.floor(tier)));
  return Math.pow(2, ((t - 1) * 2) / 12);
}

/**
 * Caps the number of voices playing at once and the rate of repeats of one sound, so a busy mine
 * doesn't turn into noise. A louder (higher priority) sound may squeeze in over the cap.
 */
export class VoiceLimiter {
  private readonly voices: { end: number; prio: number }[] = [];
  private readonly lastAt = new Map<string, number>();

  constructor(readonly maxVoices = 24) {}

  get active(): number {
    return this.voices.length;
  }

  /** Ask to start a sound now (ms clock). `minGapMs` is the shortest time between two of the same id. */
  request(id: string, now: number, durationMs: number, minGapMs: number, priority = 1): boolean {
    const last = this.lastAt.get(id);
    if (last !== undefined && now - last < minGapMs) return false;
    for (let i = this.voices.length - 1; i >= 0; i--) if (this.voices[i]!.end <= now) this.voices.splice(i, 1);
    if (this.voices.length >= this.maxVoices) {
      let lowest = Infinity;
      let at = -1;
      for (let i = 0; i < this.voices.length; i++) {
        if (this.voices[i]!.prio < lowest) {
          lowest = this.voices[i]!.prio;
          at = i;
        }
      }
      if (priority <= lowest) return false;
      this.voices.splice(at, 1);
    }
    this.voices.push({ end: now + durationMs, prio: priority });
    this.lastAt.set(id, now);
    return true;
  }

  clear(): void {
    this.voices.length = 0;
    this.lastAt.clear();
  }
}

/** Seeded random numbers (the same sequence for everyone). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** MIDI note to Hz. */
export function midiHz(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12);
}
