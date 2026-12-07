import { describe, expect, it } from 'vitest';
import { RingPool } from './pool';

describe('RingPool', () => {
  it('hands out slots in order and recycles the oldest', () => {
    const p = new RingPool(3);
    expect([p.next(1), p.next(1), p.next(1), p.next(1)]).toEqual([0, 1, 2, 0]);
  });
  it('ticks life down and reports ended slots', () => {
    const p = new RingPool(2);
    p.next(0.5);
    p.next(1);
    const ended: number[] = [];
    expect(p.tick(0.6, (i) => ended.push(i))).toBe(1);
    expect(ended).toEqual([0]);
    expect(p.busy(0)).toBe(false);
    expect(p.busy(1)).toBe(true);
    expect(p.tick(0.6, (i) => ended.push(i))).toBe(0);
    expect(ended).toEqual([0, 1]);
  });
});
