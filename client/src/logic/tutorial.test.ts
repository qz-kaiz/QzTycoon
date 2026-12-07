import { describe, expect, it } from 'vitest';
import { TUTORIAL_IDS, newSticky, observe, resolveTutorial, type TutorialState } from './tutorial';

const fresh = (patch: Partial<TutorialState> = {}): TutorialState => ({
  ready: true,
  plot: -1,
  region: 'volcano',
  minedTotal: 0,
  minedStone: 0,
  carried: 0,
  vault: 0,
  cash: 0,
  owned: new Set(),
  fossilPieces: 0,
  dinoCount: 0,
  found: 0,
  squadSize: 0,
  power: 0,
  islands: ['volcano'],
  ...patch,
});

describe('tutorial', () => {
  it('waits for the server state', () => {
    const v = resolveTutorial(fresh({ ready: false }), newSticky());
    expect(v.step).toBe(-1);
    expect(v.done).toBe(false);
  });
  it('starts at claiming a plot', () => {
    const v = resolveTutorial(fresh(), newSticky());
    expect(v.id).toBe('claim');
    expect(v.step).toBe(0);
    expect(v.text).toMatch(/plot/i);
  });
  it('walks the first five steps from real state', () => {
    const sticky = newSticky();
    expect(resolveTutorial(fresh({ plot: 2 }), sticky).id).toBe('mine');
    expect(resolveTutorial(fresh({ plot: 2, minedTotal: 1, carried: 3 }), sticky).id).toBe('furnace');
    const s = fresh({ plot: 2, minedTotal: 1, carried: 0 });
    observe(sticky, fresh({ plot: 2, minedTotal: 1, carried: 0 }), 3);
    expect(sticky.deposited).toBe(true);
    expect(resolveTutorial(s, sticky).id).toBe('vault');
    expect(resolveTutorial(fresh({ plot: 2, minedTotal: 1, cash: 5 }), sticky).id).toBe('upgrade');
    expect(resolveTutorial(fresh({ plot: 2, minedTotal: 5, cash: 5, owned: new Set(['pickaxe_2']) }), sticky).id).toBe('dropper');
  });
  it('does not mistake a carried-ore drop for a deposit before anything was carried', () => {
    const sticky = newSticky();
    observe(sticky, fresh({ carried: 0 }), 0);
    expect(sticky.deposited).toBe(false);
  });
  it('lets a returning player with a dropper skip the first five steps', () => {
    const v = resolveTutorial(fresh({ plot: 0, owned: new Set(['conveyor', 'dropper_stone']), minedTotal: 40 }), newSticky());
    expect(v.id).toBe('fossil');
    expect(v.step).toBe(6);
  });
  it('dropper hint depends on progress', () => {
    const base = { plot: 0, minedTotal: 3, cash: 9, owned: new Set(['pickaxe_2']) };
    expect(resolveTutorial(fresh({ ...base, minedStone: 3 }), newSticky()).text).toContain('3/25');
    expect(resolveTutorial(fresh({ ...base, minedStone: 25 }), newSticky()).text).toContain('Conveyor');
    expect(resolveTutorial(fresh({ ...base, minedStone: 25, owned: new Set(['pickaxe_2', 'conveyor']) }), newSticky()).text).toMatch(/dropper/i);
  });
  it('goes on through dinos, squad, cave, power and boat', () => {
    const o = new Set(['conveyor', 'dropper_stone']);
    const b = { plot: 0, minedTotal: 40, owned: o };
    expect(resolveTutorial(fresh({ ...b, fossilPieces: 2 }), newSticky()).id).toBe('revive');
    expect(resolveTutorial(fresh({ ...b, dinoCount: 1 }), newSticky()).id).toBe('squad');
    expect(resolveTutorial(fresh({ ...b, dinoCount: 1, squadSize: 1 }), newSticky()).id).toBe('cave');
    const sticky = newSticky();
    observe(sticky, fresh({ ...b, region: 'volcano_mine' }), 0);
    expect(resolveTutorial(fresh({ ...b, dinoCount: 1, squadSize: 1, power: 900 }), sticky).id).toBe('power');
    expect(resolveTutorial(fresh({ ...b, dinoCount: 1, squadSize: 1, power: 900 }), sticky).frac).toBeCloseTo(0.6);
    expect(resolveTutorial(fresh({ ...b, dinoCount: 1, squadSize: 1, power: 1600 }), sticky).id).toBe('boat');
  });
  it('finishes once the Jungle is open', () => {
    const v = resolveTutorial(fresh({ plot: 0, owned: new Set(['conveyor', 'dropper_stone']), dinoCount: 2, squadSize: 2, power: 2000, islands: ['volcano', 'jungle'] }), newSticky());
    expect(v.done).toBe(true);
    expect(v.id).toBeNull();
  });
  it('hides the text but keeps tracking when tips are off', () => {
    const v = resolveTutorial(fresh(), newSticky(), true);
    expect(v.step).toBe(-1);
    expect(v.text).toBe('');
    expect(v.done).toBe(false);
  });
  it('has a line for every step', () => {
    expect(TUTORIAL_IDS).toHaveLength(12);
  });
});
