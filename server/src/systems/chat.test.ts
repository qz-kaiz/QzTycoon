import { describe, expect, it } from 'vitest';
import { CHAT_BURST, CHAT_BURST_WINDOW_MS, CHAT_HISTORY, CHAT_MIN_INTERVAL_MS } from '@qztycoon/shared';
import { ChatLimiter, ChatLog, prepareChat } from './chat.js';

describe('chat', () => {
  it('limits message rate and bursts', () => {
    const l = new ChatLimiter();
    expect(l.allow(0)).toBe(true);
    expect(l.allow(CHAT_MIN_INTERVAL_MS - 1)).toBe(false);
    let t = 0;
    for (let i = 1; i < CHAT_BURST; i++) expect(l.allow((t += CHAT_MIN_INTERVAL_MS))).toBe(true);
    expect(l.allow((t += CHAT_MIN_INTERVAL_MS))).toBe(false); // burst used up
    expect(l.allow(CHAT_BURST_WINDOW_MS + 1)).toBe(true); // window slid past the first message
  });

  it('sanitizes and filters lines', () => {
    expect(prepareChat('  hi   there ')).toBe('hi there');
    expect(prepareChat('oh shit')).toBe('oh ****');
    expect(prepareChat('​ ')).toBeNull();
    expect(prepareChat({ text: 'x' })).toBeNull();
  });

  it('keeps only recent history with increasing ids', () => {
    const log = new ChatLog();
    for (let i = 0; i < CHAT_HISTORY + 5; i++) log.add({ from: 's', name: 'A', color: 0, text: `m${i}`, system: false });
    const recent = log.recent();
    expect(recent).toHaveLength(CHAT_HISTORY);
    expect(recent[0]!.text).toBe('m5');
    expect(recent[recent.length - 1]!.id).toBe(CHAT_HISTORY + 5);
  });
});
