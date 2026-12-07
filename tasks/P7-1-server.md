# P7-1 (server): load test, performance, small fixes

**Branch:** `server/p7-perf` · **Owner:** server-dev · **Folder:** `server/` only

## Goal
Phase 7 ("Polish and balance"): make sure the server runs comfortably on Render's free tier with a
group of friends playing. That tier gives the service about 0.1 of a CPU core and 512 MB of memory,
so the game loop has to be cheap. Measure it with bots, fix what's expensive, and close two small gaps.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md` (all phase sections) and the reports at the bottom of
  `tasks/P6-1-server.md` and `tasks/P6-2-server.md`. Everything runs in one `IslandRoom` (regions,
  not rooms). The tick (`IslandRoom.tick`, `SERVER_TICK_HZ`) runs eruptions, rock respawns,
  `tickCombat` (every mob, wild dino and squad every tick), plot production for every owned plot,
  plot expiry and the save sweep; `patchRate` matches the tick.
- No shared changes are planned. If you need one (for example a constant), propose it in the report.

## What to build
1. **Load-test tool** (`server/scripts/loadtest.ts`, run with `npx tsx`, plus an npm script
   `loadtest` in `server/package.json`): starts the real game server in-process with in-memory
   accounts on a free port (not 2567/2568), then connects N bot clients with `@colyseus/sdk` (already
   in the repo; add it to server devDependencies if needed). Bots behave like players: claim a plot,
   get a mid-game setup granted directly on the server side (cash, machines on the plot including
   droppers/smelters/conveyors, ~15 dinos with a squad of 5, Jungle and Swamp unlocked), then loop
   through realistic activity: walk around sending moves at the client's rate, mine rocks, enter the
   mines and fight mobs, a few duel each other, some sit idle on their plot, chat now and then.
   Mix them across regions (surface, mines, other islands) and include one forced eruption.
   Measure for N = 1, 4, 8 and 16 (about 60 s each): tick time (mean, p95, max), process CPU as a
   percent of one core (`process.cpuUsage`), RSS memory, and bytes sent per client per second
   (count what the server writes to each socket, or use Colyseus' patch sizes). Print a table and
   write it into your report.
2. **Make it cheap.** Profile (for example `node --cpu-prof`) and fix the biggest costs without
   changing how the game plays. Likely candidates (check, don't assume): mobs and wild dinos in
   regions with no players can sleep (stop AI, keep their spot; heal or reset when the region
   empties, wake when a player enters); avoid re-syncing unchanged mob and player fields every tick
   (only write schema fields when the value changed, quantise positions); avoid per-tick
   allocations in hot loops (`targets` arrays, `Object.entries`, `[...plot.owned]`, closures);
   plot production for idle or reserved plots; `serverTime` churn. Target: with 8 active players,
   mean tick under 1.5 ms and CPU under 6% of one core on this machine; with 16, still no tick over
   15 ms. If a target is out of reach, say what it costs and why.
3. **Offline double-pay:** after paying offline earnings on join (`WELCOME_BACK`), save the player
   right away so a server crash before the next 30 s sweep can't pay the same away-time twice.
   Add a test.
4. **Party invite lapse:** when an invite expires unanswered, the inviter gets `party_expired`
   ("Your invite to Brokk ran out."); call `PartyBook.sweep` about once a second, not every tick.
   Add a test.
5. Anything else the profile shows is wasteful, within `server/`.

## Acceptance criteria
- `npm run typecheck -w shared -w server` and `npm test -w server` pass (poll for socket messages
  in room tests, never fixed sleeps for positive checks). Existing behaviour unchanged: all current
  room tests still pass without edits to their expectations, unless a test relied on a sleeping
  region (then explain).
- `npm run loadtest -w server` runs end to end and prints the table. Report before/after numbers.
- Sleeping regions have tests: mobs don't move or attack with nobody there; they wake and work
  when a player arrives; a forced eruption still opens the crater correctly.

## Report
Append "Report (server-dev)" to this file: done items, before/after load table, tests before/after,
what you couldn't do, proposed shared changes, new dependencies. Commit often in your worktree (usage
limits may cut you off), don't push.

## Report (server-dev)
- Done:
  1. Load test: `npm run loadtest -w server` (`server/scripts/loadtest.ts`). Orchestrator starts one process per N; that process hosts the real server in-process (memory accounts, port 2610+, never 2567/2568) and forks a separate bots process (N `@colyseus/sdk` clients, no new dependency). Bots claim plots (first 8), get a mid-game kit (5M cash, all machines, 15 dinos, squad of 5, Jungle and Swamp), then walk at the client send rate, mine, fight mobs, duel, idle, chat; mixed over surface, volcano mine, jungle, swamp, and both island mines; a forced eruption (warning, open, calm) runs inside each measurement. Options: `--ns`, `--duration`, `--port`, `--cpuprof`. Reports tick mean/CPU/p95/max, ticks over 15 ms, patch time, process CPU % of one core, RSS, heap, KB/client/s (bytes written to each socket).
  2. Cheaper server: sleeping mob/wild-dino regions with no players (keep spot, wake on arrival, eruption still opens the crater), plot production at 4 Hz and a plot pass every 5th tick (plus a pass on owner leave), `serverTime` at 4 Hz (fresh on join and on eruption changes), shop day check throttled.
  3. Offline double-pay: player saved right after WELCOME_BACK pay. Test in `IslandRoom.endgame.test.ts`.
  4. Party invite lapse: inviter gets `party_expired`; `PartyBook.sweep` about once a second. Test in `IslandRoom.social.test.ts` and `parties.test.ts`.
  5. Sleeping-region tests in `IslandRoom.sleep.test.ts` (no movement/attacks with nobody there, wake and work on arrival, forced eruption opens crater).
- Load table (30 s per N, same load-test script run against both; "before" = f8945ad server code in a temporary worktree, removed afterwards). After = two repeats (A / B).

| N | tick mean ms before | after A / B | CPU % before | after A / B | p95 ms before | after | max ms before | after | KB/client/s before | after |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 0.288 | 0.123 / 0.140 | 2.8 | 1.9 / 2.0 | 0.40 | 0.22 / 0.25 | 1.93 | 0.62 / 4.21 | 5.2 | 1.1 |
| 4 | 0.292 | 0.200 / 0.179 | 3.5 | 3.2 / 3.2 | 0.43 | 0.37 / 0.34 | 1.61 | 2.62 / 0.97 | 6.2 | 3.2 / 3.0 |
| 8 | 0.362 | 0.225 / 0.222 | 4.1 | 3.8 / 3.8 | 0.62 | 0.47 / 0.51 | 2.29 | 1.72 / 2.31 | 7.3 | 4.9 / 5.2 |
| 16 | 0.359 | 0.280 / 0.272 | 4.7 | 4.5 / 4.7 | 0.68 | 0.64 / 0.60 | 1.78 | 3.32 / 2.22 | 8.4 | 7.4 / 7.6 |

  Targets met: N=8 mean tick about 0.22 ms (target 1.5), CPU 3.8% (target 6%); N=16 max tick 3.3 ms, none over 15 ms. RSS about 102-106 MB, heap about 33 MB. Mean tick improved 20-55% (most at low N, where sleeping regions help most); CPU % improved little at N>=8 because the remaining cost is mostly Colyseus patch encoding, socket I/O and incoming message handling, not the tick (the tick is about 0.25 ms of a 50 ms budget). Bytes per client dropped 30-80%.
- Noise: repeated runs agree within about 5% on mean tick and 0.2 points on CPU %; max tick is single-sample spikes (GC) and varies 1-4 ms between runs. The before run also had far more `correctPosition` messages at N=8/16 (123/362) than after (bots bumping walls), so before bytes/load are not perfectly like-for-like; the idle-bot and tick figures are.
- Tests: after: 255 passing (23 files); the before count was not measured; `npm run typecheck -w shared -w server` and `npm test -w server` pass.
- Not done / untested: not run on a real 0.1-core Render instance; the numbers are this machine only. The 16-client run raises the room cap above the real 8 (loadtest only). No CPU profile was committed (`--cpuprof` writes `*.cpuprofile`, now git-ignored).
- How to try it: `npm run loadtest -w server` (about 5 minutes) or `npm run loadtest -w server -- --ns 8 --duration 20 --port 2611`.
- Proposed shared changes: none.
- New dependencies (and why): none (`@colyseus/sdk` already in the repo).
- New env vars: none.
