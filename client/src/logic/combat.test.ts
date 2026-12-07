import { describe, expect, it } from 'vitest';
import { MELEE_RANGE, REGIONS, SQUAD_SIZE, plotLayout } from '@qztycoon/shared';
import {
  canSwing,
  classifyHit,
  cleanDraft,
  damageText,
  decideAttack,
  draftPower,
  formationOffset,
  lowHpVignette,
  nearestCandidate,
  plotAt,
  pushOutOfPlotSquare,
  pvpStatus,
  squadOptions,
  toggleSquad,
  visibleInRegion,
} from './combat';

describe('decideAttack', () => {
  const mob = { kind: 'mob' as const, id: 'vm_slime_1', x: 3, z: 0, radius: 0.8 };
  it('ignores empty picks', () => expect(decideAttack(null, 0, 0)).toEqual({ action: 'none' }));
  it('attacks within range plus radius', () => {
    expect(decideAttack(mob, 0, 0)).toEqual({ action: 'attack', target: 'vm_slime_1' });
    expect(decideAttack({ ...mob, x: MELEE_RANGE + 0.8 }, 0, 0).action).toBe('attack');
  });
  it('says too far beyond it', () => expect(decideAttack({ ...mob, x: MELEE_RANGE + 0.9 }, 0, 0)).toEqual({ action: 'too_far' }));
});

describe('swing cooldown and nearest', () => {
  it('gates swings', () => {
    expect(canSwing(1000, 600)).toBe(false);
    expect(canSwing(1100, 600)).toBe(true);
  });
  it('finds the nearest', () => {
    expect(nearestCandidate([{ x: 5, z: 0 }, { x: 1, z: 1 }], 0, 0)).toEqual({ x: 1, z: 1 });
    expect(nearestCandidate([], 0, 0)).toBeNull();
  });
});

describe('region visibility and pvp', () => {
  it('matches regions', () => {
    expect(visibleInRegion('volcano', 'volcano')).toBe(true);
    expect(visibleInRegion('volcano_mine', 'volcano')).toBe(false);
  });
  it('is always pvp in a mine', () => expect(pvpStatus('volcano_mine', -1, 0, false, true)).toBe('pvp'));
  it('is safe on the open surface and your own plot', () => {
    expect(pvpStatus('volcano', -1, 0, false, false)).toBe('safe');
    expect(pvpStatus('volcano', 0, 0, true, false)).toBe('safe');
  });
  it('is pvp on someone else plot unless bordered', () => {
    expect(pvpStatus('volcano', 3, 0, true, false)).toBe('pvp');
    expect(pvpStatus('volcano', 3, 0, true, true)).toBe('safe');
    expect(pvpStatus('volcano', 3, 0, false, false)).toBe('safe');
  });
  it('finds the plot under a position', () => {
    const p = plotLayout(2);
    expect(plotAt(p.x, p.z)).toBe(2);
    expect(plotAt(0, 0)).toBe(-1);
  });
  it('mine spawn is inside the mine rect', () => {
    const r = REGIONS.volcano_mine;
    expect(r.rect && r.spawn.x >= r.rect.minX).toBe(true);
  });
});

describe('damage numbers', () => {
  it('classifies hits', () => {
    expect(classifyHit({ attacker: 'me', target: 'm1', kind: 'player' }, 'me')).toBe('mine');
    expect(classifyHit({ attacker: 'me', target: 'm1', kind: 'squad' }, 'me')).toBe('squad');
    expect(classifyHit({ attacker: 'm1', target: 'me', kind: 'mob' }, 'me')).toBe('taken');
    expect(classifyHit({ attacker: 'bob', target: 'm1', kind: 'player' }, 'me')).toBe('other');
  });
  it('formats numbers', () => {
    expect(damageText('mine', 12.4)).toEqual({ text: '12', color: '#ffffff' });
    expect(damageText('taken', 8).text).toBe('-8');
    expect(damageText('squad', 9).color).toBe('#ffa13a');
    expect(damageText('mine', -3).text).toBe('0');
  });
});

describe('squad selection', () => {
  const dinos = { a_dino: 1, b_dino: 3 };
  it('toggles and caps', () => {
    let d: string[] = [];
    for (let i = 0; i < SQUAD_SIZE + 2; i++) d = toggleSquad(d, `x${i}`);
    expect(d).toHaveLength(SQUAD_SIZE);
    expect(toggleSquad(d, 'x0')).toHaveLength(SQUAD_SIZE - 1);
    expect(toggleSquad(d, 'x0')).not.toContain('x0');
  });
  it('drops unowned ids', () => expect(cleanDraft(['gone', 'a_dino', 'a_dino'], dinos)).toEqual(['a_dino']));
  it('sorts owned dinos by power', () => {
    const list = squadOptions({ ...dinos, zero: 0 });
    expect(list.every((o) => o.copies > 0)).toBe(true);
    for (let i = 1; i < list.length; i++) expect(list[i - 1]!.power).toBeGreaterThanOrEqual(list[i]!.power);
  });
  it('has no power for an empty squad', () => expect(draftPower([], dinos)).toBe(0));
});

describe('formation and vignette', () => {
  it('places dinos behind the owner', () => {
    const o = { x: 0, z: 0 };
    for (let n = 1; n <= 5; n++) for (let i = 0; i < n; i++) expect(formationOffset(i, n, o).z).toBeLessThan(0);
  });
  it('vignette ramps with low hp', () => {
    expect(lowHpVignette(100, 100)).toBe(0);
    expect(lowHpVignette(40, 100)).toBe(0);
    expect(lowHpVignette(0, 100)).toBe(1);
    expect(lowHpVignette(20, 100)).toBeCloseTo(0.5);
  });
});

describe('plot border collision', () => {
  it('pushes a point out through the nearest side', () => {
    const p = plotLayout(1);
    const out = { x: 0, z: 0 };
    const moved = pushOutOfPlotSquare(p.x, p.z, p.x, p.z, p.rotY, 9.2, out);
    expect(moved).toBe(true);
    expect(Math.hypot(out.x - p.x, out.z - p.z)).toBeCloseTo(9.2, 5);
  });
  it('leaves outside points alone', () => {
    const p = plotLayout(0);
    const out = { x: 0, z: 0 };
    expect(pushOutOfPlotSquare(p.x + 30, p.z, p.x, p.z, p.rotY, 9.2, out)).toBe(false);
    expect(out.x).toBe(p.x + 30);
  });
  it('slides toward the closest edge', () => {
    const out = { x: 0, z: 0 };
    pushOutOfPlotSquare(8, 1, 0, 0, 0, 9.2, out);
    expect(out.x).toBeCloseTo(9.2);
    expect(out.z).toBeCloseTo(1);
  });
});
