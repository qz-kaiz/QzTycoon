import { NAME_MAX } from '@forgefall/shared';

const KEY = 'forgefall.tempName';

/** Phase 0 temporary name: `Dwarf` + 4 digits, persisted in localStorage. */
export function getTempName(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return saved;
  } catch {
    /* storage unavailable */
  }
  const name = `Dwarf${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`.slice(0, NAME_MAX);
  try {
    localStorage.setItem(KEY, name);
  } catch {
    /* ignore */
  }
  return name;
}
