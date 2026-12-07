/** Tiny WebAudio synthesis helpers shared by the sound effects and the music. They take any BaseAudioContext, so the same code renders offline for tests. */

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

/** Two seconds of white noise, shared per context. */
export function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseBuffers.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
    const d = b.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < d.length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      d[i] = (s / 4294967296) * 2 - 1;
    }
    noiseBuffers.set(ctx, b);
  }
  return b;
}

export interface ToneOpts {
  t: number;
  freq: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
  attack?: number;
  /** Glide to this frequency over the note. */
  slideTo?: number;
  /** Lowpass cutoff (Hz); omit for none. */
  lp?: number;
  detune?: number;
}

/** One note: an oscillator through an attack/decay envelope (and an optional lowpass). */
export function tone(ctx: BaseAudioContext, dest: AudioNode, o: ToneOpts): void {
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, o.t);
  if (o.slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.slideTo), o.t + o.dur);
  if (o.detune) osc.detune.value = o.detune;
  const g = ctx.createGain();
  const peak = o.gain ?? 0.3;
  const attack = Math.min(o.attack ?? 0.005, o.dur * 0.5);
  g.gain.setValueAtTime(0.0001, o.t);
  g.gain.linearRampToValueAtTime(peak, o.t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
  let out: AudioNode = osc;
  if (o.lp) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.lp;
    osc.connect(f);
    out = f;
  }
  out.connect(g).connect(dest);
  osc.start(o.t);
  osc.stop(o.t + o.dur + 0.03);
}

export interface NoiseOpts {
  t: number;
  dur: number;
  gain?: number;
  filter?: BiquadFilterType;
  freq?: number;
  /** Sweep the filter to this frequency over the sound. */
  freqTo?: number;
  q?: number;
  attack?: number;
}

/** A burst of filtered noise (thumps, whooshes, snares, shakers). */
export function noise(ctx: BaseAudioContext, dest: AudioNode, o: NoiseOpts): void {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = o.filter ?? 'lowpass';
  f.frequency.setValueAtTime(o.freq ?? 1000, o.t);
  if (o.freqTo !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqTo), o.t + o.dur);
  f.Q.value = o.q ?? 0.8;
  const g = ctx.createGain();
  const attack = Math.min(o.attack ?? 0.003, o.dur * 0.5);
  g.gain.setValueAtTime(0.0001, o.t);
  g.gain.linearRampToValueAtTime(o.gain ?? 0.3, o.t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
  src.connect(f).connect(g).connect(dest);
  src.start(o.t, Math.random() * 1.5);
  src.stop(o.t + o.dur + 0.03);
}

/** A soft kick drum: a sine that drops in pitch. */
export function kick(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.5, from = 130, to = 42, dur = 0.22): void {
  tone(ctx, dest, { t, freq: from, slideTo: to, dur, gain, attack: 0.002 });
}

/** A soft snare: filtered noise plus a short body tone. */
export function snare(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.22): void {
  noise(ctx, dest, { t, dur: 0.14, gain, filter: 'bandpass', freq: 1800, q: 0.7 });
  tone(ctx, dest, { t, freq: 200, slideTo: 130, dur: 0.09, gain: gain * 0.6, type: 'triangle' });
}

/** A soft hat or shaker: band-passed noise, nothing above ~7 kHz. */
export function hat(ctx: BaseAudioContext, dest: AudioNode, t: number, gain = 0.08, dur = 0.05, freq = 5500): void {
  noise(ctx, dest, { t, dur, gain, filter: 'bandpass', freq, q: 1.2 });
}

/** A round tom. */
export function tom(ctx: BaseAudioContext, dest: AudioNode, t: number, freq = 110, gain = 0.3): void {
  tone(ctx, dest, { t, freq: freq * 1.5, slideTo: freq, dur: 0.28, gain, type: 'sine', attack: 0.002 });
  noise(ctx, dest, { t, dur: 0.05, gain: gain * 0.25, filter: 'lowpass', freq: 800 });
}

/** A plucked kalimba/marimba note: a sine with a quick second partial. */
export function pluck(ctx: BaseAudioContext, dest: AudioNode, t: number, freq: number, gain = 0.2, dur = 0.7): void {
  tone(ctx, dest, { t, freq, dur, gain, attack: 0.003 });
  tone(ctx, dest, { t, freq: freq * 4, dur: dur * 0.25, gain: gain * 0.25, attack: 0.002 });
}

/** A soft bell blip (coins, pings). */
export function bell(ctx: BaseAudioContext, dest: AudioNode, t: number, freq: number, gain = 0.2, dur = 0.5): void {
  tone(ctx, dest, { t, freq, dur, gain, attack: 0.002 });
  tone(ctx, dest, { t, freq: freq * 2.01, dur: dur * 0.6, gain: gain * 0.4, attack: 0.002 });
  tone(ctx, dest, { t, freq: freq * 3.99, dur: dur * 0.25, gain: gain * 0.15, attack: 0.002 });
}
