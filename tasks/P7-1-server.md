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
