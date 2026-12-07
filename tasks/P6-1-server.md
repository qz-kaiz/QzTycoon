# P6-1 (server): eruptions, the Crater Depths, Grand Forge, Reforge, Embers, offline earnings, Dino-dex rewards

**Branch:** `server/p6-endgame` · **Owner:** server-dev · **Folder:** `server/` only

## Goal
First half of Phase 6. The volcano erupts every 20 minutes and opens the Crater Depths (Magma Core
ore, guaranteed Legendary/Mythic fossil pieces) for 3 minutes. The Grand Forge lets a player Reforge
for Embers (permanent income, Ember shop machines, perks and hats). Machines earn while you are
away. Owning every species of an island pays a badge, a hat and +5% income. Saves move to v5 and
start tracking the stats the leaderboards (wave 2) will rank.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md`, and the reports at the bottom of `tasks/P5-1-server.md` and
  `tasks/P5-2-server.md`. Design doc sections "Eruptions", "Reforge", "Offline earnings",
  "Friends, Dino-dex and leaderboards" (summarised below; everything you need is in `shared/`).
- **Shared contract (already written, don't edit `shared/`; propose changes in your report):**
  - `world.ts`: region `'crater'` ("Crater Depths": round, `CRATER_ORIGIN` (1200, 0), `CRATER_RADIUS`
    26, kind `'mine'`, pvp, island volcano, spawn (1200, -20), a magma pillar and four lava pools as
    obstacles); `mineLayer('crater', z)` = 4; `CRATER_EXIT` (where players land in the Volcano Mine);
    portals `crater_in` (Volcano Mine, local (0, 10), `eruptionOnly: true`) and `crater_out`.
  - `economy.ts`: ore `magma_core` ($1M ingot, rockHp 300, pickaxe tier 5, yield 1, no dropper);
    10 crater rocks appended as the LAST rock indices (`CRATER_ROCK_COUNT`, `isCraterRock(i)`,
    `rockRespawnMs` gives them `CRATER_ROCK_RESPAWN_MS`); upgrade `grand_forge` ($10B, needs
    `furnace_5`, `dropper_amber`, `dropper_sunstone` and the Swamp; x2 value; `reforge: true`) with
    slot `grand_forge`; slots `ember_anvil`, `ember_bellows`; `hasGrandForge(owned)`,
    `netWorth(cash, vault, owned)`; `SaveDataV5` (= `SaveData`).
  - `dinos.ts`: `FOSSIL_ODDS.magma_core` (Legendary 85 / Mythic 15), `FOSSIL_CHANCE_BY_ORE`
    (Magma Core = 1, every rock gives a piece), `fossilChance(ore, luck)`, `rollFossil(ore, since, rand, luck)`.
  - `eruption.ts` (new): `eruptionAt(nowMs)` → `{phase, cycle, elapsedMs, endsInMs}` on a fixed
    wall-clock schedule (20 min cycles: calm 16 min, `warning` 60 s, `open` 3 min);
    `eruptionOffsetFor(phase, nowMs)`; lava rain helpers (client only).
  - `endgame.ts` (new): `REFORGE_KEEPS`, `reforgeRefusal(owned)`, `embersForReforge(netWorth)`,
    `reforgeResult(owned, mined, emberItems)` → `{owned, cash, mined}`, `EMBER_ITEMS` /
    `emberRefusal(id, emberItems, embers)`, `dropperSpeedMultiplier(emberItems)`,
    `fossilLuck(emberItems)`, `completedIslands(found)`, `ISLAND_HATS`, `HATS`, `hatRefusal(id, found,
    emberItems)`, `incomeMultiplier({power, found, embersEarned, emberItems})`,
    `offlineEarnings(owned, incomeMult, awayMs, dropperSpeed)` → `{cash, countedMs}`.
  - `social.ts` (new): `rollWeek(week, nowMs, stats)` (leaderboard week baseline). Parties and the
    boards themselves are wave 2: ignore `PARTY_*`, `LEADERBOARD*` messages and the `party` field
    for now (add the `party` schema field as `''` so the state matches `PlayerStateShape`).
  - Messages: C2S `REFORGE` (no payload), `BUY_EMBER {id}`, `SET_HAT {id}`; S2C `WELCOME_BACK
    {awayMs, countedMs, cash}`, `REFORGED {player, embers, embersEarned, reforges}`; notices
    `crater_closed`, `crater_sealed`, `reforge_locked`, `reforged`, `ember_owned`, `ember_too_poor`,
    `ember_bought`, `hat_locked`, `hat_set`, `dex_island_complete` (give the wave-2 codes a
    sensible text too, since the notice table is a `Record<NoticeCode, string>`).
  - State (`types.ts`): player `found`, `embers`, `embersEarned`, `emberItems`, `reforges`, `hat`,
    `party`; island `eruptionPhase`, `eruptionEndsAt` (in `serverTime` ms), `eruptionCycle`.

## What to build
1. **Save v5.** `sanitizeSave` accepts v1 to v5 and returns v5: `found` = valid distinct species from
   the save plus every owned dino (a v4 save gets its owned dinos); `embers`, `embersEarned`,
   `reforges` whole numbers ≥ 0 (`embersEarned` ≥ `embers` is not required); `emberItems` valid
   distinct ids; `hat` kept only if `hatRefusal` allows it with the sanitized `found`/`emberItems`,
   else `''`; `power` recomputed from the dinos; `earned`, `bestNetWorth` finite ≥ 0; `week` a
   `{id, power, species, earned}` object or `{id: '', power: 0, species: 0, earned: 0}`; `savedAt`
   finite ≥ 0 (a time in the future counts as "now"). Every save writes `savedAt` = now. Round-trip
   and migration tests.
2. **State.** Add the schema fields above (exact names/types from `types.ts`), load them from the
   save, keep them in sync.
3. **Eruptions.**
   - Phase from `eruptionAt(this.now() + this.eruptionOffsetMs)` every tick (public field
     `eruptionOffsetMs = 0`). Set `eruptionPhase`, `eruptionCycle` and `eruptionEndsAt =
     serverTime + endsInMs`.
   - On a phase change: → `warning`: system chat "The volcano is rumbling! The Crater Depths open in
     60 seconds." → `open`: every crater rock back to full HP and alive, then chat "ERUPTION! The
     Crater Depths are open for 3 minutes. Find the glowing crack in the Volcano Mine." → `calm`
     (the crater seals): every player in region `crater` (knocked out too) goes to `CRATER_EXIT` in
     `volcano_mine` through `placePlayer(..., 'portal')`, keeps the ore they carry, and gets notice
     `crater_sealed`; chat "The Crater Depths have sealed. Next eruption in about 20 minutes."
   - A room created mid-cycle takes the current phase silently (no chat); if it starts `open`, the
     crater rocks start full.
   - Public `forceEruption(phase)`: sets `eruptionOffsetMs = eruptionOffsetFor(phase, this.now())`
     and applies the change at once (tests and the coordinator's playtest server use it).
   - `ENTER_PORTAL` on a portal with `eruptionOnly` while the phase is not `open` → notice
     `crater_closed` ("The crack is sealed. It opens when the volcano erupts."), nothing else.
   - The crater is a normal mine region otherwise: PvP, squads fight, dino theft, knockouts drop ore;
     respawn at the crater spawn while it is open (anyone still knocked out when it seals is moved out
     with the others). No monsters live there.
4. **Magma Core.** Mining needs nothing new beyond the shared numbers, except the fossil roll uses
   `rollFossil(ore, sinceFossil, rand, fossilLuck(emberItems))` everywhere a rock is broken by hand
   (so Magma Core always gives a Legendary or Mythic piece, and Lucky Pick raises the usual 12%).
5. **Income.** Wherever ingot value uses the owner's power bonus today, use
   `incomeMultiplier({power, found, embersEarned, emberItems})` of the plot owner instead (keep the
   last known value while the owner is away and the plot is held, as `power` is kept today). Droppers
   produce `dropperSpeedMultiplier(emberItems)` × their rate. The Grand Forge's x2 comes from its
   `valueMultiplier` automatically.
6. **Dino-dex (`found`).** Whenever a player gains a dino by any path (revive, shop, tame, winning it
   in a fight, a party share later), add the species to `found` if missing. If that completes an
   island (`completedIslands` before vs after), notice `dex_island_complete` ("You found every Jungle
   Isle dino! +5% income forever, the Leaf Crown hat and the Leaf Badge.") and system chat "Brokk
   completed the Jungle Isle Dino-dex!". Losing a dino never removes it from `found`.
7. **Reforge (`C2S.REFORGE`).** Needs a plot, standing on Volcano Island within `BUTTON_RANGE` of
   `plotLocalToWorld(plot, PLOT_SLOTS.grand_forge)` (else `station_too_far`), not knocked out, and
   `reforgeRefusal(owned)` null (else `reforge_locked`, "Build the Grand Forge first."). Then:
   `nw = netWorth(cash, vault, owned)`; `gained = embersForReforge(nw)`; `bestNetWorth = max(...,
   nw)`; `embers += gained`, `embersEarned += gained`, `reforges += 1`; apply `reforgeResult`:
   plot `owned` = kept list (borders), cash = Head Start cash or 0, `mined` = kept or cleared; vault 0,
   furnace empty, backpack empty, plot runtime accumulators reset (auto-collect pending etc.);
   weapon falls back to the pickaxe, get off a ridden dino (saddles are gone); dinos, fossils, bone
   dust, `found`, islands, squad, bombs, Embers, Ember items and hat stay. Broadcast `REFORGED`,
   notice `reforged` ("Reforged! +31 Embers. Your forge starts over, faster than before."), chat
   "Brokk reforged the Grand Forge and earned 31 Embers!", save right away. Anything that assumed the
   owned list only grows must cope with it shrinking (P5-2 noted weapon fallback was only on join and
   attack).
8. **Ember shop (`C2S.BUY_EMBER {id}`)** anywhere: `emberRefusal` → `ember_owned` / `ember_too_poor`
   (unknown ids ignored); OK → spend, add to `emberItems`, notice `ember_bought` ("Ember Anvil is
   yours, forever."), save soon.
9. **Hats (`C2S.SET_HAT {id}`):** `hatRefusal(id, found, emberItems)` → `hat_locked` (text names how
   to unlock it, from `HATS[id].unlock`), unknown ignored; OK → `player.hat = id`, notice `hat_set`,
   save soon.
10. **Offline earnings.** When a save with plot contents is loaded on join (not when a held plot is
    restored from memory) and `savedAt > 0`: `awayMs = now - savedAt`; `{cash, countedMs} =
    offlineEarnings(owned, incomeMultiplier(...), awayMs, dropperSpeedMultiplier(...))` with the
    saved owned list and the player's sources; if `cash > 0` add it to cash (straight to the pocket,
    never the vault), count it as earned, send `WELCOME_BACK`. Make sure the save written when a held
    plot is finally released carries that release time, so the held minute (when the plot kept
    working) is not paid twice.
11. **Leaderboard stats (kept server-side, saved in v5, not synced).** `power` = the player's power;
    `earned` += every cash income (manual and auto vault collect, mob loot, vault theft, offline
    earnings); `bestNetWorth` = max with `netWorth(cash, vault, owned)` on every save and before a
    Reforge; `week = rollWeek(week, now, {power, species: found.length, bestNetWorth, earned})` on load
    and on every save.
12. **Notice texts** for all new codes.

## Acceptance criteria
- `npm run typecheck -w shared -w server` and `npm test -w server` pass.
- Unit/room tests with an injected clock (`timeSource`) and `forceEruption`: phase fields and chat on
  warning/open/seal; open resets crater rocks; seal moves crater players (including a knocked-out one)
  to `CRATER_EXIT` with their ore; `crater_in` refused while calm/warning and works while open;
  Magma Core gives a Legendary/Mythic piece every time; Lucky Pick passes luck; income multiplier in
  the plot tick (Ember Anvil x1.5, a completed island +5%, Embers +2% each) and Ember Bellows dropper
  speed; `found` grows on every gain path and an island completion sends the notice once; Reforge
  matrix (too far, no Grand Forge, OK: embers, resets, borders kept, Head Start cash, Memory Stone
  keeps discoveries, weapon fallback, dismount, REFORGED broadcast); Ember shop and hat matrices;
  offline earnings on rejoin after a save from 2 hours ago, none after 30 seconds, capped at 4 hours;
  save v5 round trip and v4 migration; `earned` grows on collect and offline pay; week baseline rolls.
- Room test end to end: a player whose save holds a full late-game plot (Grand Forge and the rest)
  stands at the forge, Reforges, gets Embers, buys the Ember Anvil and the Golden Helm, wears the
  helm; a second client sees `REFORGED` and the new `hat`.

## Report
Append "Report (server-dev)" to this file. Commit often (usage limits may cut you off), don't push.
