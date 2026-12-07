import { bell, kick, noise, pluck, snare, tone, tom } from './synth';
import { midiHz } from './mix';

/** Every synthesised sound effect. Each is a function that schedules its notes at time `t` into `dest`. */
export const SFX_IDS = [
  'pick_hit',
  'rock_break',
  'ore_pickup',
  'pack_full',
  'deposit',
  'coins',
  'coins_auto',
  'buy',
  'no_money',
  'fossil',
  'revive',
  'dino_gain',
  'tame',
  'hit_land',
  'hit_heavy',
  'hit_taken',
  'ko',
  'respawn',
  'steal_lose',
  'steal_win',
  'bomb_throw',
  'bomb_boom',
  'portal',
  'boat',
  'horn',
  'lava_drop',
  'ui_open',
  'ui_close',
  'ui_click',
  'invite',
  'chat',
] as const;
export type SfxId = (typeof SFX_IDS)[number];

export interface SfxDef {
  label: string;
  /** Seconds the sound lasts (for voice counting). */
  dur: number;
  /** Shortest time between two of the same sound, in ms. */
  gap: number;
  /** Higher plays over the voice cap. */
  prio: number;
  play(ctx: BaseAudioContext, dest: AudioNode, t: number, pitch: number): void;
}

const n = (m: number) => midiHz(m);

export const SFX: Record<SfxId, SfxDef> = {
  pick_hit: {
    label: 'Pickaxe hit (pitch rises with ore tier)',
    dur: 0.2,
    gap: 70,
    prio: 1,
    play: (c, d, t, p) => {
      noise(c, d, { t, dur: 0.05, gain: 0.3, filter: 'bandpass', freq: 2200 * p, q: 1.5 });
      tone(c, d, { t, freq: 300 * p, slideTo: 150 * p, dur: 0.14, gain: 0.28, type: 'triangle' });
      tone(c, d, { t, freq: 1200 * p, dur: 0.05, gain: 0.08, attack: 0.001 });
    },
  },
  rock_break: {
    label: 'Rock breaks',
    dur: 0.5,
    gap: 120,
    prio: 2,
    play: (c, d, t) => {
      noise(c, d, { t, dur: 0.4, gain: 0.5, filter: 'lowpass', freq: 1400, freqTo: 180 });
      tone(c, d, { t, freq: 110, slideTo: 50, dur: 0.25, gain: 0.35, attack: 0.002 });
      for (let i = 0; i < 3; i++) tone(c, d, { t: t + 0.05 + i * 0.06, freq: 500 - i * 120, dur: 0.07, gain: 0.1, type: 'triangle' });
    },
  },
  ore_pickup: {
    label: 'Ore picked up',
    dur: 0.25,
    gap: 60,
    prio: 1,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 660, dur: 0.1, gain: 0.22, attack: 0.003 });
      tone(c, d, { t: t + 0.06, freq: 990, dur: 0.14, gain: 0.22, attack: 0.003 });
    },
  },
  pack_full: {
    label: 'Backpack full',
    dur: 0.45,
    gap: 600,
    prio: 3,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 330, dur: 0.18, gain: 0.3, type: 'triangle' });
      tone(c, d, { t: t + 0.16, freq: 247, dur: 0.26, gain: 0.3, type: 'triangle' });
    },
  },
  deposit: {
    label: 'Ore into the furnace',
    dur: 0.8,
    gap: 200,
    prio: 3,
    play: (c, d, t) => {
      noise(c, d, { t, dur: 0.5, gain: 0.3, filter: 'bandpass', freq: 400, freqTo: 1600, q: 0.9 });
      tone(c, d, { t, freq: 120, slideTo: 60, dur: 0.3, gain: 0.4 });
      noise(c, d, { t: t + 0.3, dur: 0.45, gain: 0.14, filter: 'bandpass', freq: 3000, q: 0.6 });
    },
  },
  coins: {
    label: 'Vault collected (coins)',
    dur: 0.8,
    gap: 150,
    prio: 3,
    play: (c, d, t) => {
      [84, 88, 91, 96, 100].forEach((m, i) => bell(c, d, t + i * 0.06, n(m - 12), 0.16, 0.4));
    },
  },
  coins_auto: {
    label: 'Auto-collect (small coins)',
    dur: 0.3,
    gap: 400,
    prio: 1,
    play: (c, d, t) => {
      bell(c, d, t, n(88), 0.1, 0.25);
      bell(c, d, t + 0.07, n(95), 0.08, 0.25);
    },
  },
  buy: {
    label: 'Bought an upgrade',
    dur: 0.7,
    gap: 150,
    prio: 3,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 220, slideTo: 90, dur: 0.1, gain: 0.3 });
      [72, 76, 79, 84].forEach((m, i) => bell(c, d, t + 0.05 + i * 0.07, n(m), 0.18, 0.45));
      noise(c, d, { t: t + 0.05, dur: 0.12, gain: 0.1, filter: 'bandpass', freq: 3500, q: 1 });
    },
  },
  no_money: {
    label: "Can't afford (soft buzz)",
    dur: 0.4,
    gap: 300,
    prio: 2,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 120, dur: 0.14, gain: 0.25, type: 'sawtooth', lp: 500 });
      tone(c, d, { t: t + 0.17, freq: 100, dur: 0.18, gain: 0.25, type: 'sawtooth', lp: 450 });
    },
  },
  fossil: {
    label: 'Fossil found',
    dur: 0.9,
    gap: 400,
    prio: 4,
    play: (c, d, t) => {
      noise(c, d, { t, dur: 0.12, gain: 0.2, filter: 'bandpass', freq: 1200, q: 1 });
      [67, 74, 79].forEach((m, i) => pluck(c, d, t + 0.1 + i * 0.12, n(m), 0.2, 0.6));
    },
  },
  revive: {
    label: 'Fossil revived into a dino (fanfare)',
    dur: 1.9,
    gap: 800,
    prio: 8,
    play: (c, d, t) => {
      const seq: [number, number, number][] = [
        [60, 0, 0.2],
        [64, 0.16, 0.2],
        [67, 0.32, 0.2],
        [72, 0.48, 0.35],
      ];
      for (const [m, at, len] of seq) {
        tone(c, d, { t: t + at, freq: n(m), dur: len + 0.1, gain: 0.2, type: 'sawtooth', lp: 1800, attack: 0.01 });
        tone(c, d, { t: t + at, freq: n(m - 12), dur: len + 0.1, gain: 0.15, type: 'triangle' });
      }
      [60, 64, 67, 72].forEach((m) => tone(c, d, { t: t + 0.85, freq: n(m), dur: 1.0, gain: 0.14, type: 'sawtooth', lp: 1500, attack: 0.02 }));
      [84, 88, 91, 96].forEach((m, i) => bell(c, d, t + 0.9 + i * 0.1, n(m), 0.1, 0.6));
      kick(c, d, t + 0.85, 0.4);
    },
  },
  dino_gain: {
    label: 'Dino gained',
    dur: 0.7,
    gap: 300,
    prio: 5,
    play: (c, d, t) => {
      [67, 71, 74, 79].forEach((m, i) => tone(c, d, { t: t + i * 0.09, freq: n(m), dur: 0.3, gain: 0.22, type: 'triangle', attack: 0.01 }));
    },
  },
  tame: {
    label: 'Dino tamed',
    dur: 1.0,
    gap: 500,
    prio: 6,
    play: (c, d, t) => {
      [72, 76, 79, 84, 88].forEach((m, i) => bell(c, d, t + i * 0.1, n(m), 0.18, 0.55));
      tone(c, d, { t, freq: n(48), dur: 0.7, gain: 0.2, type: 'triangle' });
    },
  },
  hit_land: {
    label: 'Your hit lands',
    dur: 0.2,
    gap: 60,
    prio: 3,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 180, slideTo: 60, dur: 0.16, gain: 0.45, attack: 0.002 });
      noise(c, d, { t, dur: 0.07, gain: 0.3, filter: 'bandpass', freq: 1500, q: 0.8 });
    },
  },
  hit_heavy: {
    label: 'Big dino stomp',
    dur: 0.4,
    gap: 120,
    prio: 4,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 110, slideTo: 38, dur: 0.32, gain: 0.55, type: 'triangle', attack: 0.002 });
      tone(c, d, { t, freq: 60, slideTo: 30, dur: 0.35, gain: 0.3 });
      noise(c, d, { t, dur: 0.16, gain: 0.3, filter: 'lowpass', freq: 700, freqTo: 150 });
    },
  },
  hit_taken: {
    label: 'You get hit',
    dur: 0.35,
    gap: 120,
    prio: 6,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 130, slideTo: 50, dur: 0.28, gain: 0.5, type: 'triangle' });
      noise(c, d, { t, dur: 0.2, gain: 0.35, filter: 'lowpass', freq: 900, freqTo: 200 });
      tone(c, d, { t, freq: 95, dur: 0.2, gain: 0.15, type: 'sawtooth', lp: 400 });
    },
  },
  ko: {
    label: 'Knocked out',
    dur: 1.0,
    gap: 800,
    prio: 8,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 500, slideTo: 70, dur: 0.7, gain: 0.35, type: 'triangle' });
      tone(c, d, { t: t + 0.05, freq: 380, slideTo: 60, dur: 0.7, gain: 0.2, type: 'sine' });
      noise(c, d, { t, dur: 0.25, gain: 0.3, filter: 'lowpass', freq: 1200, freqTo: 200 });
      [0, 1, 2].forEach((i) => bell(c, d, t + 0.45 + i * 0.12, n(86 - i * 3), 0.07, 0.3));
    },
  },
  respawn: {
    label: 'Respawn',
    dur: 0.7,
    gap: 800,
    prio: 7,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 200, slideTo: 800, dur: 0.35, gain: 0.2, type: 'triangle' });
      [72, 79, 84].forEach((m, i) => bell(c, d, t + 0.2 + i * 0.08, n(m), 0.15, 0.4));
    },
  },
  steal_lose: {
    label: 'A dino stolen from you',
    dur: 1.0,
    gap: 1000,
    prio: 8,
    play: (c, d, t) => {
      [64, 60, 57, 52].forEach((m, i) => tone(c, d, { t: t + i * 0.2, freq: n(m), dur: 0.35, gain: 0.25, type: 'triangle', attack: 0.01 }));
    },
  },
  steal_win: {
    label: 'You won a dino',
    dur: 0.9,
    gap: 1000,
    prio: 8,
    play: (c, d, t) => {
      [57, 64, 69, 76].forEach((m, i) => tone(c, d, { t: t + i * 0.1, freq: n(m), dur: 0.3, gain: 0.22, type: 'triangle', attack: 0.01 }));
      bell(c, d, t + 0.45, n(88), 0.16, 0.5);
    },
  },
  bomb_throw: {
    label: 'Lava bomb thrown',
    dur: 0.5,
    gap: 200,
    prio: 3,
    play: (c, d, t) => {
      noise(c, d, { t, dur: 0.4, gain: 0.3, filter: 'bandpass', freq: 400, freqTo: 1800, q: 1 });
      tone(c, d, { t, freq: 200, slideTo: 500, dur: 0.3, gain: 0.1, type: 'triangle' });
    },
  },
  bomb_boom: {
    label: 'Lava bomb explodes',
    dur: 1.2,
    gap: 150,
    prio: 6,
    play: (c, d, t) => {
      noise(c, d, { t, dur: 1.0, gain: 0.45, filter: 'lowpass', freq: 1400, freqTo: 70 });
      tone(c, d, { t, freq: 95, slideTo: 32, dur: 0.8, gain: 0.45, attack: 0.002 });
      noise(c, d, { t: t + 0.1, dur: 0.5, gain: 0.15, filter: 'bandpass', freq: 2500, q: 0.5 });
    },
  },
  portal: {
    label: 'Cave / portal enter',
    dur: 0.8,
    gap: 400,
    prio: 4,
    play: (c, d, t) => {
      noise(c, d, { t, dur: 0.6, gain: 0.25, filter: 'lowpass', freq: 2500, freqTo: 200 });
      tone(c, d, { t, freq: 500, slideTo: 140, dur: 0.6, gain: 0.2, type: 'triangle' });
    },
  },
  boat: {
    label: 'Boat sailing',
    dur: 2.2,
    gap: 1500,
    prio: 6,
    play: (c, d, t) => {
      tone(c, d, { t, freq: n(55), dur: 0.7, gain: 0.22, type: 'sawtooth', lp: 500, attack: 0.05 });
      tone(c, d, { t: t + 0.55, freq: n(50), dur: 0.9, gain: 0.22, type: 'sawtooth', lp: 450, attack: 0.05 });
      for (let i = 0; i < 4; i++) noise(c, d, { t: t + i * 0.5, dur: 0.6, gain: 0.12, filter: 'bandpass', freq: 500, freqTo: 900, q: 0.5, attack: 0.25 });
    },
  },
  horn: {
    label: 'Eruption warning horn',
    dur: 3.2,
    gap: 2000,
    prio: 10,
    play: (c, d, t) => {
      for (const at of [0, 1.5]) {
        tone(c, d, { t: t + at, freq: 98, dur: 1.2, gain: 0.3, type: 'sawtooth', lp: 650, attack: 0.12 });
        tone(c, d, { t: t + at, freq: 99.6, dur: 1.2, gain: 0.3, type: 'sawtooth', lp: 650, attack: 0.12 });
        tone(c, d, { t: t + at, freq: 49, dur: 1.2, gain: 0.35, type: 'square', lp: 300, attack: 0.1 });
      }
    },
  },
  lava_drop: {
    label: 'Lava drop lands',
    dur: 0.5,
    gap: 250,
    prio: 1,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 320, slideTo: 80, dur: 0.25, gain: 0.35 });
      noise(c, d, { t, dur: 0.35, gain: 0.3, filter: 'lowpass', freq: 800, freqTo: 150 });
    },
  },
  ui_open: {
    label: 'Panel open',
    dur: 0.18,
    gap: 60,
    prio: 2,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 520, dur: 0.07, gain: 0.14, type: 'triangle' });
      tone(c, d, { t: t + 0.05, freq: 780, dur: 0.09, gain: 0.14, type: 'triangle' });
    },
  },
  ui_close: {
    label: 'Panel close',
    dur: 0.18,
    gap: 60,
    prio: 2,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 700, dur: 0.07, gain: 0.12, type: 'triangle' });
      tone(c, d, { t: t + 0.05, freq: 460, dur: 0.09, gain: 0.12, type: 'triangle' });
    },
  },
  ui_click: {
    label: 'Button click',
    dur: 0.08,
    gap: 40,
    prio: 2,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 640, dur: 0.05, gain: 0.14, type: 'triangle', attack: 0.001 });
    },
  },
  invite: {
    label: 'Party invite ping',
    dur: 0.8,
    gap: 500,
    prio: 5,
    play: (c, d, t) => {
      bell(c, d, t, n(79), 0.2, 0.5);
      bell(c, d, t + 0.16, n(86), 0.2, 0.6);
    },
  },
  chat: {
    label: 'Chat message ping',
    dur: 0.2,
    gap: 400,
    prio: 1,
    play: (c, d, t) => {
      tone(c, d, { t, freq: 1040, dur: 0.12, gain: 0.07, attack: 0.004 });
    },
  },
};

export function isSfxId(v: unknown): v is SfxId {
  return typeof v === 'string' && v in SFX;
}

// Used by the sound board: a drum fill to show the kit.
export function kitDemo(c: BaseAudioContext, d: AudioNode, t: number): void {
  kick(c, d, t);
  snare(c, d, t + 0.25);
  tom(c, d, t + 0.5);
}
