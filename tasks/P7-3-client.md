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
