import { SFX, isSfxId, type SfxId } from './sfx';
import { TRACKS, barSeconds, buildMusicBus, scheduleBar } from './music';
import { MIN_AUDIBLE, VoiceLimiter, busGains, spatial, type Listener, type Spatial } from './mix';
import { noiseBuffer } from './synth';
import type { TrackId } from './tracks';

export interface PlayOpts {
  /** World position of the sound (others' sounds are quieter with distance and panned). Omit for your own. */
  x?: number;
  z?: number;
  /** 0..1 extra volume. */
  vol?: number;
  /** Pitch multiplier (the sounds that take one). */
  pitch?: number;
  /** Seconds to wait before it starts. */
  delay?: number;
}

const CROSSFADE_S = 2;
const LOOKAHEAD_S = 0.7;

interface MusicLayer {
  id: TrackId;
  gain: GainNode;
  nextBar: number;
  nextTime: number;
  stopping: boolean;
}

/** The game's sound: effects and music synthesised with WebAudio, started on the first user gesture. */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicDuck!: GainNode;
  private musicBus!: { input: AudioNode; output: AudioNode };
  private musicMaster!: GainNode;
  private rumbleGain!: GainNode;
  private layers: MusicLayer[] = [];
  private timer = 0;
  private wantTrack: TrackId | '' = '';
  private readonly limiter = new VoiceLimiter(24);
  private readonly listener: Listener = { x: 0, z: 0, yaw: 0 };
  private readonly sp: Spatial = { gain: 0, pan: 0 };
  private vols = { master: 1, music: 0.4, sfx: 0.7, muted: false };
  private hidden = false;
  private rumbleLevel = 0;
  /** Counts per effect since the start (for tests and the dev hook). */
  readonly played: Partial<Record<SfxId, number>> = {};
  lastSfx: SfxId | '' = '';

  get started(): boolean {
    return this.ctx !== null;
  }
  get muted(): boolean {
    return this.vols.muted;
  }
  /** The track that is (or is about to be) playing; '' for none. */
  get track(): TrackId | '' {
    const live = this.layers.find((l) => !l.stopping);
    return live?.id ?? '';
  }
  get state(): string {
    return this.ctx?.state ?? 'none';
  }
  snapshot() {
    return {
      started: this.started,
      muted: this.vols.muted,
      music: this.track as string,
      volumes: { master: this.vols.master, music: this.vols.music, sfx: this.vols.sfx },
      state: this.state,
      last: this.lastSfx as string,
      played: { ...this.played },
    };
  }

  /** Create the audio graph. Call from a user gesture; safe to call again. */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 12;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicMaster = ctx.createGain();
    this.musicDuck = ctx.createGain();
    this.musicBus = buildMusicBus(ctx);
    this.musicBus.output.connect(this.musicDuck).connect(this.musicMaster).connect(this.master);
    // The low rumble while the crater is open: looped noise through a deep lowpass, wobbling slowly.
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 110;
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.37;
    const depth = ctx.createGain();
    depth.gain.value = 0.25;
    lfo.connect(depth).connect(this.rumbleGain.gain);
    src.connect(lp).connect(this.rumbleGain).connect(this.sfxBus);
    src.start();
    lfo.start();
    this.applyGains();
    document.addEventListener('visibilitychange', this.onVisibility);
    this.hidden = document.hidden;
    if (this.hidden) void ctx.suspend();
    this.timer = window.setInterval(() => this.tick(), 150);
    this.setTrack(this.wantTrack);
  }

  private onVisibility = (): void => {
    this.hidden = document.hidden;
    if (!this.ctx) return;
    if (this.hidden) void this.ctx.suspend();
    else void this.ctx.resume();
  };

  setVolumes(v: { master: number; music: number; sfx: number; muted: boolean }): void {
    this.vols = { ...v };
    this.applyGains();
  }

  private applyGains(): void {
    if (!this.ctx) return;
    const g = busGains(this.vols.master, this.vols.music, this.vols.sfx, this.vols.muted);
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(g.master, t, 0.03);
    this.musicMaster.gain.setTargetAtTime(g.music, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(g.sfx, t, 0.03);
  }

  /** Where the camera is, for the distance and pan of other players' sounds. */
  setListener(x: number, z: number, yaw: number): void {
    this.listener.x = x;
    this.listener.z = z;
    this.listener.yaw = yaw;
  }

  play(id: SfxId, opts: PlayOpts = {}): void {
    const ctx = this.ctx;
    if (!ctx || this.hidden || this.vols.muted || !isSfxId(id)) return;
    const def = SFX[id];
    let gain = opts.vol ?? 1;
    let pan = 0;
    if (opts.x !== undefined && opts.z !== undefined) {
      spatial(this.listener, opts.x, opts.z, this.sp);
      if (this.sp.gain < MIN_AUDIBLE) return;
      gain *= this.sp.gain;
      pan = this.sp.pan;
    }
    if (!this.limiter.request(id, performance.now(), (def.dur + (opts.delay ?? 0)) * 1000, def.gap, def.prio)) return;
    const out = ctx.createGain();
    out.gain.value = gain;
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      out.connect(p).connect(this.sfxBus);
    } else {
      out.connect(this.sfxBus);
    }
    def.play(ctx, out, ctx.currentTime + 0.005 + (opts.delay ?? 0), opts.pitch ?? 1);
    this.played[id] = (this.played[id] ?? 0) + 1;
    this.lastSfx = id;
    // Free the per-voice nodes once the sound is over.
    window.setTimeout(() => out.disconnect(), (def.dur + (opts.delay ?? 0) + 0.6) * 1000);
  }

  /** Crossfade to a track ('' fades the music out). */
  setTrack(id: TrackId | ''): void {
    this.wantTrack = id;
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.track === id) return;
    const now = ctx.currentTime;
    for (const l of this.layers) {
      if (l.stopping) continue;
      l.stopping = true;
      l.gain.gain.cancelScheduledValues(now);
      l.gain.gain.setValueAtTime(l.gain.gain.value, now);
      l.gain.gain.linearRampToValueAtTime(0, now + CROSSFADE_S);
      const dead = l;
      window.setTimeout(() => {
        dead.gain.disconnect();
        this.layers = this.layers.filter((x) => x !== dead);
      }, CROSSFADE_S * 1000 + 900);
    }
    if (!id) return;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + CROSSFADE_S);
    gain.connect(this.musicBus.input);
    // The same bar at the same wall-clock moment for everyone.
    const barLen = barSeconds(TRACKS[id]);
    const wall = Date.now() / 1000;
    const bar = Math.floor(wall / barLen) + 1;
    const nextTime = now + (bar * barLen - wall);
    this.layers.push({ id, gain, nextBar: bar, nextTime, stopping: false });
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || this.hidden) return;
    for (const l of this.layers) {
      if (l.stopping) continue;
      const len = barSeconds(TRACKS[l.id]);
      while (l.nextTime < ctx.currentTime + LOOKAHEAD_S) {
        scheduleBar(ctx, l.gain, l.id, l.nextBar, Math.max(l.nextTime, ctx.currentTime));
        l.nextBar++;
        l.nextTime += len;
      }
    }
  }

  /** Lower the music for a moment under a big sound (fanfare, horn). */
  duck(ms: number, to = 0.3): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const g = this.musicDuck.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(to, now, 0.06);
    g.setTargetAtTime(1, now + ms / 1000, 0.5);
  }

  /** The rumble while the crater is open (0 = off, 1 = loud). */
  setRumble(level: number): void {
    const l = Math.max(0, Math.min(1, level));
    if (Math.abs(l - this.rumbleLevel) < 0.01) return;
    this.rumbleLevel = l;
    if (this.ctx) this.rumbleGain.gain.setTargetAtTime(l * 0.9, this.ctx.currentTime, 0.4);
  }
}

export const audio = new AudioEngine();
