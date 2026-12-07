import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SETTINGS_KEY, loadSettings, pixelRatioFor, qualityParams, sanitizeSettings, saveSettings, scaledCount } from './settings';

function memory(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(SETTINGS_KEY, initial);
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

describe('settings', () => {
  it('defaults to music 40% and effects 70%', () => {
    expect(loadSettings(memory())).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.music).toBe(0.4);
    expect(DEFAULT_SETTINGS.sfx).toBe(0.7);
  });
  it('survives garbage in storage', () => {
    expect(loadSettings(memory('not json'))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(memory('[1,2]'))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(memory('null'))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
  it('clamps and repairs bad fields one by one', () => {
    const s = sanitizeSettings({ master: 7, music: -1, sfx: 'loud', muted: 'yes', quality: 'ultra', camSens: 99, showFps: true, hideTips: 1 });
    expect(s.master).toBe(1);
    expect(s.music).toBe(0);
    expect(s.sfx).toBe(DEFAULT_SETTINGS.sfx);
    expect(s.muted).toBe(false);
    expect(s.quality).toBe('high');
    expect(s.camSens).toBe(2.5);
    expect(s.showFps).toBe(true);
    expect(s.hideTips).toBe(false);
    expect(sanitizeSettings({ master: NaN }).master).toBe(1);
  });
  it('round-trips through storage', () => {
    const m = memory();
    const s = { ...DEFAULT_SETTINGS, music: 0.1, quality: 'low' as const, hideTips: true, muted: true };
    saveSettings(s, m);
    expect(loadSettings(m)).toEqual(s);
  });
  it('maps quality to render settings', () => {
    expect(qualityParams('low').shadows).toBe('off');
    expect(qualityParams('medium').shadows).toBe('on');
    expect(qualityParams('high').shadowMapSize).toBeGreaterThan(qualityParams('medium').shadowMapSize);
    expect(pixelRatioFor('low', 2)).toBe(1);
    expect(pixelRatioFor('medium', 2)).toBe(1.5);
    expect(pixelRatioFor('high', 3)).toBe(2);
    expect(pixelRatioFor('high', 0)).toBe(1);
  });
  it('scales particle counts but keeps at least one', () => {
    expect(scaledCount(10, 0.35)).toBe(4);
    expect(scaledCount(1, 0.35)).toBe(1);
    expect(scaledCount(0, 1)).toBe(0);
  });
});
