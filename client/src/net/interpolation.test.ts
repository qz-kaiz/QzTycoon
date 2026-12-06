import { describe, expect, it } from 'vitest';
import { lerpAngle, SnapshotBuffer, type Pose } from './interpolation';

const pose = (): Pose => ({ x: 0, y: 0, z: 0, rotY: 0 });

describe('lerpAngle', () => {
  it('takes the shortest arc across the wrap', () => {
    const r = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
    expect(Math.abs(Math.abs(r) - Math.PI)).toBeLessThan(1e-9);
  });
  it('interpolates plainly for small deltas', () => {
    expect(lerpAngle(0, 1, 0.5)).toBeCloseTo(0.5);
  });
});

describe('SnapshotBuffer', () => {
  it('returns false when empty', () => {
    expect(new SnapshotBuffer(100).sample(0, pose())).toBe(false);
  });

  it('interpolates linearly at now - delay', () => {
    const b = new SnapshotBuffer(100);
    b.push(1000, 0, 0, 0, 0);
    b.push(1050, 10, 0, 20, 0);
    const out = pose();
    expect(b.sample(1125, out)).toBe(true); // render time 1025
    expect(out.x).toBeCloseTo(5);
    expect(out.z).toBeCloseTo(10);
  });

  it('holds the first snapshot before the buffer starts', () => {
    const b = new SnapshotBuffer(100);
    b.push(1000, 3, 0, 4, 1);
    const out = pose();
    b.sample(1010, out);
    expect(out.x).toBe(3);
    expect(out.z).toBe(4);
  });

  it('holds the last snapshot instead of extrapolating', () => {
    const b = new SnapshotBuffer(100);
    b.push(1000, 0, 0, 0, 0);
    b.push(1050, 10, 0, 0, 0);
    const out = pose();
    b.sample(5000, out);
    expect(out.x).toBe(10);
  });

  it('uses the right bracket among many snapshots', () => {
    const b = new SnapshotBuffer(100);
    for (let i = 0; i < 10; i++) b.push(1000 + i * 50, i * 10, 0, 0, 0);
    const out = pose();
    b.sample(1100 + 225, out); // render time 1225 -> between i=4 (1200) and i=5 (1250)
    expect(out.x).toBeCloseTo(45);
  });

  it('ignores out-of-order snapshots and caps length', () => {
    const b = new SnapshotBuffer(100, 4);
    b.push(100, 0, 0, 0, 0);
    b.push(90, 99, 0, 0, 0);
    expect(b.length).toBe(1);
    for (let i = 1; i < 10; i++) b.push(100 + i, i, 0, 0, 0);
    expect(b.length).toBe(4);
  });

  it('wraps rotation the short way', () => {
    const b = new SnapshotBuffer(0);
    b.push(0, 0, 0, 0, Math.PI - 0.1);
    b.push(100, 0, 0, 0, -Math.PI + 0.1);
    const out = pose();
    b.sample(50, out);
    expect(Math.abs(Math.abs(out.rotY) - Math.PI)).toBeLessThan(1e-9);
  });
});
