/**
 * Dwarfland week simulation (P7-1). Plays a casual player's first week, Reforges at the Grand
 * Forge, then plays a second run, using the game's real numbers and rules, and prints when each
 * milestone is reached next to the design doc's target pacing. See README.md.
 *
 *   npx tsx --tsconfig server/tsconfig.json tools/sim/week.ts [flags]
 *
 * Flags (all optional):
 *   --seed=1                   random seed (fossils, monster loot, wild dinos); same seed, same output
 *   --minutes=45 --sessions=2  schedule: minutes per session, sessions per day
 *   --starts=16,19.5           session start times (hours after midnight); default from --sessions
 *   --days=14                  give up on the first run after this many days
 *   --days2=7                  days the second run (after the Reforge) lasts
 *   --plot=0                   which plot the player claims (0..7; changes walking distances)
 *   --ember-order=a,b,...      Ember shop buying order (default: sim.ts POLICY.emberOrder)
 *   --trace                    log every decision (purchases, trips, dinos...)
 *   --sweep=<knob>[:v1,v2,...] run once per value of one knob (or `seed`) and print milestone days
 *   --seeds=5                  with --sweep: each row is the median of seeds --seed .. --seed+4
 *   Knobs: see knobs.ts and README.md (--ore, --prices, --fossil, --gate.jungle, --forge, ...).
 *
 * PLAYER MODEL ASSUMPTIONS (details in README.md; numbers in estimate.ts TIMING, sim.ts POLICY,
 * combat.ts and world.ts):
 *  - Schedule: `sessions` sessions of `minutes` a day, starting 3.5 h apart, the last at 19:30
 *    (two sessions: 16:00 and 19:30). Offline in between: the real offline earnings (25% speed,
 *    4 h cap, nothing under 1 min), and the plot keeps working for the 60 s it is held after leaving.
 *  - Online, the clock moves in small steps (a swing sequence, a walk leg, a fight); the plot runs the
 *    real server tick (droppers, furnace queue and rate, auto-collector) once per simulated second.
 *  - Mining by hand: the real rock HP, pickaxe damage and tier, 0.42 s per swing (MINE_SWING_MS plus
 *    5%), 0.4 s per rock to re-aim and pick up, real backpack size and rock respawn times. Rocks are
 *    picked greedily by value per second (walk + wait + fight + swing), counting fossils, loot and
 *    ores still to be discovered. Rocks are not shared with other players (except in the crater).
 *  - Walking: real walking speed (8 blocks/s) at 80% efficiency, straight lines with detours around
 *    the volcano, the outer islands' landmark and through the mines' wall gaps (APPROXIMATION).
 *    Riding (Saddle Workshop + a Rare-or-better big dino) is 1.6x on surfaces.
 *  - Fights are resolved from damage per second (APPROXIMATION, combat.ts): the player's best weapon
 *    plus squad damage at 80%, against every monster guarding a rock at once. The player never starts
 *    a fight that would cost more than 70% of its health and waits for health to regenerate first.
 *  - Spending (sim.ts POLICY): the Grand Forge as soon as it can be bought; comfort items (borders,
 *    auto-collector, weapons, saddles) once they cost under 2 minutes of income; everything else by
 *    least (time to afford + payback time) over purchase plans (an upgrade with the prerequisites
 *    and furnace upgrades it needs, a boat ticket alone or with what it unlocks).
 *  - Dinos and fossils are valued in power: the income bonus it adds over an hour, plus a bonus
 *    while the next island's power gate is unmet, plus 2 minutes of income for a new species.
 *    Real fossil rolls (by ore, with pity and Lucky Pick), revive every complete set, craft the set
 *    with the best power per bone dust (saving dust for it), the real daily shop (bought when worth
 *    its price and under half of cash), taming wild dinos it can safely beat, duplicates level up.
 *    The squad is always the 5 strongest dinos.
 *  - Other players (`--others`, default 2): they share the crater's Magma Core rocks and tame wild
 *    dinos too (a standing wild dino is taken by one of them within 10 min / others on average).
 *  - Eruptions: when its pickaxe can mine Magma Core and the crater opens during a session, it goes.
 *  - Reforge right after building the Grand Forge; Embers buy Ember items in POLICY.emberOrder.
 *  - Not modelled: PvP (theft, raids, crater fights), parties, lava bombs, other players on the
 *    islands' rocks, lag, breaks, menus, chat, learning the game, and a player's mistakes
 *    (`--idle` adds time spent on other things).
 */
import { DINO_COUNT, EMBER_ITEM_BY_ID, ISLANDS } from '@qztycoon/shared';
import { Sim, fmt, POLICY, type DayRow, type Milestone, type PowerBreakdown, type SimOptions, type SimResult } from './sim.js';
import { KNOB_FLAGS, ORIG, SCALE_KNOBS, applyKnobs, defaultKnobs, defaultSweepValues, describeKnobs, type Knobs } from './knobs.js';

const DAY_S = 86_400;

// ---------------------------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------------------------

interface Cli {
  knobs: Knobs;
  seed: number;
  plot: number;
  starts: number[] | null;
  maxDays: number;
  days2: number;
  trace: boolean;
  /** Sweeps: each row is the median of this many seeds, from --seed on. */
  seeds: number;
  /** Ember shop buying order after the Reforge. */
  emberOrder: string[];
  sweep: { key: keyof Knobs | 'seed'; flag: string; values: number[] | null } | null;
}

function fail(msg: string): never {
  console.error(`week.ts: ${msg}`);
  process.exit(2);
}

function num(flag: string, v: string): number {
  const n = Number(v);
  if (v.trim() === '' || !Number.isFinite(n)) fail(`--${flag} needs a number, got "${v}"`);
  return n;
}

function parseArgs(argv: string[]): Cli {
  const cli: Cli = { knobs: defaultKnobs(), seed: 1, plot: 0, starts: null, maxDays: 14, days2: 7, trace: false, seeds: 1, emberOrder: [...POLICY.emberOrder], sweep: null };
  for (const arg of argv) {
    if (!arg.startsWith('--')) fail(`unexpected argument "${arg}"`);
    const eq = arg.indexOf('=');
    const flag = eq < 0 ? arg.slice(2) : arg.slice(2, eq);
    const val = eq < 0 ? '' : arg.slice(eq + 1);
    if (flag === 'help' || flag === 'h') {
      printHelp();
      process.exit(0);
    }
    if (flag === 'trace') cli.trace = true;
    else if (flag === 'seed') cli.seed = Math.trunc(num(flag, val));
    else if (flag === 'seeds') cli.seeds = Math.max(1, Math.trunc(num(flag, val)));
    else if (flag === 'ember-order') {
      cli.emberOrder = val.split(',').map((x) => x.trim()).filter((x) => x !== '');
      for (const id of cli.emberOrder) if (!EMBER_ITEM_BY_ID.has(id)) fail(`--ember-order: unknown Ember item "${id}" (${[...EMBER_ITEM_BY_ID.keys()].join(', ')})`);
    }
    else if (flag === 'plot') cli.plot = Math.max(0, Math.min(7, Math.trunc(num(flag, val))));
    else if (flag === 'days') cli.maxDays = Math.max(1, Math.trunc(num(flag, val)));
    else if (flag === 'days2') cli.days2 = Math.max(0, Math.trunc(num(flag, val)));
    else if (flag === 'starts') cli.starts = val.split(',').map((s) => num(flag, s));
    else if (flag === 'sweep') {
      const [name, list] = val.split(':') as [string, string | undefined];
      const key = name === 'seed' ? 'seed' : KNOB_FLAGS[name];
      if (!key) fail(`--sweep: unknown knob "${name}" (knobs: seed, ${Object.keys(KNOB_FLAGS).join(', ')})`);
      cli.sweep = { key, flag: name, values: list ? list.split(',').map((s) => num(name, s)) : null };
    } else if (KNOB_FLAGS[flag]) {
      cli.knobs[KNOB_FLAGS[flag]] = num(flag, val);
    } else fail(`unknown flag --${flag} (try --help)`);
  }
  if (cli.knobs.minutes <= 0 || cli.knobs.sessions < 1) fail('--minutes must be > 0 and --sessions >= 1');
  cli.knobs.sessions = Math.trunc(cli.knobs.sessions);
  return cli;
}

function printHelp(): void {
  const src = (process.argv[1] ?? '').endsWith('week.ts') ? process.argv[1]! : 'tools/sim/week.ts';
  console.log(`Usage: npx tsx --tsconfig server/tsconfig.json ${src.includes('tools/sim') ? 'tools/sim/week.ts' : src} [flags]`);
  console.log('  --seed=N --minutes=M --sessions=S --starts=h1,h2 --days=N --days2=N --plot=P --trace');
  console.log('  --sweep=<knob>[:v1,v2,...]');
  console.log(`  knobs: ${Object.keys(KNOB_FLAGS).map((f) => `--${f}`).join(' ')}`);
  console.log(`  scale knobs (1 = today): ${[...SCALE_KNOBS].join(', ')}`);
}

/** Session start hours: `n` sessions 3.5 h apart, the last one at 19:30 (16:00 and 19:30 for two). */
export function defaultStarts(n: number, minutes: number): number[] {
  const gap = Math.max(3.5, minutes / 60 + 0.5);
  const last = 19.5;
  const out: number[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(Math.max(0, last - gap * i));
  // Squeeze into the day if there are many long sessions.
  if (out[0]! < 7 && n > 1) {
    const g = (last - 7) / (n - 1);
    return Array.from({ length: n }, (_, i) => 7 + g * i);
  }
  return out;
}

function simOptions(cli: Cli, knobs: Knobs): SimOptions {
  return {
    knobs,
    seed: cli.seed,
    plot: cli.plot,
    starts: cli.starts ?? defaultStarts(knobs.sessions, knobs.minutes),
    maxDays: cli.maxDays,
    days2: cli.days2,
    emberOrder: cli.emberOrder,
    trace: cli.trace,
  };
}

// ---------------------------------------------------------------------------------------------
// Milestones and targets
// ---------------------------------------------------------------------------------------------

interface TimelineRow {
  key: string;
  label: (k: Knobs) => string;
  /** Target days [first, last] from the design doc, or null (no target, shown for information). */
  target: [number, number] | null;
  run: 1 | 2;
}

const TIMELINE: TimelineRow[] = [
  { key: 'first_dropper', label: () => 'First dropper', target: [1, 1], run: 1 },
  { key: 'first_dino', label: () => 'First dino', target: [1, 1], run: 1 },
  { key: 'first_mine', label: () => 'First mine trip', target: [1, 1], run: 1 },
  { key: 'first_epic', label: () => 'First Epic dino', target: null, run: 1 },
  { key: 'power_jungle', label: (k) => `${k.gateJungle.toLocaleString('en-US')} power`, target: [2, 3], run: 1 },
  { key: 'ticket_jungle', label: (k) => `Jungle ticket (${fmtCash(k.ticketJungle)})`, target: [2, 3], run: 1 },
  { key: 'borders', label: () => 'Plot borders', target: [2, 3], run: 1 },
  { key: 'saddle_workshop', label: () => 'Saddle Workshop', target: [2, 3], run: 1 },
  { key: 'enchanter', label: () => 'Enchanter', target: null, run: 1 },
  { key: 'first_eruption', label: () => 'First eruption run', target: null, run: 1 },
  { key: 'power_swamp', label: (k) => `${k.gateSwamp.toLocaleString('en-US')} power`, target: [4, 5], run: 1 },
  { key: 'ticket_swamp', label: (k) => `Swamp ticket (${fmtCash(k.ticketSwamp)})`, target: [4, 5], run: 1 },
  { key: 'first_legendary', label: () => 'First Legendary dino', target: [4, 5], run: 1 },
  { key: 'first_mythic', label: () => 'First Mythic dino', target: [4, 5], run: 1 },
  { key: 'all_droppers', label: () => 'Every ore automated', target: [6, 7], run: 1 },
  { key: 'grand_forge', label: (k) => `Grand Forge (${fmtCash(forgePrice(k))})`, target: [6, 7], run: 1 },
  { key: 'reforge', label: () => 'First Reforge', target: [6, 7], run: 1 },
  { key: 'first_dropper', label: () => 'Run 2: first dropper', target: null, run: 2 },
  { key: 'all_droppers', label: () => 'Run 2: every ore automated', target: null, run: 2 },
  { key: 'grand_forge', label: () => 'Run 2: Grand Forge', target: null, run: 2 },
];

/** The milestones a sweep prints (short column names). */
const SWEEP_COLS: { key: string; run: 1 | 2; head: string }[] = [
  { key: 'first_dropper', run: 1, head: 'drop' },
  { key: 'first_mine', run: 1, head: 'mine' },
  { key: 'power_jungle', run: 1, head: 'P-jun' },
  { key: 'ticket_jungle', run: 1, head: 'Jungle' },
  { key: 'saddle_workshop', run: 1, head: 'saddle' },
  { key: 'power_swamp', run: 1, head: 'P-swa' },
  { key: 'ticket_swamp', run: 1, head: 'Swamp' },
  { key: 'first_legendary', run: 1, head: 'Legnd' },
  { key: 'first_mythic', run: 1, head: 'Mythc' },
  { key: 'all_droppers', run: 1, head: 'allAut' },
  { key: 'grand_forge', run: 1, head: 'Forge' },
];

function forgePrice(k: Knobs): number {
  return k.forge > 0 ? k.forge : (ORIG.price.get('grand_forge') ?? 0) * k.prices;
}

function fmtCash(n: number): string {
  return `$${fmt(n)}`;
}

function hm(seconds: number): string {
  const m = Math.round(seconds / 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

function clock(t: number): string {
  const s = t - Math.floor(t / DAY_S) * DAY_S;
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
}

function verdict(day: number | null, target: [number, number] | null): string {
  if (!target) return '';
  if (day === null) return 'NOT REACHED  <<';
  const [lo, hi] = target;
  if (day >= lo && day <= hi) return 'on target';
  if (day < lo) return lo - day > 1 ? `${lo - day} days EARLY  <<` : '1 day early';
  return day - hi > 1 ? `${day - hi} days LATE  <<` : '1 day late';
}

function targetText(t: [number, number] | null): string {
  if (!t) return '';
  return t[0] === t[1] ? `day ${t[0]}` : `day ${t[0]}-${t[1]}`;
}

function pad(s: string, n: number): string {
  return s.length >= n ? s : s + ' '.repeat(n - s.length);
}
function lpad(s: string, n: number): string {
  return s.length >= n ? s : ' '.repeat(n - s.length) + s;
}

// ---------------------------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------------------------

function milestoneOf(res: SimResult, key: string, run: 1 | 2): Milestone | null {
  return (run === 1 ? res.milestones.get(key) : res.milestones2.get(key)) ?? null;
}

function printTimeline(res: SimResult, k: Knobs): void {
  const reforge = res.milestones.get('reforge');
  console.log('MILESTONES (day N = calendar day of the week; "into the day" = play time that day; total = play since the start)');
  console.log(`  ${pad('milestone', 30)} ${pad('when', 9)} ${pad('clock', 6)} ${lpad('into day', 9)} ${lpad('total', 8)}   ${pad('target', 9)} verdict`);
  for (const row of TIMELINE) {
    const m = milestoneOf(res, row.key, row.run);
    let when = '-';
    let extra = '';
    if (m) {
      when = `day ${m.day}`;
      if (row.run === 2 && reforge) {
        const days = (m.t - reforge.t) / DAY_S;
        const play = (m.play - reforge.play) / 3600;
        extra = `   (${days.toFixed(1)} days, ${play.toFixed(1)} h of play after the Reforge)`;
      }
    }
    const v = row.run === 2 && row.key === 'grand_forge' ? secondRunVerdict(res) : verdict(m ? m.day : null, row.target);
    console.log(
      `  ${pad(row.label(k), 30)} ${pad(when, 9)} ${pad(m ? clock(m.t) : '', 6)} ${lpad(m ? hm(m.dayPlay) : '', 9)} ${lpad(m ? `${(m.play / 3600).toFixed(1)} h` : '', 8)}   ${pad(targetText(row.target), 9)} ${v}${extra}`,
    );
  }
}

function secondRunVerdict(res: SimResult): string {
  const gf1 = res.milestones.get('grand_forge');
  const gf2 = res.milestones2.get('grand_forge');
  const rf = res.milestones.get('reforge');
  if (!gf1 || !rf) return '';
  if (!gf2) return 'not reached in --days2  <<';
  const play1 = gf1.play;
  const play2 = gf2.play - rf.play;
  const ratio = play2 / play1;
  return ratio < 1 ? `faster: ${(ratio * 100).toFixed(0)}% of the first run's play time` : `SLOWER than the first run (${(ratio * 100).toFixed(0)}%)  <<`;
}

/** What held progress back: cash in hand when each power gate opened, and the wait for the Grand Forge. */
function printPacing(res: SimResult, k: Knobs): void {
  console.log('WHAT PACES THE RUN');
  for (const [island, gate, ticket] of [
    ['Jungle', 'power_jungle', k.ticketJungle],
    ['Swamp', 'power_swamp', k.ticketSwamp],
  ] as const) {
    const g = res.milestones.get(gate);
    const t = res.milestones.get(`ticket_${island.toLowerCase()}`);
    if (!g) {
      console.log(`  ${island}: power gate not met.`);
      continue;
    }
    const wait = t ? (t.play - g.play) / 60 : null;
    console.log(
      `  ${island}: power gate met on day ${g.day} (${(g.play / 3600).toFixed(1)} h of play) holding ${fmtCash(g.cash)}; the ${fmtCash(ticket)} ticket is ` +
        `${((ticket / Math.max(1, g.cash)) * 100).toFixed(g.cash > ticket * 100 ? 2 : 0)}% of that${wait !== null ? `, bought ${wait.toFixed(0)} min of play later` : ''}.`,
    );
  }
  const ready = res.milestones.get('forge_ready');
  const gf = res.milestones.get('grand_forge');
  if (ready) {
    console.log(
      `  Grand Forge: every requirement met on day ${ready.day} (${(ready.play / 3600).toFixed(1)} h of play) holding ${fmtCash(ready.cash)}; ` +
        (gf ? `built ${((gf.play - ready.play) / 60).toFixed(0)} min of play later (day ${gf.day}).` : 'not affordable before the end.'),
    );
  }
}

function printDays(days: DayRow[]): void {
  console.log('PER DAY (end of the day)');
  console.log(
    `  ${lpad('day', 3)} ${lpad('run', 3)} ${lpad('cash', 8)} ${lpad('machines/s', 10)} ${lpad('earned/s', 9)} ${lpad('offline', 8)} ${lpad('net worth', 9)} ${lpad('power', 7)} ${lpad('dinos', 6)} ${lpad('species', 7)} ${lpad('dex', 7)} ${lpad('embers', 6)} ${lpad('played', 7)}`,
  );
  for (const d of days) {
    console.log(
      `  ${lpad(String(d.day), 3)} ${lpad(String(d.run), 3)} ${lpad(fmtCash(d.cash), 8)} ${lpad(fmtCash(d.machinePerSec), 10)} ${lpad(fmtCash(d.earnedPerPlaySec), 9)} ${lpad(fmtCash(d.offline), 8)} ${lpad(fmtCash(d.netWorth), 9)} ${lpad(Math.round(d.power).toLocaleString('en-US'), 7)} ${lpad(String(d.copies), 6)} ${lpad(String(d.species), 7)} ${lpad(`${d.found}/${DINO_COUNT}`, 7)} ${lpad(String(d.embers), 6)} ${lpad(`${d.playHours.toFixed(1)} h`, 7)}`,
    );
  }
  console.log('  machines/s = what the plot makes per second at full speed (all multipliers); earned/s = cash earned');
  console.log('  per second of play that day (hand mining, machines, monster cash; offline pay is the next column);');
  console.log('  dinos = copies owned (levels), species = species owned, dex = species ever found.');
}

function printSpend(title: string, spend: Map<string, number>, top: number): void {
  const total = [...spend.values()].reduce((s, v) => s + v, 0);
  const rows = [...spend.entries()].sort((a, b) => b[1] - a[1]);
  console.log(`${title} (total ${fmtCash(total)}; top ${Math.min(top, rows.length)} of ${rows.length})`);
  for (const [name, v] of rows.slice(0, top)) {
    console.log(`  ${pad(name, 28)} ${lpad(fmtCash(v), 9)} ${lpad(`${((v / Math.max(1, total)) * 100).toFixed(1)}%`, 6)}`);
  }
}

function printStats(res: SimResult): void {
  const s = res.stats;
  console.log('ACTIVITY (both runs)');
  console.log(
    `  trips ${s.trips}, rocks broken ${s.rocks}, monsters killed ${s.kills}, knockouts ${s.knockouts}, wild dinos tamed ${s.tames}, ` +
      `eruption runs ${s.craterRuns} (${s.magma} Magma Core), fossil pieces ${s.fossils}, crafted pieces ${s.crafted}, revives ${s.revives}, shop dinos ${s.shopBuys}`,
  );
  const share = (b: PowerBreakdown) => {
    const tot = Math.max(1, b.fossil + b.tame + b.shop);
    return `fossils ${((b.fossil / tot) * 100).toFixed(0)}%, wild tames ${((b.tame / tot) * 100).toFixed(0)}%, dino shop ${((b.shop / tot) * 100).toFixed(0)}%`;
  };
  const pj = res.powerAt.get('power_jungle');
  const ps = res.powerAt.get('power_swamp');
  console.log(
    `  power from: ${share(res.powerBy)} (all)${pj ? `; at the Jungle gate: ${share(pj)}` : ''}${ps ? `; at the Swamp gate: ${share(ps)}` : ''}`,
  );
  if (res.milestones.has('reforge')) {
    console.log(
      `  Reforge at net worth ${fmtCash(res.reforgeNetWorth)} -> ${res.reforgeEmbers} Embers; Ember items: ${res.emberItems.length > 0 ? res.emberItems.join(', ') : 'none'}`,
    );
  }
}

function runOnce(cli: Cli, knobs: Knobs): { res: SimResult; ms: number } {
  const t0 = Date.now();
  const sim = new Sim(simOptions(cli, knobs));
  const res = sim.runAll();
  return { res, ms: Date.now() - t0 };
}

function report(cli: Cli): void {
  const { res, ms } = runOnce(cli, cli.knobs);
  const k = cli.knobs;
  const starts = simOptions(cli, k).starts;
  console.log(`Dwarfland week simulation  seed ${cli.seed}, plot ${cli.plot}, ${describeKnobs(k)}`);
  console.log(
    `Schedule: ${starts.length} x ${k.minutes} min a day, starting ${starts.map((h) => clock(h * 3600)).join(' and ')}; ` +
      `machines earn ${(res.machineWeight).toFixed(2)}x per second of play counting offline pay; ` +
      `${k.others} other players around (crater rocks, wild dinos)${k.idle > 0 ? `; ${Math.round(k.idle * 100)}% of each session idle` : ''}.`,
  );
  console.error(`(simulated in ${(ms / 1000).toFixed(1)} s)`);
  console.log(`Islands: Jungle gate ${ISLANDS.jungle.powerGate.toLocaleString('en-US')} power + ${fmtCash(ISLANDS.jungle.ticket)}, Swamp gate ${ISLANDS.swamp.powerGate.toLocaleString('en-US')} power + ${fmtCash(ISLANDS.swamp.ticket)}.`);
  console.log('');
  printTimeline(res, k);
  console.log('');
  printPacing(res, k);
  console.log('');
  printDays(res.days);
  console.log('');
  printSpend('TOP PURCHASES, RUN 1', res.spend1, 12);
  if (res.spend2.size > 0) {
    console.log('');
    printSpend('TOP PURCHASES, RUN 2', res.spend2, 8);
  }
  console.log('');
  printStats(res);
}

// ---------------------------------------------------------------------------------------------
// Sweep
// ---------------------------------------------------------------------------------------------

/** A sweep cell: milestone time as day + share of that day's play already played (3.4 = day 3, 40% in). */
interface RunNums {
  cols: (number | null)[];
  gfPlay: number | null;
  run2Days: number | null;
  run2Play: number | null;
  embers: number;
}

function runNums(res: SimResult): RunNums {
  const pos = (m: Milestone | undefined) => (m ? m.day + Math.min(0.99, m.dayPlay / Math.max(1, res.playPerDay)) : null);
  const gf = res.milestones.get('grand_forge');
  const rf = res.milestones.get('reforge');
  const gf2 = res.milestones2.get('grand_forge');
  return {
    cols: SWEEP_COLS.map((c) => pos(c.run === 1 ? res.milestones.get(c.key) : res.milestones2.get(c.key))),
    gfPlay: gf ? gf.play / 3600 : null,
    run2Days: gf2 && rf ? (gf2.t - rf.t) / DAY_S : null,
    run2Play: gf2 && rf ? (gf2.play - rf.play) / 3600 : null,
    embers: res.reforgeEmbers,
  };
}

/** Median, counting "not reached" (null) as later than everything; null if most runs didn't reach it. */
function median(xs: (number | null)[]): number | null {
  const v = xs.map((x) => (x === null ? Infinity : x)).sort((a, b) => a - b);
  const m = v.length % 2 === 1 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2;
  return Number.isFinite(m) ? m : null;
}

function medianNums(runs: RunNums[]): RunNums {
  return {
    cols: SWEEP_COLS.map((_, i) => median(runs.map((r) => r.cols[i]!))),
    gfPlay: median(runs.map((r) => r.gfPlay)),
    run2Days: median(runs.map((r) => r.run2Days)),
    run2Play: median(runs.map((r) => r.run2Play)),
    embers: median(runs.map((r) => r.embers)) ?? 0,
  };
}

function dayCell(x: number | null): string {
  if (x === null) return '-';
  return `${Math.floor(x)}.${Math.min(9, Math.floor((x - Math.floor(x)) * 10))}`;
}
const dec = (x: number | null) => (x === null ? '-' : x.toFixed(1));

function sweepRow(label: string, n: RunNums): string {
  return `  ${lpad(label, 12)} ${n.cols.map((c) => lpad(dayCell(c), 6)).join(' ')} ${lpad(dec(n.gfPlay), 6)} ${lpad(dec(n.run2Days), 6)} ${lpad(dec(n.run2Play), 6)} ${lpad(String(Math.round(n.embers)), 6)}`;
}

function sweep(cli: Cli): void {
  const sw = cli.sweep!;
  const key = sw.key;
  const values = sw.values ?? (key === 'seed' ? [1, 2, 3, 4, 5] : defaultSweepValues(key, cli.knobs));
  const scale = key !== 'seed' && SCALE_KNOBS.has(key);
  const seeds = key === 'seed' ? [0] : Array.from({ length: cli.seeds }, (_, i) => cli.seed + i);
  const seedText = key === 'seed' ? '' : seeds.length > 1 ? `median of seeds ${seeds[0]}-${seeds[seeds.length - 1]}, ` : `seed ${cli.seed}, `;
  console.log(`SWEEP --${sw.flag}  (${seedText}knobs: ${describeKnobs(cli.knobs)})`);
  console.log('Cells: day.d = calendar day, then tenths of that day\'s play time already played (3.4 = day 3, 40% into its play); "-" = not reached.');
  console.log(
    `  ${lpad(sw.flag, 12)} ${SWEEP_COLS.map((c) => lpad(c.head, 6)).join(' ')} ${lpad('GF h', 6)} ${lpad('run2', 6)} ${lpad('run2 h', 6)} ${lpad('embers', 6)}`,
  );
  const all: RunNums[] = [];
  for (const v of values) {
    const knobs: Knobs = key === 'seed' ? { ...cli.knobs } : { ...cli.knobs, [key]: v };
    const runs = (key === 'seed' ? [v] : seeds).map((seed) => runNums(runOnce({ ...cli, seed }, knobs).res));
    const n = medianNums(runs);
    all.push(...runs);
    const label = key === 'seed' ? String(v) : scale ? `x${v}` : v >= 1e5 ? `${key.startsWith('ticket') || key === 'forge' ? '$' : ''}${fmt(v)}` : String(v);
    console.log(sweepRow(label, n));
  }
  if (key === 'seed' && all.length > 1) console.log(sweepRow('median', medianNums(all)));
  console.log('  Columns: first dropper, first mine trip, Jungle power gate met, Jungle ticket, Saddle Workshop, Swamp power gate,');
  console.log('  Swamp ticket, first Legendary, first Mythic, every ore automated, Grand Forge; GF h = hours of play to the');
  console.log('  Grand Forge; run2 = days (and hours of play) from the Reforge to the second Grand Forge; embers = from the Reforge.');
  // Leave the shared tables as they were.
  applyKnobs(cli.knobs);
}

// ---------------------------------------------------------------------------------------------

const cli = parseArgs(process.argv.slice(2));
const started = Date.now();
if (cli.sweep) {
  sweep(cli);
  console.error(`(sweep took ${((Date.now() - started) / 1000).toFixed(1)} s)`);
} else report(cli);
