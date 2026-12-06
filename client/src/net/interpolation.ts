/** Pure snapshot interpolation buffer (no Three.js). Times are in ms on any monotonic clock. */

export interface Snapshot {
  t: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface Pose {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

const TWO_PI = Math.PI * 2;

/** Interpolate between two angles along the shortest arc. */
export function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % TWO_PI;
  if (d > Math.PI) d -= TWO_PI;
  else if (d < -Math.PI) d += TWO_PI;
  return a + d * t;
}

export class SnapshotBuffer {
  private readonly snaps: Snapshot[] = [];

  constructor(
    private readonly delayMs: number,
    private readonly maxSnapshots = 32,
  ) {}

  get length(): number {
    return this.snaps.length;
  }

  push(t: number, x: number, y: number, z: number, rotY: number): void {
    const last = this.snaps[this.snaps.length - 1];
    // Ignore out-of-order data.
    if (last && t <= last.t) return;
    if (this.snaps.length >= this.maxSnapshots) this.snaps.shift();
    this.snaps.push({ t, x, y, z, rotY });
  }

  /**
   * Sample the pose at (now - delay) into `out`. Returns false if the buffer is empty.
   * Holds the first/last snapshot when render time is outside the buffered range (no extrapolation).
   */
  sample(now: number, out: Pose): boolean {
    const n = this.snaps.length;
    if (n === 0) return false;
    const renderT = now - this.delayMs;
    const first = this.snaps[0]!;
    if (renderT <= first.t) return copy(first, out);

    // Drop snapshots that are older than the bracket start (keep one before renderT).
    while (this.snaps.length > 2 && this.snaps[1]!.t <= renderT) this.snaps.shift();

    const a = this.snaps[0]!;
    const b = this.snaps[1];
    if (!b || renderT >= b.t) return copy(this.snaps[this.snaps.length - 1]!, out);
    const span = b.t - a.t;
    const k = span > 0 ? (renderT - a.t) / span : 1;
    out.x = a.x + (b.x - a.x) * k;
    out.y = a.y + (b.y - a.y) * k;
    out.z = a.z + (b.z - a.z) * k;
    out.rotY = lerpAngle(a.rotY, b.rotY, k);
    return true;
  }
}

function copy(s: Snapshot, out: Pose): boolean {
  out.x = s.x;
  out.y = s.y;
  out.z = s.z;
  out.rotY = s.rotY;
  return true;
}
