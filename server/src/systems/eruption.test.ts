import { describe, expect, it } from 'vitest';
import { ERUPTION_INTERVAL_MS, ERUPTION_OPEN_MS, ERUPTION_WARNING_MS, eruptionOffsetFor } from '@qztycoon/shared';
import { eruptionActions, eruptionNow } from './eruption.js';

describe('eruption clock', () => {
  const base = 1000 * ERUPTION_INTERVAL_MS;
  it('follows the shared schedule plus the offset', () => {
    expect(eruptionNow(base + 1000, 0).phase).toBe('calm');
    expect(eruptionNow(base + ERUPTION_INTERVAL_MS - ERUPTION_OPEN_MS - 1, 0).phase).toBe('warning');
    expect(eruptionNow(base + ERUPTION_INTERVAL_MS - ERUPTION_OPEN_MS, 0).phase).toBe('open');
    const off = eruptionOffsetFor('warning', base + 5);
    const st = eruptionNow(base + 5, off);
    expect(st.phase).toBe('warning');
    expect(st.endsInMs).toBe(ERUPTION_WARNING_MS);
    expect(eruptionNow(base + 5, eruptionOffsetFor('open', base + 5)).endsInMs).toBe(ERUPTION_OPEN_MS);
  });
  it('maps phase changes to actions', () => {
    expect(eruptionActions('calm', 'warning')).toEqual(['warn']);
    expect(eruptionActions('warning', 'open')).toEqual(['open']);
    expect(eruptionActions('open', 'calm')).toEqual(['seal']);
    expect(eruptionActions('calm', 'open')).toEqual(['open']);
    expect(eruptionActions('open', 'warning')).toEqual(['seal', 'warn']);
    expect(eruptionActions('warning', 'calm')).toEqual([]);
    expect(eruptionActions('open', 'open')).toEqual([]);
  });
});
