import { describe, expect, it } from 'vitest';
import { BUTTON_RANGE, PLOT_COUNT, PLOT_RESERVE_MS, plotLayout } from '@qztycoon/shared';
import { PlotRegistry, type Claimant, type PlotSlot } from './plots.js';

const slots = (): PlotSlot[] =>
  Array.from({ length: PLOT_COUNT }, () => ({ ownerId: '', ownerName: '', ownerColor: 0, reserved: false }));

function near(index: number, who: Partial<Claimant> = {}): Claimant {
  const p = plotLayout(index);
  return { sessionId: 's1', accountId: 'a1', name: 'Thorin', color: 0xff0000, plot: -1, x: p.spawnX, z: p.spawnZ, ...who };
}

describe('PlotRegistry', () => {
  it('claims a free plot when close enough', () => {
    const reg = new PlotRegistry(slots());
    expect(reg.claim(near(2), 2)).toEqual({ ok: true, plot: 2 });
    expect(reg.slots[2]).toMatchObject({ ownerId: 's1', ownerName: 'Thorin', ownerColor: 0xff0000 });
  });

  it('refuses bad indices, taken plots, a second plot, and claims from too far away', () => {
    const reg = new PlotRegistry(slots());
    expect(reg.claim(near(0), 99)).toEqual({ ok: false, code: 'plot_invalid' });
    expect(reg.claim(near(0), '1')).toEqual({ ok: false, code: 'plot_invalid' });
    const far = plotLayout(4);
    expect(reg.claim(near(0, { x: far.x + BUTTON_RANGE + 1, z: far.z }), 4)).toEqual({ ok: false, code: 'plot_too_far' });
    reg.claim(near(1), 1);
    expect(reg.claim(near(1, { sessionId: 's2', accountId: 'a2' }), 1)).toEqual({ ok: false, code: 'plot_taken' });
    expect(reg.claim(near(3, { plot: 1 }), 3)).toEqual({ ok: false, code: 'plot_already_own' });
  });

  it('holds a plot for its owner after they leave, then frees it', () => {
    const reg = new PlotRegistry(slots());
    reg.claim(near(5), 5);
    expect(reg.release({ sessionId: 's1', accountId: 'a1' }, 1000)).toBe(5);
    expect(reg.slots[5]).toMatchObject({ ownerId: '', ownerName: 'Thorin', reserved: true });
    // Someone else can't take it while it's held.
    expect(reg.claim(near(5, { sessionId: 's2', accountId: 'a2' }), 5)).toEqual({ ok: false, code: 'plot_taken' });
    // The owner comes back under a new session and gets it back.
    expect(reg.restore(near(0, { sessionId: 's3' }))).toBe(5);
    expect(reg.slots[5]).toMatchObject({ ownerId: 's3', reserved: false });

    reg.release({ sessionId: 's3', accountId: 'a1' }, 2000);
    expect(reg.expire(2000 + PLOT_RESERVE_MS - 1)).toEqual([]);
    expect(reg.expire(2000 + PLOT_RESERVE_MS)).toEqual([5]);
    expect(reg.slots[5]).toMatchObject({ ownerId: '', ownerName: '', reserved: false });
    expect(reg.restore(near(0, { sessionId: 's4' }))).toBe(-1);
  });
});
