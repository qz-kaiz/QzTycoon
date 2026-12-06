import { describe, expect, it } from 'vitest';
import { clampToWorld, isValidName } from './logic';
import { WORLD_HALF_SIZE } from './constants';

describe('shared logic', () => {
  it('clamps to world bounds', () => {
    expect(clampToWorld(9999)).toBe(WORLD_HALF_SIZE);
    expect(clampToWorld(-9999)).toBe(-WORLD_HALF_SIZE);
    expect(clampToWorld(3)).toBe(3);
  });
  it('validates names', () => {
    expect(isValidName('Dwarf_01')).toBe(true);
    expect(isValidName('ab')).toBe(false);
    expect(isValidName('bad name')).toBe(false);
  });
});
