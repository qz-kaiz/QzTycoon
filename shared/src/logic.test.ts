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

import { checkAccountName, passwordStrength } from './auth';
import { filterChatText } from './filter';

describe('auth rules + filter', () => {
  it('checks account names with the word filter', () => {
    expect(checkAccountName('Thorin')).toBe('ok');
    expect(checkAccountName('Grapes')).toBe('ok');
    expect(checkAccountName('Hancock')).toBe('ok');
    expect(checkAccountName('sh1t_head')).toBe('invalid_name');
    expect(checkAccountName('big_dick')).toBe('invalid_name');
    expect(checkAccountName(42)).toBe('invalid_name');
  });
  it('scores password strength', () => {
    expect(passwordStrength('short')).toBe(0);
    expect(passwordStrength('aaaaaaaaaaaa')).toBe(1);
    expect(passwordStrength('Correct-Horse-9')).toBe(4);
  });
  it('masks blocked chat words but keeps innocent ones', () => {
    expect(filterChatText('what the fuck')).toBe('what the ****');
    expect(filterChatText('I love grapes, Hancock!')).toBe('I love grapes, Hancock!');
  });
});
