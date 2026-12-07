import { squadStyle, type SquadStyle } from '@qztycoon/shared';

/** How one squad dino's attack looks: total animation time, and the shape of the move. */
export interface StyleSpec {
  style: SquadStyle;
  /** Seconds the whole move lasts. */
  total: number;
  /** Fraction of `total` spent winding up (standing, rearing) before the strike. */
  windup: number;
  /** Fraction of `total` at which the strike lands (the target is hit). */
  impact: number;
  /** How close to the target it gets (blocks); bigger for a flyer that lands on top. */
  stopShort: number;
  /** Ground thump + dust ring + camera nudge on impact. */
  thump: boolean;
  /** Peak height above the ground during the move (dive). */
  rise: number;
}

const SPECS: Record<SquadStyle, StyleSpec> = {
  heavy: { style: 'heavy', total: 1.15, windup: 0.4, impact: 0.55, stopShort: 1.4, thump: true, rise: 0 },
  steady: { style: 'steady', total: 0.7, windup: 0, impact: 0.4, stopShort: 1.2, thump: false, rise: 0 },
  quick: { style: 'quick', total: 0.38, windup: 0, impact: 0.45, stopShort: 1.1, thump: false, rise: 0 },
  dive: { style: 'dive', total: 1.05, windup: 0.4, impact: 0.62, stopShort: 0.3, thump: false, rise: 3.6 },
};

export function styleSpec(style: SquadStyle): StyleSpec {
  return SPECS[style];
}

/** Style of the dino named in a HIT message; 'steady' (the old lunge) when the server sent none (yet). */
export function hitStyle(dino: string | undefined): SquadStyle {
  return dino ? squadStyle(dino) : 'steady';
}

export interface LungeFrame {
  /** 0 = at the follow spot, 1 = at the closest point to the target. */
  reach: number;
  /** Height above the ground (blocks). */
  y: number;
  /** Extra hop used by the walk/hop pose. */
  hop: number;
  /** Lean back during a wind-up (0..1), for rearing up. */
  rear: number;
  /** Walk amount for the leg animation (0..1). */
  walk: number;
}

/** Pose for progress k in [0, 1] of a move. Pure. */
export function lungeFrame(spec: StyleSpec, k: number, out: LungeFrame): LungeFrame {
  const c = Math.max(0, Math.min(1, k));
  const smooth = (x: number) => x * x * (3 - 2 * x);
  out.reach = 0;
  out.rear = 0;
  out.y = 0;
  out.hop = 0;
  out.walk = 1;
  switch (spec.style) {
    case 'heavy': {
      // Slow rear-up, a quick stomp forward, hold, then back at an easy pace.
      if (c < spec.windup) {
        out.reach = 0;
        out.rear = smooth(c / spec.windup);
        out.walk = 0.2;
        out.hop = out.rear * 0.18;
      } else if (c < spec.impact) {
        out.reach = smooth((c - spec.windup) / (spec.impact - spec.windup));
        out.rear = 1 - out.reach;
        out.hop = Math.sin(out.reach * Math.PI) * 0.3;
      } else {
        out.reach = 1 - smooth((c - spec.impact) / (1 - spec.impact));
        out.walk = 0.6;
      }
      break;
    }
    case 'quick': {
      // Dart in and out, with no pause.
      out.reach = c < spec.impact ? smooth(c / spec.impact) : 1 - smooth((c - spec.impact) / (1 - spec.impact));
      out.hop = Math.sin(c * Math.PI) * 0.15;
      break;
    }
    case 'dive': {
      // Rise above the spot, swoop down onto the target, fly back.
      if (c < spec.windup) {
        const u = smooth(c / spec.windup);
        out.reach = u * 0.35;
        out.y = u * spec.rise;
      } else if (c < spec.impact) {
        const u = (c - spec.windup) / (spec.impact - spec.windup);
        out.reach = 0.35 + 0.65 * smooth(u);
        out.y = spec.rise * (1 - u * u);
      } else {
        const u = smooth((c - spec.impact) / (1 - spec.impact));
        out.reach = 1 - u;
        out.y = Math.sin(u * Math.PI) * 1.2;
      }
      out.hop = 0;
      break;
    }
    default: {
      out.reach = c < 0.4 ? c / 0.4 : 1 - (c - 0.4) / 0.6;
      out.hop = Math.sin(Math.min(1, c * 2.2) * Math.PI) * 0.45;
    }
  }
  return out;
}
