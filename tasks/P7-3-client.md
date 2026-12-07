# P7-3 (client): the Dino Barn and squad attack styles

**Branch:** `client/p7-barn` · **Owner:** client-dev · **Folder:** `client/` only

## Goal
Two things from the design doc that the final audit found missing on the client:
1. "Your plot is a dino park. Owned dinos wander your plot freely. To keep the game fast, up to
   about 20 roam at once (your strongest first) and the rest rest in a Dino Barn." There is no Dino
   Barn today: dinos beyond `PLOT_ROAM_MAX` simply aren't shown.
2. "Big dinos hit hard and slowly, raptors are quick, flyers dive from above." The server is being
   changed (in parallel, `tasks/P7-3-server.md`) so each squad dino attacks on its own timer and every
   `HIT` names the dino; the client should show each style.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md` and your reports at the bottom of `tasks/P7-1-client.md` and
  `tasks/P7-2-client.md`.
- **Shared contract (written, don't edit `shared/`):** `shared/src/combat.ts` has `SquadStyle`
  ('heavy' | 'steady' | 'quick' | 'dive'), `SQUAD_STYLE_BY_BODY`, `SQUAD_STYLE_MS`, `squadStyle(id)`,
  `squadAttackMs(id)`. Plot roaming: `PLOT_ROAM_MAX` (20) in `shared/src/dinos.ts`,
  `client/src/world/PlotDinos.ts`. Squad followers and lunges: `client/src/world/Squads.ts`
  (`lunge(owner, dino, tx, tz)`), HIT handling in `main.ts`.
- Until the server change lands, HITs arrive once a second with a random squad dino; your work must
  look right with both (it only reacts to HIT messages).

## What to build
1. **Dino Barn** on every claimed plot: a small cute barn (code-built like the other machines,
   warm wood, a dino-head sign) in a free corner of the plot that doesn't block walking paths, hover
   buttons or machine slots (check `PLOT_SLOTS` and the stress preview with a full plot). Its hover
   card says how many dinos are resting ("12 dinos resting. Your strongest 20 roam outside.") and
   lists the top few resting species; clicking it (or E) opens the Squad panel. Every few seconds,
   when the owner has more than `PLOT_ROAM_MAX` dinos, one roaming dino walks into the barn and a
   resting one walks out (purely cosmetic, so the park changes over time; the strongest still
   dominate). The barn appears for every plot owner (others see it too), with no barn content when
   nobody rests. Respect the quality/LOD rules from P7-2 (bake it with the plot's static meshes).
2. **Squad attack styles** on each `HIT` with `kind: 'squad'`: `heavy` = a slow wind-up and a big
   lunge with a ground thump (small dust ring, a light camera nudge for your own squad unless "reduce
   camera shake" is on); `quick` = a fast short dart in and out; `dive` = the flyer rises above the
   target and swoops down onto it, then flies back to its spot; `steady` = today's lunge. Keep the
   other squad dinos' idle wiggle. Use the existing hit sounds (pick a heavier one for `heavy` if one
   exists).
3. Previews: `?preview=barn` (a plot with 35 dinos, the barn and the swap animation),
   `?preview=squadstyles` (four dummies being attacked by one squad dino of each style in a loop).

## Acceptance criteria
- `npm run typecheck -w client`, `npm test -w client`, `npm run build -w client` pass; unit tests for
  the pure parts (barn resting list and swap choice, style per HIT).
- Headless check against the playtest server: a plot with more than 20 dinos (`/grant`) shows the
  barn with the right count, hovering it shows the card, clicking opens the Squad panel; in the
  Volcano Mine a squad with a hunter, a raptor and a flyer attacks a slime and each style plays
  (screenshots mid-attack). No console errors. Screenshots to `/mnt/project-files/phase7/`
  (network mount: trailing slash on the folder path, don't search the whole folder).

## Report
Append "Report (client-dev)" to this file. Commit often in your worktree, don't push.

## Report (client-dev)
- Done:
  - **Dino Barn** (`client/src/world/Barn.ts`, `logic/barn.ts`): a red barn with white trim, hay loft, hay bales and a dino-head sign, on every claimed plot (everyone sees it), at plot-local (-7.5, -1.0) on the left wall between the washer and the conveyor, door facing the plot centre. Built from the shared flagged `mat()` blocks, so the plot bakes it with its other static meshes (rebakes when the plot is claimed). It adds a keep-out circle to `PLOT_AVOID` so roaming dinos walk around it. Hover button 🦖 shows the resting count; the card says "15 dinos resting. Your strongest 20 roam outside. Napping: A, B, C and 12 more." Click or E opens the Squad panel for the owner; other players get a locked card ("Only the owner can open it").
  - **Roaming and resting** (`PlotDinos.setHerd`): the whole collection is ranked, the strongest `PLOT_ROAM_MAX` roam, the rest rest. Every 6 to 11 s (when someone rests) one of the weaker half of the roamers walks to the barn door and disappears inside, and one of the strongest resting dinos pops out. The barn count and species list follow the swaps. Cosmetic only; sending the same collection again changes nothing, a changed collection resets the swaps. `main.ts` and `dev/stress.ts` now call `setHerd(rankDinos(...))`.
  - **Squad attack styles** (`logic/squadStyle.ts`, `world/Squads.ts`, `main.ts` `onHit`): style comes from `squadStyle(h.dino)` (falls back to `steady`, today's lunge, when no dino is named). `heavy`: slow rear-up (leans back), stomp forward, ground thump with a dust burst and a ring, light camera nudge for your own squad (the "reduce camera shake" setting silences it), new `hit_heavy` sound. `quick`: a fast short dart in and out. `dive`: rises about 3.6 blocks above its spot, swoops onto the target, flies back, dust puff on landing. Other squad dinos still wiggle. The damage number, sparks and hit sound of a squad HIT now appear when the strike lands, not when the message arrives (the old once-a-second server and the per-dino server both work). A second strike by the same dino cuts the first short and fires its pending effects at once. If the squad is not visible the effects show immediately.
  - Previews: `?preview=barn` (35 dinos, 20 roam, 15 rest, all upgrades; `&view=card|close|top`, `&full=0` for a sparse plot, `&swap=1` for fast swaps, `&count=N`, `&cam=x,y,z`) and `?preview=squadstyles` (four slime dummies, one squad dino per style in a loop; `&only=heavy|steady|quick|dive`). Dev hook: `__dwarfland.hitLog` (last squad HITs with dino and style).
- Tests: client 218 passing (was 203; new `logic/barn.test.ts`: herd split, swap choice, card text, placement, style per HIT, style timing and shape). Typecheck, tests and build pass. Bundle entry 168.1 kB gzip (was 164.9).
- Headless check against the playtest server (Brokk, 35 dinos via `/grant`): the barn shows 15 resting and 20 roaming, hovering it shows the card, clicking opens the Squad panel. In the Volcano Mine with a tyrannosaurus (heavy), velociraptor (quick) and quetzalcoatlus (dive) attacking the Lava Golem, the HIT log shows all three styles and each plays. No console errors. Screenshots in `/mnt/project-files/phase7/` (1280x720): `p73-live-barn-hover.png`, `p73-live-barn-squad-panel.png`, `p73-live-heavy-1.png`, `p73-live-dive-0.png`, `p73-live-quick-2.png`, `p73-preview-barn.png`, `p73-preview-barn-door.png`, `p73-preview-squadstyles-heavy.png`, `p73-preview-squadstyles-dive.png`.
- Not done / untested:
  - Not tested against the new per-dino server (my worktree still has the once-a-second server); I judged the styles from the HIT messages I got. The 3 live styles were seen on the old server only.
  - Headless software GL runs at a few fps, so the live screenshots are single frames near, not exactly at, the strike peak (the dive screenshot shows the flyer next to the golem, not mid-swoop). The preview shots show the swoop and the reared heavy dino more clearly. I could not see the dust ring or camera nudge in a still frame; `steady` was not captured live (no steady dino in the squad), only in the preview loop.
  - The barn is tight on a fully built plot (washer above, conveyor below, Grand Forge pillars nearby); I looked at the top view and nothing overlaps, but the hover button (height 4.9) can sit close to the neighbouring buttons. Barn size was scaled to 0.88 to fit. Perf not re-measured; the barn adds roughly 60 static meshes per plot that are baked.
  - The barn card does not update while it is hovered during a swap until the next frame draw (fine in practice). Other players' barns show their resting count only after their dino list has reached us.
- How to try it: `npm run dev -w client`, then `?preview=barn`, `?preview=barn&view=card&full=0`, `?preview=squadstyles` (or `&only=heavy`). Live: claim a plot, give yourself 35 dinos, hover the barn on the left wall.
- Proposed shared changes: none. (Optional: a `steady` species in `SQUAD_STYLE_BY_BODY` is only duckbill and swimmer, so "steady" is rare in play.)
- New dependencies (and why): none.
