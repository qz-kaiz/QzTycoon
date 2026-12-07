import { hat, kick, noise, pluck, snare, tom, tone, bell } from './synth';
import { midiHz, mulberry32 } from './mix';
import type { TrackId } from './tracks';

/**
 * Procedural music. Each track writes one bar at a time into a destination node; the engine's
 * scheduler asks for the next bar a little before it is needed. A bar is seeded from the track and
 * its number, so every player hears the same tune at the same wall-clock moment. Everything is
 * soft: sines, triangles and low-passed saws, with no sound above about 6 kHz.
 */
export interface TrackDef {
  id: TrackId;
  bpm: number;
  /** Writes bar `bar` (16 sixteenth steps) starting at time `t`. */
  bar(ctx: BaseAudioContext, dest: AudioNode, bar: number, t: number, step: number, rng: () => number): void;
}

const hz = midiHz;
const pick = <T,>(rng: () => number, a: readonly T[]): T => a[Math.floor(rng() * a.length) % a.length]!;

/** A held chord pad: a few detuned triangles through a lowpass. */
function pad(ctx: BaseAudioContext, dest: AudioNode, t: number, notes: number[], dur: number, gain: number, lp = 1400): void {
  for (const m of notes) {
    tone(ctx, dest, { t, freq: hz(m), dur, gain, type: 'triangle', attack: dur * 0.3, lp, detune: -6 });
    tone(ctx, dest, { t, freq: hz(m), dur, gain: gain * 0.7, type: 'sine', attack: dur * 0.3, detune: 7 });
  }
}

/** A melody walker: moves up or down the scale a step or two at a time. */
function walker(scale: readonly number[], start: number) {
  let i = start;
  return (rng: () => number): number => {
    const r = rng();
    i += r < 0.3 ? -1 : r < 0.6 ? 1 : r < 0.75 ? 2 : r < 0.9 ? -2 : 0;
    i = Math.max(0, Math.min(scale.length * 2 - 1, i));
    return scale[i % scale.length]! + 12 * Math.floor(i / scale.length);
  };
}

// ---- Volcano Island: warm, mid-tempo, drums, bass, pentatonic lead (A minor pentatonic) ----
const VOLCANO_ROOTS = [45, 41, 48, 43];
const VOLCANO_CHORDS = [
  [57, 60, 64],
  [53, 57, 60],
  [60, 64, 67],
  [55, 59, 62],
];
const volcanoWalk = walker([0, 3, 5, 7, 10], 4);
const volcano: TrackDef = {
  id: 'volcano',
  bpm: 100,
  bar(ctx, d, bar, t, s, rng) {
    const b = bar % 4;
    const root = VOLCANO_ROOTS[b]!;
    pad(ctx, d, t, VOLCANO_CHORDS[b]!, s * 16, 0.05);
    // Bass: round triangle with a little octave jump.
    for (const st of [0, 3, 6, 8, 11, 14]) {
      if (st !== 0 && rng() < 0.2) continue;
      tone(ctx, d, { t: t + st * s, freq: hz(root + (st === 6 || st === 14 ? 12 : 0)), dur: s * 2.4, gain: 0.22, type: 'triangle', attack: 0.01 });
    }
    // Drums: kick, soft snare, shaker.
    for (const st of [0, 8]) kick(ctx, d, t + st * s, 0.4);
    if (rng() < 0.5) kick(ctx, d, t + 10 * s, 0.25);
    for (const st of [4, 12]) snare(ctx, d, t + st * s, 0.12);
    for (let st = 0; st < 16; st += 2) hat(ctx, d, t + st * s, st % 4 === 2 ? 0.05 : 0.03);
    // Lead: sparse pentatonic phrases; every fourth bar rests.
    if (bar % 4 === 3 && bar % 8 !== 7) return;
    for (const st of [0, 2, 3, 6, 8, 10, 11, 14]) {
      if (rng() < 0.45) continue;
      const m = 57 + 12 + volcanoWalk(rng);
      tone(ctx, d, { t: t + st * s, freq: hz(m), dur: s * pick(rng, [1.5, 2, 3]), gain: 0.1, type: 'triangle', attack: 0.01, lp: 2400 });
    }
  },
};

// ---- Jungle Isle: marimba and kalimba plucks, light hand percussion (C major pentatonic) ----
const JUNGLE_ROOTS = [48, 45, 41, 43];
const JUNGLE_SCALE = [0, 2, 4, 7, 9] as const;
const jungleWalk = walker(JUNGLE_SCALE, 3);
const jungle: TrackDef = {
  id: 'jungle',
  bpm: 112,
  bar(ctx, d, bar, t, s, rng) {
    const b = bar % 4;
    const root = JUNGLE_ROOTS[b]!;
    pad(ctx, d, t, [root + 12, root + 16, root + 19], s * 16, 0.03, 1100);
    // Marimba bass pattern.
    for (const st of [0, 3, 6, 10, 12]) tone(ctx, d, { t: t + st * s, freq: hz(root + (st === 6 ? 7 : 0)), dur: s * 2, gain: 0.2, type: 'triangle', attack: 0.004, lp: 900 });
    // Kalimba melody.
    for (let st = 0; st < 16; st++) {
      if (st % 2 === 1 && rng() < 0.55) continue;
      if (st % 2 === 0 && rng() < 0.3) continue;
      pluck(ctx, d, t + st * s, hz(72 + jungleWalk(rng) - 12), 0.13, 0.55);
    }
    // Hand percussion: shaker, a soft conga, wood block.
    for (let st = 0; st < 16; st += 2) hat(ctx, d, t + st * s, 0.035, 0.04, 4800);
    for (const st of [4, 7, 12, 14]) {
      if (rng() < 0.2) continue;
      tone(ctx, d, { t: t + st * s, freq: st === 7 || st === 14 ? 260 : 190, slideTo: st === 7 || st === 14 ? 200 : 140, dur: 0.12, gain: 0.14, attack: 0.002 });
    }
    if (bar % 2 === 1) tone(ctx, d, { t: t + 10 * s, freq: 900, dur: 0.05, gain: 0.06, type: 'triangle', attack: 0.001 });
  },
};

// ---- Swamp Isle: slow, murky pads, soft plucks, wisps (A phrygian-ish) ----
const SWAMP_CHORDS = [
  [45, 52, 57, 60],
  [43, 50, 55, 58],
  [41, 48, 53, 57],
  [43, 50, 55, 59],
];
const SWAMP_SCALE = [0, 1, 3, 7, 8] as const;
const swampWalk = walker(SWAMP_SCALE, 3);
const swamp: TrackDef = {
  id: 'swamp',
  bpm: 62,
  bar(ctx, d, bar, t, s, rng) {
    const b = bar % 4;
    pad(ctx, d, t, SWAMP_CHORDS[b]!, s * 16.5, 0.06, 900);
    tone(ctx, d, { t, freq: hz(SWAMP_CHORDS[b]![0]! - 12), dur: s * 15, gain: 0.2, type: 'sine', attack: 1.0 });
    // Soft plucks, sparse.
    for (const st of [0, 4, 6, 8, 12, 14]) {
      if (rng() < 0.55) continue;
      pluck(ctx, d, t + st * s, hz(57 + swampWalk(rng)), 0.12, 1.3);
    }
    // Bubbles and glowing wisps: tiny rising sines.
    if (rng() < 0.6) {
      const at = t + Math.floor(rng() * 14) * s;
      tone(ctx, d, { t: at, freq: 220, slideTo: 520, dur: 0.18, gain: 0.07, attack: 0.01 });
    }
    if (rng() < 0.5) bell(ctx, d, t + Math.floor(rng() * 16) * s, hz(81 + pick(rng, [0, 3, 7])), 0.04, 1.6);
    // A distant soft thump every other bar.
    if (bar % 2 === 0) kick(ctx, d, t, 0.18, 90, 40, 0.4);
    if (bar % 4 === 2) hat(ctx, d, t + 8 * s, 0.03, 0.2, 3000);
  },
};

// ---- Mines: a dark drone with sparse percussion, coloured per island ----
interface MineColor {
  root: number;
  scale: readonly number[];
  pingGain: number;
  /** 0 = metallic pings, 1 = wooden hollow plinks, 2 = watery bloops. */
  voice: 0 | 1 | 2;
  bpm: number;
}
function mine(id: TrackId, c: MineColor): TrackDef {
  return {
    id,
    bpm: c.bpm,
    bar(ctx, d, bar, t, s, rng) {
      const len = s * 16;
      // The drone: two soft saws a fifth apart, deep and slow, with a hollow sine above.
      tone(ctx, d, { t, freq: hz(c.root - 12), dur: len * 1.05, gain: 0.12, type: 'sawtooth', lp: 260, attack: len * 0.4, detune: -5 });
      tone(ctx, d, { t, freq: hz(c.root - 12 + 7), dur: len * 1.05, gain: 0.07, type: 'sawtooth', lp: 240, attack: len * 0.4, detune: 6 });
      tone(ctx, d, { t, freq: hz(c.root), dur: len * 1.05, gain: 0.07, type: 'sine', attack: len * 0.5 });
      // Sparse percussion: a far-off tom and an occasional ping.
      if (bar % 2 === 0) tom(ctx, d, t, 70, 0.22);
      if (bar % 4 === 3 && rng() < 0.7) tom(ctx, d, t + 10 * s, 85, 0.14);
      for (const st of [2, 5, 9, 13]) {
        if (rng() < 0.7) continue;
        const f = hz(c.root + 12 + pick(rng, c.scale));
        const at = t + st * s;
        if (c.voice === 0) tone(ctx, d, { t: at, freq: f * 2, dur: 1.6, gain: c.pingGain, attack: 0.002 });
        else if (c.voice === 1) pluck(ctx, d, at, f, c.pingGain * 1.4, 0.45);
        else tone(ctx, d, { t: at, freq: f * 0.7, slideTo: f * 1.3, dur: 0.22, gain: c.pingGain * 1.2, attack: 0.01 });
      }
      if (c.voice === 0 && bar % 4 === 1) noise(ctx, d, { t: t + 6 * s, dur: 0.8, gain: 0.04, filter: 'bandpass', freq: 600, freqTo: 300, q: 2, attack: 0.3 });
    },
  };
}
const volcanoMine = mine('volcano_mine', { root: 38, scale: [0, 1, 5, 7], pingGain: 0.05, voice: 0, bpm: 72 });
const jungleMine = mine('jungle_mine', { root: 40, scale: [0, 3, 5, 7, 10], pingGain: 0.07, voice: 1, bpm: 78 });
const swampMine = mine('swamp_mine', { root: 36, scale: [0, 2, 3, 7], pingGain: 0.08, voice: 2, bpm: 66 });

// ---- Crater Depths during an eruption: tense, faster percussion (D minor) ----
const craterRoots = [38, 38, 41, 37];
const crater: TrackDef = {
  id: 'crater',
  bpm: 144,
  bar(ctx, d, bar, t, s, rng) {
    const root = craterRoots[bar % 4]!;
    // A driving eighth-note bass.
    for (let st = 0; st < 16; st += 2) tone(ctx, d, { t: t + st * s, freq: hz(root + (st % 8 === 6 ? 7 : 0)), dur: s * 1.7, gain: 0.18, type: 'sawtooth', lp: 380, attack: 0.005 });
    // Percussion: kick on every beat, snare on 2 and 4, rolling toms.
    for (let st = 0; st < 16; st += 4) kick(ctx, d, t + st * s, 0.45, 140, 40, 0.2);
    for (const st of [4, 12]) snare(ctx, d, t + st * s, 0.2);
    for (const st of [13, 14, 15]) if (bar % 2 === 1) tom(ctx, d, t + st * s, 120 - (st - 13) * 14, 0.2);
    for (let st = 1; st < 16; st += 2) if (rng() < 0.7) hat(ctx, d, t + st * s, 0.045, 0.04, 5000);
    // Tension: a held minor second that swells, and a few rising stabs.
    tone(ctx, d, { t, freq: hz(root + 24), dur: s * 16, gain: 0.05, type: 'sawtooth', lp: 1300, attack: s * 8 });
    tone(ctx, d, { t, freq: hz(root + 25), dur: s * 16, gain: 0.04, type: 'sawtooth', lp: 1300, attack: s * 8 });
    if (bar % 2 === 0) for (const [i, st] of [0, 3, 6].entries()) tone(ctx, d, { t: t + st * s, freq: hz(root + 36 + i * 1), dur: s * 1.5, gain: 0.07, type: 'triangle', lp: 2200, attack: 0.005 });
  },
};

export const TRACKS: Record<TrackId, TrackDef> = {
  volcano,
  jungle,
  swamp,
  volcano_mine: volcanoMine,
  jungle_mine: jungleMine,
  swamp_mine: swampMine,
  crater,
};

export function barSeconds(def: TrackDef): number {
  return (60 / def.bpm) * 4;
}

/** A stable seed for a track and a bar number. */
export function barSeed(id: TrackId, bar: number): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h ^ Math.imul(bar, 2654435761)) >>> 0;
}

export function scheduleBar(ctx: BaseAudioContext, dest: AudioNode, id: TrackId, bar: number, t: number): void {
  const def = TRACKS[id];
  def.bar(ctx, dest, bar, t, 60 / def.bpm / 4, mulberry32(barSeed(id, bar)));
}

/**
 * The music bus: a soft echo and a lowpass that keeps everything warm. Returns the node to feed
 * and the node to connect onward. The same chain is used live and in the offline render.
 */
export function buildMusicBus(ctx: BaseAudioContext): { input: AudioNode; output: AudioNode } {
  const input = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  wet.gain.value = 0.28;
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.36;
  const fb = ctx.createGain();
  fb.gain.value = 0.32;
  const dlp = ctx.createBiquadFilter();
  dlp.type = 'lowpass';
  dlp.frequency.value = 1800;
  const out = ctx.createBiquadFilter();
  out.type = 'lowpass';
  out.frequency.value = 5500;
  out.Q.value = 0.5;
  input.connect(dry).connect(out);
  input.connect(delay);
  delay.connect(dlp).connect(fb).connect(delay);
  dlp.connect(wet).connect(out);
  return { input, output: out };
}

/** Render a track offline (no speakers needed) and measure it. Used by the sound board and the headless check. */
export async function renderTrackCheck(id: TrackId, seconds = 24, sampleRate = 22050): Promise<{ id: TrackId; seconds: number; peak: number; rms: number; clipped: number; lastQuarterRms: number }> {
  const ctx = new OfflineAudioContext(1, Math.floor(seconds * sampleRate), sampleRate);
  const bus = buildMusicBus(ctx);
  const master = ctx.createGain();
  master.gain.value = 1;
  bus.output.connect(master).connect(ctx.destination);
  const def = TRACKS[id];
  const barLen = barSeconds(def);
  for (let bar = 0, t = 0; t < seconds; bar++, t += barLen) scheduleBar(ctx, bus.input, id, bar, t);
  const buf = await ctx.startRendering();
  const data = buf.getChannelData(0);
  let peak = 0;
  let sum = 0;
  let clipped = 0;
  let qsum = 0;
  const q0 = Math.floor(data.length * 0.75);
  for (let i = 0; i < data.length; i++) {
    const v = Math.abs(data[i]!);
    if (v > peak) peak = v;
    if (v >= 0.999) clipped++;
    sum += v * v;
    if (i >= q0) qsum += v * v;
  }
  return { id, seconds, peak, rms: Math.sqrt(sum / data.length), clipped, lastQuarterRms: Math.sqrt(qsum / (data.length - q0)) };
}
