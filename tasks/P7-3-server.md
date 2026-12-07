# P7-3 (server): squad dinos fight in their own styles

**Branch:** `server/p7-squads` · **Owner:** server-dev · **Folder:** `server/` only

## Goal
The final audit against the design doc found one combat rule that isn't built: "Squad dinos fight
with you. They attack whatever you attack and defend you when you're hit. Big dinos hit hard and
slowly, raptors are quick, flyers dive from above." Today the whole squad strikes once per
`SQUAD_ATTACK_MS` with the summed damage, credited to a random squad dino. Make each squad dino
attack on its own timer in its body type's style, with the same damage per second as now.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md` and your report in `tasks/P7-1-server.md`.
- **Shared contract (written, don't edit `shared/`):** `shared/src/combat.ts` now has
  `SquadStyle` ('heavy' | 'steady' | 'quick' | 'dive'), `SQUAD_STYLE_BY_BODY`, `SQUAD_STYLE_MS`
  (heavy 1600, steady 1000, quick 600, dive 1300), `squadStyle(id)`, `squadAttackMs(id)` and
  `squadHitDamage(id, copies)` (= `squadDinoDamage` scaled by the interval, so damage per second is
  unchanged; covered by a shared test). `SQUAD_ATTACK_MS` and `squadDinoDamage` stay.
- Current code: `IslandRoom.squadAttack` (one strike per `SQUAD_ATTACK_MS`, target from `rt.target`
  or a mob chasing the player; a player who gets hit by another player sets `vrt.target` to the
  attacker so the squad defends).

## What to build
1. Each squad dino has its own next-attack time (in the player's runtime, cleared when the squad
   changes, on region change and on knockout). Every tick, the squad's shared target is chosen as
   today; each dino whose timer is due and whose target is within `SQUAD_RANGE` of the player strikes
   with `squadHitDamage(id, copies)` and `kind: 'squad'`, `dino: id` in the `HIT` message. Stagger the
   first attacks a little so a fresh squad doesn't hit all at once (deterministic, e.g. by squad
   slot), and keep a dino's timer running between targets so switching targets can't reset it to
   attack faster.
2. After a kill, the remaining dinos stop and wait for the next target as today. Knockouts, theft,
   the 3x rule, party rules and mob loot behave exactly as now (they all go through `strike`).
3. Keep the network cost reasonable: at most one `HIT` per dino per attack; no extra state fields.

## Acceptance criteria
- `npm run typecheck -w shared -w server` and `npm test -w server` pass (poll for socket messages for
  positive checks; never fixed sleeps for them).
- Tests: a raptor attacks more often than a hunter over the same window, a flyer's hits carry its own
  id, total squad damage per second against a dummy target matches the old rate within rounding, the
  squad still defends its owner against a player who hits them, a party member is still never hit, and
  changing the squad mid-fight doesn't let a dino attack early.

## Report
Append "Report (server-dev)" to this file. Commit often in your worktree, don't push.

## Report (server-dev)
- Done: each squad dino now attacks on its own timer in `IslandRoom.squadAttack` (`rt.squadNext`, a per-dino next-attack map replacing `lastSquadAt`). Interval is `squadAttackMs(id)` and damage is `squadHitDamage(id, copies)`, sent as one `HIT` (`kind: 'squad'`, `dino: id`) per dino per attack. A dino with no timer gets its first hit 250 ms after a target appears, plus 150 ms per squad slot. Timers keep running between targets, and a late timer never bursts (`next` snaps to `now` if more than one interval behind). Timers are cleared on region change and knockout. When the squad changes, dinos that stay keep their timers (moving slots can't speed them up) and dropped dinos forget theirs, so a swapped-in dino starts with the fresh delay. After a kill the remaining dinos stop. Target choice, defend-on-hit, party refusal, theft and loot all still go through `strike`.
- Tests: `server/src/rooms/IslandRoom.squad.test.ts` (4 room tests, frozen clock, squad logic driven by hand, `until` polling for hits). They cover: raptor and flyer attack more often than the hunter; hits carry their own dino id and `squadHitDamage`; hit counts match the intervals; total damage per second matches the old rate; staggered first hits; a squad swap mid-fight doesn't make a dino attack early; the squad defends against a player who hits the owner; a party member is never hit. Full suite and typecheck pass.
- Not done / untested: not run against a real client. The squad can't be changed in the mine, so the swap test edits the squad directly and calls `refreshSquad`.
- How to try it: `npm test -w server`. In game, take a mixed squad into the mine and watch the `HIT` stream.
- Proposed shared changes: none.
- New dependencies (and why): none.
- New env vars: none.
