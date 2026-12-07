import { describe, expect, it } from 'vitest';
import { FirstDropTracker } from './firstDrop';

describe('FirstDropTracker', () => {
  it('celebrates a fresh dropper exactly once', () => {
    const t = new FirstDropTracker();
    t.markFresh('dropper_copper');
    expect(t.take('dropper_copper')).toBe(true);
    expect(t.take('dropper_copper')).toBe(false);
  });
  it('ignores droppers that were not bought this session', () => {
    const t = new FirstDropTracker();
    expect(t.take('dropper_iron')).toBe(false);
  });
  it('forgets removed machines and can reset', () => {
    const t = new FirstDropTracker();
    t.markFresh('a');
    t.markFresh('b');
    t.forget('a');
    expect(t.take('a')).toBe(false);
    expect(t.pending).toBe(1);
    t.clear();
    expect(t.take('b')).toBe(false);
  });
});
