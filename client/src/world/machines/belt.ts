/** The conveyor path in plot-local blocks: droppers feed the belt at z = 4.2, it runs to the furnace. */
export const BELT_Y = 0.62;
export const BELT_WIDTH = 1.1;
export const BELT_SPEED = 2.4;
export const BELT_POINTS: readonly { x: number; z: number }[] = [
  { x: 7.4, z: 4.2 },
  { x: -7, z: 4.2 },
  { x: -7, z: -1 },
  { x: -5.5, z: -1 },
];

const SEG_LEN: number[] = [];
let total = 0;
for (let i = 1; i < BELT_POINTS.length; i++) {
  const a = BELT_POINTS[i - 1]!;
  const b = BELT_POINTS[i]!;
  const l = Math.hypot(b.x - a.x, b.z - a.z);
  SEG_LEN.push(l);
  total += l;
}
export const BELT_LENGTH = total;

/** Distance along the belt where a dropper standing at plot-local `x` drops its ore. */
export function beltStartFor(x: number): number {
  return Math.max(0, Math.min(BELT_LENGTH - 0.01, BELT_POINTS[0]!.x - x));
}

/** Point at distance `s` along the belt (clamped). */
export function beltPointAt(s: number, out: { x: number; z: number }): void {
  let d = Math.max(0, Math.min(total, s));
  for (let i = 0; i < SEG_LEN.length; i++) {
    const l = SEG_LEN[i]!;
    if (d <= l || i === SEG_LEN.length - 1) {
      const a = BELT_POINTS[i]!;
      const b = BELT_POINTS[i + 1]!;
      const t = l > 0 ? d / l : 0;
      out.x = a.x + (b.x - a.x) * t;
      out.z = a.z + (b.z - a.z) * t;
      return;
    }
    d -= l;
  }
}
