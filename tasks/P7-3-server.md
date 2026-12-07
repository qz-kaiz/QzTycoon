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
