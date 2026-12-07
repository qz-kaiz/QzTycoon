import { describe, expect, it } from 'vitest';
import { PerfMeter } from './perf';

describe('PerfMeter', () => {
  it('averages over the window and starts a new one', () => {
    const m = new PerfMeter(1000);
    m.add(0, 4, 100, 1000);
    m.add(500, 6, 200, 3000);
    expect(m.last.drawCalls).toBe(0);
    m.add(1000, 5, 150, 2000, 2);
    expect(m.last).toEqual({ drawCalls: 150, triangles: 2000, cpuMs: 5, renderMs: 0.67 });
    m.add(1500, 1, 10, 10);
    expect(m.last.drawCalls).toBe(150);
    m.add(2000, 1, 10, 10);
    expect(m.last.drawCalls).toBe(10);
  });
});
