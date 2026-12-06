/** Chat rules: per-player spam limits and the recent-history buffer. Pure; time is injected. */
import {
  CHAT_BURST,
  CHAT_BURST_WINDOW_MS,
  CHAT_HISTORY,
  CHAT_MAX_LENGTH,
  CHAT_MIN_INTERVAL_MS,
  filterChatText,
  sanitizeChatText,
  type ChatMessage,
} from '@qztycoon/shared';

/** At most one message per CHAT_MIN_INTERVAL_MS and CHAT_BURST per CHAT_BURST_WINDOW_MS. */
export class ChatLimiter {
  private sent: number[] = [];

  allow(now: number): boolean {
    this.sent = this.sent.filter((t) => now - t < CHAT_BURST_WINDOW_MS);
    const last = this.sent[this.sent.length - 1];
    if (last !== undefined && now - last < CHAT_MIN_INTERVAL_MS) return false;
    if (this.sent.length >= CHAT_BURST) return false;
    this.sent.push(now);
    return true;
  }
}

/** Sanitize + word-filter a player's line. Null means drop it silently (empty or junk). */
export function prepareChat(raw: unknown): string | null {
  const text = sanitizeChatText(raw, CHAT_MAX_LENGTH);
  return text === null ? null : filterChatText(text);
}

export class ChatLog {
  private nextId = 1;
  private readonly lines: ChatMessage[] = [];

  add(line: Omit<ChatMessage, 'id'>): ChatMessage {
    const msg: ChatMessage = { id: this.nextId++, ...line };
    this.lines.push(msg);
    if (this.lines.length > CHAT_HISTORY) this.lines.shift();
    return msg;
  }

  recent(): ChatMessage[] {
    return [...this.lines];
  }
}
