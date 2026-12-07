/**
 * A fixed-size ring of slots for pooled effects: `next()` hands out the oldest slot (recycling it if still busy), so
 * spawning never allocates and never fails. `busy` tells the update loop which slots to run.
 */
export class RingPool {
  private cursor = 0;
  /** Seconds left per slot (0 = free). */
  readonly life: Float32Array;

  constructor(readonly size: number) {
    this.life = new Float32Array(size);
  }

  /** Take a slot for `seconds` of life. */
  next(seconds: number): number {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.size;
    this.life[i] = seconds;
    return i;
  }

  busy(i: number): boolean {
    return this.life[i]! > 0;
  }

  /** Advance every slot; returns how many are still busy. `onEnd(i)` runs for slots that just finished. */
  tick(dt: number, onEnd?: (i: number) => void): number {
    let busy = 0;
    for (let i = 0; i < this.size; i++) {
      const l = this.life[i]!;
      if (l <= 0) continue;
      const n = l - dt;
      if (n <= 0) {
        this.life[i] = 0;
        onEnd?.(i);
      } else {
        this.life[i] = n;
        busy++;
      }
    }
    return busy;
  }
}
