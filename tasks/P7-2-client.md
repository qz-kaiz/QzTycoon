# P7-2 (client): effects pass, performance with a full server, bundle split

**Branch:** `client/p7-polish` · **Owner:** client-dev · **Folder:** `client/` only

## Goal
Second half of Phase 7 on the client. The plan asks for an "effects pass" and a "performance check
with many dinos and players on screen". The design doc names the moments that should feel great:
"a fossil set clicking together into a living dino, coins flying into a hover button, a dropper's
first ore block, the eruption warning, and a stolen dino teleporting away in a puff." Also split the
bundle so the first load is lighter, and fix a few small things from the last playtest.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md` (every phase section, especially "Phase 7 status") and your
  report at the bottom of `tasks/P7-1-client.md`. Existing effects: `world/Fx.ts`, `world/BoneFx.ts`,
  `world/WeaponFx.ts`, `world/eruptionFx.ts`, the coin fly-in in `ui/Hud.tsx` (`.coinFx`), the audio
  in `client/src/audio/` (hook new moments to sounds that already exist; add a sound only if a
  moment has none). Quality settings (Low/Medium/High, effects density) are in your P7-1 work: new
  effects must respect them.
- A full server is 8 players. Each plot shows up to `PLOT_ROAM_MAX` roaming dinos (client-side,
  `world/PlotDinos.ts`); dino geometry is cached per species (`entities/dino/DinoModel.ts`). Squads
  follow players in mines, mobs and wild dinos live in their regions.
- No shared changes are planned; propose any in your report. No new dependencies without a reason.

## What to build
1. **The five moments:**
   - **Revive:** at the Fossil Lab the pieces fly together into a skeleton outline, snap with a
     flash and a shock ring, then the dino pops out with confetti in its rarity colour (bigger and
     longer for Legendary/Mythic), with the fanfare that exists.
   - **Buying:** coins fly from the cash counter into the hover button you bought, the button
     squashes and pops, the new machine appears with a little build-up (scale from 0 with an
     overshoot, a dust puff).
   - **First ore of a new dropper:** when a dropper you just bought drops its first block, a
     sparkle burst and a floating "+1 Copper!" style label, once per dropper.
   - **Eruption warning:** screen-edge orange glow pulsing with the countdown, ash particles
     falling on Volcano Island and in the mine, the sky tinting redder, a short camera shake on the
     warning and on opening (respect a "reduce camera shake" toggle; add it to Settings).
   - **Stolen dino:** a purple-black puff where it stood, a streak flying off toward the thief (or
     away, for the victim), and the existing banner; the thief sees the reverse (puff arriving).
2. **General polish:** hit sparks and damage numbers sized by damage, a knocked-out star swirl, a
   level-up glow ring when a duplicate levels a dino, a soft glow under rare-or-better dinos on
   plots, and footstep dust when running. Keep everything cheap (pooled particles, no per-frame
   allocations) and within the quality setting's effects density.
3. **Performance pass:**
   - Add `?preview=stress`: 8 plots, each with a full set of machines and `PLOT_ROAM_MAX` roaming
     dinos of mixed body types (including big Mythics), 8 dwarfs walking about, a squad of 5 behind
     4 of them, and a mine-style crowd of mobs, all client-side with no server.
   - Measure with `renderer.info` (draw calls, triangles, geometries, textures) and CPU time per
     frame (update + render submit) for Low/Medium/High, before and after. Headless Chrome uses
     software rendering, so judge by draw calls, triangles and CPU time rather than FPS.
   - Fix what's expensive. Ideas (measure, don't assume): share materials, merge static plot
     meshes per plot, instanced meshes for repeated decor and rocks, hide or simplify dinos beyond
     a distance, update far dinos' animations at a lower rate, limit shadow casters to nearby
     objects, cap the pixel ratio by quality, frustum-cull roaming dinos on other plots. Target at
     Medium in the stress scene: under 350 draw calls and under 8 ms CPU per frame on this machine
     (say what you got if you can't reach it). No visible change at High when nothing is far away.
4. **Bundle split:** a separate cacheable vendor chunk for three.js (Vite `manualChunks` or
   equivalent), lazy-load the dev previews/showcase code and anything not needed for the first
   frame (e.g. the sound board, rarely opened panels if it helps). Report the sizes before/after
   (gzip). Target: the entry chunk under 250 KB gzip. Remove the raised `chunkSizeWarningLimit`
   if the chunks are now small enough. Make sure the GitHub Pages build (`VITE_BASE`) still works:
   `VITE_BASE=/QzTycoon/ npm run build -w client` and check the asset URLs in `dist/index.html`.
5. **Small fixes from the playtest:**
   - On a fresh start the tutorial tip "Walk up to a free plot and claim it with its button"
     repeats the plot chip right above it ("Walk up to a free plot and claim it"); while the
     tutorial shows that step, the chip should just say "No plot yet".
   - The edge arrow's label can sit on top of the weapon bar (seen as "Free plot" over the
     weapon slots); keep the arrow clear of the bottom bar and the bottom-right buttons.
6. **Sound board on the live site:** today `?preview=music` only works in dev builds, so the owner
   can't listen to the tracks on the live page. Make that sound board (only that preview) work in
   production builds too, lazy-loaded so it adds nothing to the first load, with a link back to the
   game. It needs no server.
7. **Dev hook:** `window.__dwarfland.perf` (`{ drawCalls, triangles, cpuMs, quality }`, averaged over
   the last second) and previews for each moment: `?preview=revive&rarity=<r>`, `?preview=buyfx`,
   `?preview=firstdrop`, `?preview=eruption&phase=warning` (existing, now with the new effects),
   `?preview=stolen`.

## Acceptance criteria
- `npm run typecheck -w client`, `npm test -w client` and `npm run build -w client` pass; unit tests
  for any new pure logic (particle pools, distance LOD rules, first-drop tracking).
- The stress preview numbers before/after in the report, per quality level.
- Bundle sizes before/after in the report; the Pages-base build checked.
- Headless check against the playtest server: buy an upgrade, buy a dropper and see its first
  block, revive a dino (grant pieces with `/grant`), force an eruption warning, and have one bot
  account knock out another in a mine to steal a dino (`/grant` dinos, squads and teleports); no
  console errors. Screenshots (1280x720) of each moment and the stress scene to
  `/mnt/project-files/phase7/` (network mount: trailing slash on the folder path, don't search the
  whole folder).

## Report
Append "Report (client-dev)" to this file: done items, perf and bundle numbers before/after, tests
before/after, screenshots, untested parts, proposed shared changes, new dependencies. Commit often in
your worktree (usage limits may cut you off), don't push.
