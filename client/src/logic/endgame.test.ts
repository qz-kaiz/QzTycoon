import { describe, expect, it } from 'vitest';
import { DINOS, ERUPTION_OPEN_MS, ERUPTION_WARNING_MS, LAVA_RAIN_FALL_MS, LAVA_RAIN_PUSH_MS, LAVA_RAIN_RADIUS, UPGRADES, speciesOfIsland, lavaDropsBetween, embersForReforge } from '@qztycoon/shared';
import {
  EruptionClock,
  badgeColors,
  dexReward,
  eruptionBanner,
  eruptionChip,
  emberCards,
  formatAway,
  formatClock,
  hatCards,
  incomeBreakdown,
  newDrops,
  flightProgress,
  pushPose,
  reforgeCardBody,
  reforgeConfirmTitle,
  reforgeEstimate,
  rumbleFor,
  startPush,
  welcomeBackText,
  showEmberButton,
  type PushPose,
} from './endgame';

describe('eruption text', () => {
  it('formats clocks rounding up', () => {
    expect(formatClock(47_000)).toBe('0:47');
    expect(formatClock(46_100)).toBe('0:47');
    expect(formatClock(14 * 60_000 + 2000)).toBe('14:02');
    expect(formatClock(-5)).toBe('0:00');
  });
  it('banners per phase and place', () => {
    expect(eruptionBanner('calm', 1000, false)).toBeNull();
    expect(eruptionBanner('warning', 47_000, false)?.text).toBe('The volcano is rumbling! The Crater Depths open in 0:47');
    expect(eruptionBanner('open', 151_000, false)?.text).toBe('ERUPTION! Crater open 2:31 · the crack in the Volcano Mine is glowing');
    const inside = eruptionBanner('open', 151_000, true)!.text;
    expect(inside.length).toBeLessThan(eruptionBanner('open', 151_000, false)!.text.length);
    expect(inside).toContain('2:31');
  });
  it('chip counts to the crater opening', () => {
    expect(eruptionChip('calm', 14 * 60_000 + 2000 - ERUPTION_WARNING_MS)).toBe('Eruption in 14:02');
    expect(eruptionChip('warning', 1000)).toBeNull();
    expect(eruptionChip('calm', 1000, false)).toBeNull();
  });
  it('rumbles hard on the volcano and lightly elsewhere', () => {
    expect(rumbleFor('calm', 'volcano')).toBe(0);
    expect(rumbleFor('warning', 'volcano')).toBeGreaterThan(rumbleFor('warning', 'jungle'));
    expect(rumbleFor('warning', 'volcano_mine')).toBe(rumbleFor('warning', 'volcano'));
    expect(rumbleFor('warning', 'swamp')).toBeGreaterThan(0);
  });
});

describe('EruptionClock', () => {
  it('ignores missing fields', () => {
    const c = new EruptionClock();
    c.update(undefined, undefined, undefined, undefined, 0);
    expect(c.known).toBe(false);
    expect(c.phase).toBe('calm');
    expect(c.endsInMs(100)).toBe(0);
  });
  it('counts down between patches and keeps smooth under small jitter', () => {
    const c = new EruptionClock();
    c.update('warning', 70_000, 10_000, 3, 1000);
    expect(c.endsInMs(1000)).toBe(60_000);
    expect(c.endsInMs(2000)).toBe(59_000);
    // a patch 1.1 s later reporting a slightly different server time does not jump the clock
    c.update('warning', 70_000, 11_200, 3, 2100);
    expect(c.endsInMs(2100)).toBeCloseTo(58_900, -1);
    // big disagreement re-anchors
    c.update('warning', 70_000, 20_000, 3, 2200);
    expect(c.endsInMs(2200)).toBe(50_000);
  });
  it('reports open elapsed time', () => {
    const c = new EruptionClock();
    c.update('open', 180_000, 0, 1, 0);
    expect(c.openElapsedMs(0)).toBe(0);
    c.update('open', 180_000, 150_000, 1, 0);
    expect(c.openElapsedMs(0)).toBe(ERUPTION_OPEN_MS - 30_000);
  });
});

describe('lava rain scheduling', () => {
  it('starts every drop exactly once across contiguous steps', () => {
    const cycle = 5;
    const seen: number[] = [];
    let prev: number | null = null;
    for (let e = 0; e <= 20_000; e += 33) {
      for (const d of newDrops(cycle, prev, e)) seen.push(d.i);
      prev = e;
    }
    expect(new Set(seen).size).toBe(seen.length);
    const expected = lavaDropsBetween(cycle, 0, 20_000 + LAVA_RAIN_FALL_MS - 33).map((d) => d.i);
    for (const i of expected) expect(seen).toContain(i);
  });
  it('first step picks up drops already in the air', () => {
    const ds = newDrops(2, null, 10_000);
    for (const d of ds) {
      expect(d.landAt).toBeGreaterThanOrEqual(10_000);
      expect(d.landAt).toBeLessThan(10_000 + LAVA_RAIN_FALL_MS);
    }
  });
  it('flight progress goes 0 to 1', () => {
    const d = { i: 0, x: 0, z: 0, landAt: 5000 };
    expect(flightProgress(d, 5000 - LAVA_RAIN_FALL_MS)).toBe(0);
    expect(flightProgress(d, 5000)).toBe(1);
    expect(flightProgress(d, 9000)).toBe(1);
  });
});

describe('lava push', () => {
  const out: PushPose = { x: 0, z: 0, hop: 0, done: false };
  it('ignores players out of reach', () => {
    expect(startPush(LAVA_RAIN_RADIUS + 1, 0, 0, 0, 0)).toBeNull();
  });
  it('slides the player away over the push time with a hop', () => {
    const p = startPush(1, 0, 0, 0, 1000)!;
    expect(p).not.toBeNull();
    expect(pushPose(p, 1000, out).x).toBeCloseTo(1);
    const mid = { ...pushPose(p, 1000 + LAVA_RAIN_PUSH_MS / 2, out) };
    expect(mid.x).toBeGreaterThan(1);
    expect(mid.hop).toBeGreaterThan(0.5);
    expect(mid.done).toBe(false);
    const end = pushPose(p, 1000 + LAVA_RAIN_PUSH_MS, out);
    expect(end.x).toBeCloseTo(p.toX);
    expect(end.hop).toBeCloseTo(0);
    expect(end.done).toBe(true);
    expect(Math.hypot(p.toX - p.fromX, p.toZ - p.fromZ)).toBeGreaterThan(1);
  });
});

describe('reforge text', () => {
  it('estimates Embers from net worth', () => {
    const owned = UPGRADES.map((u) => u.id);
    const n = reforgeEstimate(1e9, 0, []);
    expect(n).toBe(embersForReforge(1e9));
    expect(reforgeEstimate(0, 0, owned)).toBeGreaterThan(0);
  });
  it('writes the card and dialog', () => {
    const body = reforgeCardBody(31);
    expect(body).toContain('31 Embers');
    expect(body).toContain('+2% income each');
    expect(body).toContain('Keeps your dinos');
    expect(reforgeConfirmTitle(31)).toBe('Reforge for 31 Embers?');
    expect(reforgeConfirmTitle(1)).toBe('Reforge for 1 Ember?');
  });
});

describe('ember shop cards', () => {
  it('has owned, buyable and too poor states', () => {
    const cards = emberCards(22, ['ember_bellows']);
    const by = Object.fromEntries(cards.map((c) => [c.def.id, c]));
    expect(by.ember_bellows!.state).toBe('owned');
    expect(by.ember_bellows!.canBuy).toBe(false);
    expect(by.memory_stone!.state).toBe('buy');
    expect(by.memory_stone!.canBuy).toBe(true);
    expect(by.ember_anvil!.state).toBe('too_poor');
    expect(by.ember_anvil!.label).toBe('Need 3 more');
  });
  it('shows the button once Embers were earned or the forge is owned', () => {
    expect(showEmberButton(0, false)).toBe(false);
    expect(showEmberButton(5, false)).toBe(true);
    expect(showEmberButton(0, true)).toBe(true);
  });
});

describe('hat cards', () => {
  const jungle = speciesOfIsland('jungle');
  it('lists the plain cap and every hat with states', () => {
    const cards = hatCards(jungle, ['golden_helm'], 'leaf_crown');
    expect(cards[0]!.name).toBe('Plain cap');
    expect(cards[0]!.state).toBe('unlocked');
    const by = Object.fromEntries(cards.map((c) => [c.id, c.state]));
    expect(by.leaf_crown).toBe('worn');
    expect(by.golden_helm).toBe('unlocked');
    expect(by.lava_helm).toBe('locked');
    expect(by.ember_crown).toBe('locked');
  });
  it('plain cap is worn by default and a locked hat is never worn', () => {
    expect(hatCards([], [], '')[0]!.state).toBe('worn');
    expect(hatCards([], [], 'lava_helm').find((c) => c.id === 'lava_helm')!.state).toBe('locked');
  });
});

describe('dex rewards', () => {
  it('shows progress toward the reward', () => {
    const found = speciesOfIsland('jungle').slice(0, 23);
    const r = dexReward('jungle', found);
    expect(r.found).toBe(23);
    expect(r.complete).toBe(false);
    expect(r.text).toBe(`Jungle Isle: 23 / ${r.total} owned. Reward: +5% income, Leaf Crown, Leaf Badge`);
  });
  it('is complete when every species was found, and gives a badge', () => {
    const all = DINOS.filter((d) => d.home === 'swamp').map((d) => d.id);
    expect(dexReward('swamp', all).complete).toBe(true);
    expect(badgeColors(all)).toHaveLength(1);
    expect(badgeColors([])).toHaveLength(0);
  });
});

describe('welcome back', () => {
  it('formats the away time', () => {
    expect(formatAway(3 * 3_600_000 + 12 * 60_000)).toBe('3 h 12 min');
    expect(formatAway(45 * 60_000)).toBe('45 min');
    expect(formatAway(2 * 3_600_000)).toBe('2 h');
    expect(formatAway(29 * 3_600_000)).toBe('1 d 5 h');
  });
  it('adds the cap note only when time was cut', () => {
    const a = welcomeBackText(3 * 3_600_000 + 12 * 60_000, 3 * 3_600_000 + 12 * 60_000, 12_400_000);
    expect(a.body).toBe('While you were away (3 h 12 min) your forge made $12.4M.');
    expect(a.note).toBeNull();
    const b = welcomeBackText(10 * 3_600_000, 4 * 3_600_000, 5_000_000);
    expect(b.note).toBe("(machines run up to 4 hours while you're away)");
  });
});

describe('income breakdown', () => {
  it('multiplies the sources', () => {
    const v = incomeBreakdown(0, [], 10, ['ember_anvil']);
    expect(v.total).toBeCloseTo(1.2 * 1.5);
    expect(v.text).toBe('Income x1.80');
    expect(v.lines.map((l) => l.label)).toEqual(['Dino power', 'Dino-dex islands', 'Embers', 'Ember Anvil']);
    expect(incomeBreakdown(0, [], 0, []).text).toBe('Income x1.00');
  });
});
