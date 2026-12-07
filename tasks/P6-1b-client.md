# P6-1b (client): fixes from the Phase 6 wave 1 playtest

**Branch:** `client/p6-fixes` · **Owner:** client-dev · **Folder:** `client/` only

## Goal
Wave 1 of Phase 6 is merged (server + client) and works end to end in a scripted browser playtest:
eruption warning and banner, crack, Crater Depths, Magma Core with a Legendary piece, sealing,
lava rain, Grand Forge, Reforge overlay, Ember shop, Golden Helm, Welcome back. Fix what looked
wrong before it ships. Screenshots of the problems: `/mnt/project-files/phase6/` (read them).

## Fixes
1. **Crater camera (most important).** In the real game, at the crater spawn and next to the Magma
   Core rocks, the follow camera ends up behind a huge dark slab (crater wall or the exit tunnel arch)
   that fills most of the screen and hides the dwarf (`crater-camera-bug.png`,
   `crater-mining-camera-bug.png`). The previews looked fine because their camera differs. Make the
   crater readable wherever the player stands: e.g. walls and arch single-sided facing inward (so a
   camera outside the bowl sees through them), fade or hide any wall piece between the camera and
   the dwarf, a steeper pitch and shorter distance inside the crater, and face the camera toward
   the centre on arrival. Check from the spawn, from each rock and next to the pillar.
2. **Eruption banner overlap.** On Volcano Island during `open`, "ERUPTION! Crater open 2:53. Find
   the glowing crack in the Volcano Mine." wraps to two lines and covers the HP / Safe chip
   (`eruption-banner-overlap.png`). Keep it to one line at 1280 wide (shorter text, e.g. "ERUPTION!
   Crater open 2:53 · the crack in the Volcano Mine is glowing") or move the chips down while it shows.
3. **Dino-dex cells.** A species in `player.found` (ever owned) must show its model, name, tier,
   power and fun fact even when it is no longer owned and has no pieces (a stolen dino stays
   "found"). Today the reward line says "91 / 91 owned, Complete!" while every cell is a silhouette
   (`dex-reward-silhouettes.png`). Cell rule: owned, or pieces, or in `found`.
4. **Name-tag badges**: confirm other players' name tags show the island badges (the own tag is
   hidden, so the playtest couldn't see them); fix if not.
5. **See the crack open**: the playtest never caught the crack in its open state. Look at it (see
   "How to test") and make sure it reads as a glowing fissure with its "Crater Depths" button.

## How to test
Your worktree has the P6-1 server and the coordinator's playtest server (`tools/playtest/server.ts`):
the real game server on port 2567 with in-memory accounts plus an admin API on 127.0.0.1:2599. Nobody
else uses 2567, 2599 or 5173 while you work.
- `cd /home/user/wt-client && npx tsx --tsconfig server/tsconfig.json tools/playtest/server.ts` and
  `npm run dev -w client` (Vite on 5173). Register:
  `curl -s -X POST localhost:2567/auth/register -H 'content-type: application/json' -H 'origin: http://localhost:5173' -d '{"name":"Tester","password":"hunter2hunter2"}'`
  and put the returned token in `localStorage['dwarfland.session']` before loading the page.
- Force an eruption phase: `curl -s -X POST 127.0.0.1:2599/eruption -d '{"name":"Tester","phase":"open"}'`
  (`calm` | `warning` | `open`). Jump a player ahead: `POST /grant` (see the header comment of
  `tools/playtest/server.ts`: cash, owned upgrades, islands, found, teleport {region, x, z}, ...).
  E.g. teleport next to the crack: `{"name":"Tester","teleport":{"region":"volcano_mine","x":1000,"z":7}}`,
  into the crater: `{"name":"Tester","teleport":{"region":"crater","x":1200,"z":-20}}`.
- Playwright with args ['--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'] (~5 fps);
  wait on `window.__dwarfland` state, not fixed times. The camera turns to face the volcano when you
  claim a plot, so recalibrate WASD directions after that. Stop both servers when done.

## Acceptance criteria
- The four fixes above, verified by screenshots you looked at (save the after-shots to
  `/mnt/project-files/phase6/fixed-*.png`).
- `npm run typecheck -w shared -w client`, `npm test -w client`, `npm run build -w client` pass.

## Report
Append "Report (client-dev)" to this file. Commit often, don't push.

## Report (client-dev)
- Done:
  1. Crater camera: `FollowCamera` got `bounds` (round room), `minPitch` and `maxDist`. Inside the crater the camera stays inside the bowl (radius 25) and goes steeper instead of leaving it, pitch >= 0.8, distance <= 14 (default 11), so the wall, jagged rocks and exit arch are never between camera and dwarf. The magma pillar hides while it is between camera and dwarf. The jagged wall rocks were pushed out and made smaller (they reached 5 blocks into the bowl). Arrival camera comes in 0.85 rad from the side so the exit button at the spawn does not cover the dwarf.
  2. Eruption banner: text is now "ERUPTION! Crater open 2:55 · the crack in the Volcano Mine is glowing", `width: max-content` so it stays on one line at 1280 and clears the HP / Safe chip.
  3. Dino-dex: `groupDex`/`dexProgress`/`isFound` take the `found` (ever owned) list; a cell is found if owned, has pieces, or is in `found`. New unit test.
  4. Name-tag badges: confirmed working as is (two browsers; Tester4 sees three badges on Tester3's tag). No code change.
  5. Crack open: verified as a glowing lava fissure with rim stones, an ENTER button and "Crater Depths" card. Lowered and halved its point light (it washed out the button).
- Tests before/after: 130 -> 131 client tests. typecheck (shared + client), tests and build pass.
- Screenshots (/mnt/project-files/phase6/): fixed-crater-spawn.png, fixed-crater-rock.png, fixed-crater-pillar.png, fixed-crater-edge.png, fixed-eruption-banner.png, fixed-crack-open.png, fixed-nametag-badges.png, fixed-dex-found-cells.png.
- Not done / untested: standing right at the crater wall with the camera swung outward still shows nearby wall pieces close up (dwarf stays visible). The crack's ENTER button looks bright while hovered and sits behind the HUD chips at low camera pitch; not changed further. Swiftshader only (~5 fps); no phone check.
- How to try it: playtest server + `npm run dev -w client`, teleport as in the brief.
- Proposed shared changes: none.
- New dependencies: none.
