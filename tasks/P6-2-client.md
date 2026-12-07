# P6-2 (client): parties, minimap and leaderboards

**Branch:** `client/p6-social` · **Owner:** client-dev · **Folder:** `client/` only

## Goal
Second half of Phase 6, client side. Friends form a party of up to 4 by clicking each other's
name tags, see each other on a minimap and in a small party list, can't hit each other, and
share kills and boat trips (the server already does the sharing). Three leaderboards (Total
Power, Richest, Species Found), each all-time and weekly, with your own rank pinned at the bottom.

## Context
- Read `CLAUDE.md`, `docs/HANDOFF.md` (Phase 6 part 1 section and the headless playtest recipe),
  the report at the bottom of `tasks/P6-1-client.md` and `tasks/P6-1b-client.md`, and the full
  server brief and report in `tasks/P6-2-server.md` (that is the behaviour you are building
  against; it is merged into this branch). Design doc section "Friends, Dino-dex and leaderboards":
  "Invite someone by clicking their name tag. Party members can't hurt each other, share credit
  for monster and wild-dino kills, see each other on a minimap, and can take the same boat
  together." and "Your own rank always shows at the bottom."
- **Shared contract (written, don't edit `shared/`; propose changes in your report):**
  - `shared/src/social.ts`: `PARTY_MAX`, `PARTY_INVITE_MS`, `PARTY_SHARE_RANGE`,
    `LeaderboardId` ('power' | 'richest' | 'species'), `LeaderboardPeriod` ('all' | 'week'),
    `LEADERBOARD_IDS`/guards, `LEADERBOARD_SIZE` 50, `LEADERBOARD_CACHE_MS` 30 s,
    `LEADERBOARD_INFO` (board names and one-line descriptions per period), `weekKey`,
    `LeaderboardEntry {rank, name, value}`.
  - Messages (`shared/src/messages.ts`): C2S `PARTY_INVITE {target: sessionId}`,
    `PARTY_RESPOND {from, accept}`, `PARTY_LEAVE`, `LEADERBOARD {board, period}` (the server
    answers at most 1 request per second per player); S2C `PARTY_INVITE {from, name, expiresInMs}`
    (someone invited you), `LEADERBOARD {board, period, week, entries, me}` (`me` = your row, also
    when you are outside the top 50, or null). Party notices arrive as `NOTICE` with codes
    `party_invite_sent`, `party_invite_failed`, `party_full`, `party_joined`, `party_left`,
    `party_declined`, `party_expired`, `attack_party`, `party_sailed` and a ready-made `text`.
  - State: each player has `party` ('' = none; players with the same non-empty id are one party),
    plus the `region`, `hp`, `maxHp`, `ko`, `power`, `found` you already use.
- Server rules you can rely on: an invite lasts 60 s and re-inviting refreshes it; accepting while
  already in another party is refused with "Leave your party first."; leaving the room leaves the
  party; a party of one disbands. A party-mate who sails with you gets a normal `TELEPORT` (kind
  'boat'), so their client takes the boat trip exactly as if they had pressed it.

## What to build
1. **Party data on the client** (pure logic in e.g. `client/src/logic/social.ts`, unit-tested):
   my party id, the members (id, name, region, hp/maxHp, ko, colour), pending incoming invites
   with their expiry time, and helpers used below (formatting, minimap projection, request
   throttling). Keep `main.ts` additions to wiring; it is already 2,600 lines.
2. **Invite by clicking a name tag** (the plan's main flow):
   - Name tags of other players in your region within about 30 blocks are clickable: hovering one
     enlarges it slightly, shows a pointer cursor and a short hint ("Click to invite Brokk", or
     "In your party"). Picking the label sprite needs `raycaster.camera` set (sprites).
   - Clicking it opens a small player card near the pointer: name, power, Dino-dex badges, and
     one button: **Invite to party** (sends `PARTY_INVITE`), or a disabled "In your party", or
     "Party full" when yours has `PARTY_MAX`. Esc or clicking elsewhere closes it.
   - A name-tag click never swings a weapon, mines a rock or presses a hover button: the tag pick
     goes first in the pointer handlers. Clicking a player's body keeps today's behaviour.
3. **Party panel (key P, plus a HUD button with `<kbd>P</kbd>` next to Dino-dex/Squad/Embers):**
   - Your party (name, region chip, HP bar, KO state) with a **Leave party** button, or "You're not
     in a party. Click a name tag to invite someone." when solo.
   - Everyone else in the room (all regions), each with **Invite** (disabled with a reason when
     they are in your party, your party is full, or you just invited them and the invite is live).
     This is the fallback for players who aren't on screen.
4. **Incoming invite popup:** "Brokk invited you to a party" with **Accept** / **Decline** and a
   countdown bar from `expiresInMs`; several invites stack (newest on top, at most 3 shown); an
   expired invite disappears by itself. If you are already in a party the popup says "You'll leave
   your current party" and Accept sends `PARTY_LEAVE` then `PARTY_RESPOND` (the server handles
   messages in order). It must not steal keyboard focus from movement or chat.
5. **Party list in the HUD** (only while in a party): a compact list of the other members with
   name, HP bar, KO skull and a region chip when they are somewhere else. Party name tags (and
   their squad dinos' tags, if they have tags) get one party colour and a small party mark so
   friends stand out in a mine.
6. **No friendly fire on the client:** party members and their squad dinos are never picked as
   attack targets (no attack cursor or red highlight; clicking them does nothing hostile), and
   bomb aiming doesn't mark them. The server refuses anyway; this keeps the client from trying.
7. **Minimap (key M toggles, HUD button `<kbd>M</kbd>`; remember the choice in localStorage; on by
   default once you are in a party, off by default when solo):**
   - North-up, about 170-190 px, drawn on a 2D canvas (redraw at most ~10 times a second). It shows
     the current region's outline from `REGIONS` (Volcano Island = `WORLD_RADIUS` circle with the
     volcano in the middle and the 8 plots, yours highlighted; mines = their rect with layer lines;
     Jungle/Swamp/Crater = their circle), portals/caves/docks as small icons, you as an arrow
     pointing the way you face, and party members in your region as coloured dots with their
     initial. Party members in other regions are listed under the map ("Brokk · Jungle Isle").
   - Don't show non-party players (that would hand out free intel in PvP mines).
   - Place it so it doesn't cover the cash HUD, notices, chat, weapon bar, eruption banner or the
     travel/ride hints at 1280x720 and 1920x1080.
8. **Leaderboards panel (key L, HUD button `<kbd>L</kbd>`):**
   - Three tabs (Total Power, Richest, Species Found) and an All time / This week toggle; the
     description line comes from `LEADERBOARD_INFO`; "This week" shows the week (e.g. "Week 50").
   - A scrolling list of rank, name and value (ties share a rank, as sent); your row is
     highlighted when it is in the list; your row is **always pinned at the bottom** ("You #73
     Brokk 1,234"), or "No score yet: play to get on this board" when `me` is null.
   - Values: power with thousands separators; Richest with the existing cash formatter; species
     as "123 / 264" all-time and "+5" weekly; weekly power "+1,200".
   - Ask when the panel opens and when the tab or period changes, reuse a reply younger than
     `LEADERBOARD_CACHE_MS` for the same board and period, never send more than one request per
     second (queue the latest), show a loading state, and a small Refresh button.
9. **Notices:** check that the party notice texts show as normal toasts (they carry `text`).
10. **Dev hook and previews** (dev builds only, like the others):
   - `window.__dwarfland`: `party` ({ id, members: [{ id, name, region, hp, maxHp, ko }] }),
     `invites` ([{ from, name, expiresInMs }]), `leaderboards` (last reply per `board:period`),
     `minimap` (boolean), `nameTagScreen(id)` (screen x/y of a player's tag, or null, so a
     script can click it), and `net.partyInvite(target)`, `net.partyRespond(from, accept)`,
     `net.partyLeave()`, `net.leaderboard(board, period)`.
   - Previews with fake data: `?panel=party`, `?panel=leaderboard` (50 rows with ties, `me` at #73),
     `?preview=minimap&region=<id>` (each region shape, a party of 3), `?preview=invite` (two stacked
     invites), `?preview=playercard`.

## Acceptance criteria
- `npm run typecheck -w client`, `npm test -w client` and `npm run build -w client` pass.
- Unit tests for the pure logic: party membership from state, invite expiry, minimap projection
  for each region shape, value formatting per board/period, leaderboard request throttle/cache.
- Two-browser check against the playtest server (`tools/playtest/server.ts`; register two
  accounts with the curl recipe in HANDOFF): A clicks B's name tag and invites, B accepts from the
  popup, both see the party list, party tags and each other on the minimap; in the Volcano Mine A
  can't target B; B leaves from the P panel and the party disbands; leaderboards open with both
  names and A's pinned row. Save screenshots (1280x720) of the player card, invite popup, party
  panel, party HUD + minimap, and leaderboards to `/mnt/project-files/phase6/` (it is a network
  mount: use a trailing slash on the folder path, don't search the whole folder).
- No console errors. No new dependencies unless you say why in the report.

## Report
Append "Report (client-dev)" to this file: what's done, tests before/after, screenshots, what you
couldn't do or test, proposed shared changes. Commit often in your worktree (usage limits may cut
you off), don't push.

## Report (client-dev)
- **Done (all 10 items):**
  - `client/src/logic/social.ts` (pure, 23 new tests): party membership, `InviteBook` (expiry, newest-first, max 3, sent-invite memory), `inviteAction` button states, name-tag picking, minimap geometry/projection per region shape, value formatting per board/period, `LeaderboardGate` (30 s cache, 1 req/s, latest queued, loading timeout).
  - UI in `client/src/ui/Social.tsx`, `Minimap.tsx`, `Social.module.css`; `Hud.tsx` gets optional `social` + `socialActions`. `main.ts` additions are one wiring block plus the key/pointer hooks; `NetClient` got `party`/`power` on `CombatState`, the two new S2C events and the four C2S methods.
  - Name tags: hover enlarges the tag, pointer cursor, hint ("Click to invite X" / "In your party"); click opens the player card (name, power, Dino-dex badges, Invite / In your party / Party full / In another party / Invite sent). The tag pick runs first in `pointerdown` and `dragFilter`, and `Interactor.blockClick` stops the press from clicking a hover button. Picking is done in screen space (projected tag box), not by raycasting the sprite.
  - Party panel (P), invite popups (bottom-right so they don't cover the cash HUD; Accept sends PARTY_LEAVE then PARTY_RESPOND when already in a party; buttons don't take focus), party list under the minimap, party-coloured name tags with a flag mark, no friendly fire in `combatants()` (bomb aiming only marks the ground, so nothing to change), minimap (M, saved in localStorage `dwarfland.minimap`, default on in a party), leaderboards (L) with tabs, All time / This week (+ "Week 50"), Refresh, loading state, pinned own row or "No score yet" line. Party notices are normal toasts (they carry `text`).
  - Buttons Party / Map / Boards sit in a row at the top right above the minimap (not in the left column, which is full at 1280x720).
  - Dev hook: `party`, `invites`, `leaderboards`, `minimap`, `players`, `card`, `nameTagScreen(id)`; `net.partyInvite/partyRespond/partyLeave/leaderboard`. Previews: `?panel=party`, `?panel=leaderboard`, `?preview=minimap&region=<id>`, `?preview=invite`, `?preview=playercard`.
- **Tests:** client 131 before -> 154 after (+23). `npm run typecheck -w client`, `npm test -w client`, `npm run build -w client` pass.
- **Two-browser check (playtest server, Brokk and Dvalin, headless):** A hovered and clicked B's tag, card opened, Invite sent; B saw the popup and accepted; both got the party list, party tag and minimap (on by default); in the Volcano Mine A held the mouse on B's body for 2.5 s and B's HP stayed 100; leaderboards showed both names and A's pinned row (rank 2); B left from the P panel and both parties disbanded. 0 console errors in both pages.
- **Screenshots (1280x720)** in `/mnt/project-files/phase6/`: `party-hover.png`, `party-card.png`, `party-invite-popup.png`, `party-hud-minimap.png`, `party-panel.png`, `party-mine.png`, `party-leaderboard.png` (live); preview shots were only checked locally.
- **Not done / untested:** squad dino name tags (squad dinos have no tags today, so no party colour there); only the Volcano Island and Volcano Mine minimaps were seen live, the other regions are covered by geometry unit tests and the `?preview=minimap&region=` preview; the invite expiry countdown was not waited out for 60 s live (unit-tested); not tried on a phone; the party panel's invite-disabled states (full party, in another party) are unit-tested but not seen with 4 browsers.
- **Proposed shared changes:** none required. Nice to have: a shared notice-text table, and the inviter's party size in `PartyInvitedMessage` so the popup could say "party of 3".
- **New dependencies:** none.
