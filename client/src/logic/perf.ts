/** Rolling one-second averages of per-frame cost (CPU time, draw calls, triangles) for the dev perf hook. */
export interface PerfSample {
  drawCalls: number;
  triangles: number;
  cpuMs: number;
  /** Part of cpuMs spent in renderer.render (submitting draw calls). */
  renderMs: number;
}

export class PerfMeter {
  private sums = { drawCalls: 0, triangles: 0, cpuMs: 0, renderMs: 0 };
  private n = 0;
  private startedAt = -1;
  /** The last finished window; zeros until the first one closes. */
  last: PerfSample = { drawCalls: 0, triangles: 0, cpuMs: 0, renderMs: 0 };

  constructor(private readonly windowMs = 1000) {}

  add(nowMs: number, cpuMs: number, drawCalls: number, triangles: number, renderMs = 0): void {
    if (this.startedAt < 0) this.startedAt = nowMs;
    this.sums.drawCalls += drawCalls;
    this.sums.triangles += triangles;
    this.sums.cpuMs += cpuMs;
    this.sums.renderMs += renderMs;
    this.n++;
    if (nowMs - this.startedAt >= this.windowMs && this.n > 0) {
      this.last = { drawCalls: Math.round(this.sums.drawCalls / this.n), triangles: Math.round(this.sums.triangles / this.n), cpuMs: Math.round((this.sums.cpuMs / this.n) * 100) / 100, renderMs: Math.round((this.sums.renderMs / this.n) * 100) / 100 };
      this.sums = { drawCalls: 0, triangles: 0, cpuMs: 0, renderMs: 0 };
      this.n = 0;
      this.startedAt = nowMs;
    }
  }
}
