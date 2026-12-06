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

import { clampToIsland, isOnPlot, plotLayout, pushOutOfVolcano } from './logic';
import { PLOT_COUNT, PLOT_RING_RADIUS, PLOT_SIZE, VOLCANO_RADIUS, WORLD_RADIUS } from './constants';

describe('island layout', () => {
  it('keeps players on the island and out of the volcano', () => {
    const c = clampToIsland(1000, 0);
    expect(c.x).toBeCloseTo(WORLD_RADIUS);
    const p = pushOutOfVolcano(1, 1);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(VOLCANO_RADIUS);
  });
  it('lays plots on a ring with the front facing the volcano', () => {
    for (let i = 0; i < PLOT_COUNT; i++) {
      const p = plotLayout(i);
      expect(Math.hypot(p.x, p.z)).toBeCloseTo(PLOT_RING_RADIUS);
      expect(isOnPlot(i, p.x, p.z)).toBe(true);
      // The front edge (local -Z) is the edge closest to the volcano.
      const fx = p.x - Math.sin(p.rotY) * (PLOT_SIZE / 2);
      const fz = p.z - Math.cos(p.rotY) * (PLOT_SIZE / 2);
      expect(Math.hypot(fx, fz)).toBeCloseTo(PLOT_RING_RADIUS - PLOT_SIZE / 2);
      expect(isOnPlot(i, p.spawnX, p.spawnZ)).toBe(false);
      // Whole plot inside the walkable circle.
      expect(PLOT_RING_RADIUS + (PLOT_SIZE / 2) * Math.SQRT2).toBeLessThanOrEqual(WORLD_RADIUS + 0.5);
    }
    expect(isOnPlot(0, 0, 0)).toBe(false);
  });
});

import { sanitizeChatText } from './filter';

describe('chat sanitizing', () => {
  it('strips control and invisible characters, collapses spaces, caps length', () => {
    expect(sanitizeChatText('  hello\n\tthere  ', 120)).toBe('hello there');
    expect(sanitizeChatText('a‮b​c', 120)).toBe('abc');
    expect(sanitizeChatText('   ', 120)).toBeNull();
    expect(sanitizeChatText(42, 120)).toBeNull();
    expect(sanitizeChatText('x'.repeat(500), 120)).toHaveLength(120);
    expect(sanitizeChatText('⛏️🔥'.repeat(100), 10)).toBe(Array.from('⛏️🔥'.repeat(100)).slice(0, 10).join(''));
  });
});
