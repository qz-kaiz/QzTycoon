/**
 * Tiny word filter shared by account names and chat. It is deliberately simple: it lowercases,
 * maps common look-alike characters, and checks for blocked substrings. Extend BLOCKED_WORDS as
 * needed; matching is substring-based for names and word-based for chat.
 */

const BLOCKED_WORDS = [
  'fuck',
  'shit',
  'cunt',
  'bitch',
  'whore',
  'slut',
  'nigger',
  'nigga',
  'faggot',
  'retard',
  'nazi',
  'hitler',
  'penis',
  'vagina',
  'porn',
  'pussy',
  'asshole',
];

/** Words that are only blocked as a whole word, because they hide inside innocent ones (grape, Hancock). */
const BLOCKED_WHOLE_WORDS = ['rape', 'dick', 'cock', 'ass', 'fag'];

const LOOKALIKES: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[013457@$!]/g, (c) => LOOKALIKES[c] ?? c)
    .replace(/[^a-z]/g, '');
}

/** True if the text contains a blocked word anywhere (used for names). */
export function containsBlockedWord(text: string): boolean {
  const n = normalize(text);
  if (BLOCKED_WORDS.some((w) => n.includes(w))) return true;
  // Names have no spaces, so check whole words split on underscores and digits.
  return text
    .toLowerCase()
    .split(/[^a-z]+/)
    .some((part) => BLOCKED_WHOLE_WORDS.includes(part));
}

/** Replace blocked words in chat with asterisks, word by word. */
export function filterChatText(text: string): string {
  return text.replace(/[\p{L}\p{N}@$!_]+/gu, (word) => {
    const n = normalize(word);
    const blocked = BLOCKED_WORDS.some((w) => n.includes(w)) || BLOCKED_WHOLE_WORDS.includes(n);
    return blocked ? '*'.repeat(word.length) : word;
  });
}

/**
 * Clean up a chat line from a player: strip control, zero-width and text-direction characters,
 * collapse whitespace, cap the length. Returns null if nothing is left. Does not apply the word
 * filter (see filterChatText).
 */
export function sanitizeChatText(raw: unknown, maxLength: number): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .slice(0, maxLength * 4)
    .replace(/\s+/g, ' ')
    // C0/C1 controls, zero-width characters, bidi overrides and isolates, BOM.
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return Array.from(cleaned).slice(0, maxLength).join('');
}
