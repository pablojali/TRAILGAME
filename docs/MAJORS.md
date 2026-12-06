# Sunday Majors (owner specification, 10 November 2026)

The weekly multiplayer competition. Design and decisions: `docs/MAJOR_PHASE0_AUDIT.md`. This page
says what is built, phase by phase.

## Phase 1: event manager (merged)

- Tables `major_config`, `major_events`, `major_categories`, `major_admins`, `major_log`, plus the
  Storage bucket `major-media`.
- Event states (forward only, enforced by the database):
  `DRAFT → SCHEDULED → REGISTRATION_OPEN → LOCKED → STARTING → RUNNING → FINISHED`. `CANCELLED`
  is possible from any state before `FINISHED`.
- Administration lives in Trail Studio → Majors (see `docs/STUDIO.md`) and goes through the Edge
  Function `major-ops`, which checks the admin rights.

### Distances (owner request, 2 December 2026)

A Major may offer up to three distances (`major_events.race_ids`, 1 to 3 catalog races; `race_id`
stays the first, the course). Owner decisions:

- **Distance × band:** every distance has the event's level bands, and each pair is a category of
  its own (`major_categories.race_id`): its grid of `participant_limit` runners, its NPCs, its
  classification. Publishing makes distance 1's bands first, then distance 2's (up to 36
  categories; bibs stay unique, a block of `participant_limit` per category).
- **The player chooses** the distance when registering (`major_register(..., p_race)`; none named:
  the first). The band still follows the level, and READY moves the band within the same distance.
- **Changing distance** (`major_change_distance`) while registration is open (until READY opens):
  the same band in the other distance, its main list if it has room, else its waiting list; the
  place left on the old main list goes to the first of its waiting list; the plan is cleared (the
  segments differ).
- **Rewards and points** follow the distance's own race (its prizes and ranking points, with the
  Major multiplier), as with one course.
- At the start each category runs its own course and number of segments (`major_start(...,
  p_category_segments)`); the live race, the plan and the clips use the player's distance (clips are
  per segment number, shared by the distances).
- In the game the Major's page shows the distances (shortest first) when there are several; the
  categories, the course line and Register follow the one looked at, and a registered player sees
  "Switch to …" on another one.

## Phase 2: registration, plan, READY, grid

- **Clock:** `major_advance(now)` opens registration at `registration_open_at` and locks the grids
  at the start. It is idempotent. pg_cron runs it every 15 seconds, and `major-ops` runs it on
  every player request.
- **Registration** (`major_register`):
  - only while `REGISTRATION_OPEN` and before READY opens;
  - one per player;
  - the level is frozen at registration (from the server's career) and sets the category;
  - places on the main list up to `participant_limit`, then a waiting list;
  - withdrawing promotes the first of the waiting list; registering again queues at the back.
- **Plan** (`major_save_plan`):
  - a style, the gel and bar to take, and per segment an intensity and the stop after it;
  - validated by `validatePlan` against the course's segments;
  - it applies where the runner does not decide in time (phase 3).
- **READY** (`major_set_ready`):
  - between `ready_open_at` and the start;
  - stores the runner as the server has them then: level, attributes, Fitness, Fatigue,
    equipment, and the gel and bar actually in stock.
- **Grid** (`major_lock`, at the start):
  - READY players of the main list by registration order, then READY players of the waiting list,
    up to the limit;
  - every other registration becomes `ABSENT`: no race, no reward;
  - NPCs from the ranking's NPC runners fill the rest, drawn deterministically from the event and
    category, with levels spread over the band;
  - every category ends with exactly `participant_limit` runners.
- **Game:**
  - Races shows the next Major above the race list;
  - the Major screen (`/majors/:id`) has two tabs: Event (start in local time, course, categories
    and entrants, the player's state) and Plan;
  - its buttons are Register, Withdraw, I'm READY and Update READY.
  - Majors are online only: without Supabase they do not appear.
- **Access:**
  - players read their own registrations and the grid's public columns (name, country, level,
    NPC or player), never the snapshots or plans;
  - every write goes through the functions, as the service role.

### Everything is taken again at READY (owner decision, 14 November 2026)

A player may register early and keep training all week. At READY the server takes the career
again: the runner snapshot (attributes, Fitness, Fatigue, equipment, gel and bar in stock) and the
level, from the XP. The category follows the level (`major_set_ready` with `p_level`): a player who
moved up a band during the week races in the new one. They join its main list if it has room,
else its waiting list. Pressing READY again before the start takes everything again.

## Phase 3: the orchestrator

- **Engine** (`src/game-engine/majorRace.ts`):
  - the solo races' own `runSegment` and `makeStop`, run for every runner of a category;
  - positions are the runners' own order by arrival (ties by grid slot), with gaps to the leader;
  - players race with their READY snapshot and plan; NPCs are the typical runner of their level
    (that level's gear, gel and bar) with a Balanced plan and Normal stops;
  - each runner's day form is drawn from the event and their slot;
  - a player who follows their plan gets exactly the solo engine's result (tested).
- **Phases per category** (`major_categories.phase`, `segment`, `phase_ends_at`, `version`):
  1. `RUNNING` (segment k) lasts the event's running phase (`running_s`);
  2. when it ends, segment k is simulated for all 50;
  3. then `PA` (the aid station after k) stays open for the decision window (`decision_window_s`);
  4. when it closes, each runner's decision applies: their own if sent, else their plan's, and
     the plan for NPCs. Then `RUNNING` (k + 1);
  5. after the last segment, `FINISHED`; when every category has finished, the event is
     `FINISHED`.
  - Each phase starts when the last one ended (the official schedule), so a late tick catches up.
- **Single, atomic steps:**
  - `major_commit_step` commits a step only from the version it was computed on;
  - an aid-station step is refused if a player's decision arrived after the decisions were read;
  - a refused step is read again.
  - Two calls never apply a step twice, and a call that dies changes nothing.
- **Decisions** (`major_decide`): the runner's own, only while their category's window for that
  aid station is open, by the database's clock. They can be changed until it closes.
- **Who runs it:**
  - `major-ops` action `tick`, called every 10 seconds by pg_cron through pg_net (phase 4 below);
  - every player request to `majors`, `race-state` or `decide` also runs what is due;
  - no browser decides when the race moves on.
- **Player actions:**
  - `race-state`: the category's phase and window end, the 50 runners' standings with gaps
    (players and NPCs marked), and the player's own runner (energy, fatigue, next intensity,
    splits);
  - `decide`: the aid-station decision.
- **Length:** with `running_s` 150 and windows of 90 s, a 4-segment race lasts about 14.5 min and
  an 8-segment one about 30 min. Change `running_s` in the Studio's configuration to tune it.
- **Not yet:** the gel and bar are not yet deducted from the career, and no rewards or ranking
  points are given (phase 5).

## Phase 4: the live race

- **Screen** (`src/features/majors/LiveRace.tsx`): a runner on the grid (registration `RACING`)
  sees the live race instead of the event and plan tabs.
  - Phase card:
    - the category's phase (segment running, aid-station decision, finish);
    - the server's countdown, corrected for the device clock's offset, with a progress bar;
    - position, time and energy.
  - **Race** tab:
    - the segment's clip while it runs (the event's own clip, else the course's);
    - the gaps to the runners just ahead and behind;
    - at an aid station, the decision: stop and next segment's pace, confirmed with one button
      and changeable until the window closes. Until then, the screen says what the plan will do.
    - At the finish, the place and time.
  - **Standings** tab: the 50 in order, NPCs marked, `auto` on players whose last aid station was
    decided by their plan, the player's row highlighted.
  - The screen asks for `race-state` every 4 seconds; a lost connection only means catching up.
- **`race-state` additions:** the decision source of each runner's last aid station, the player's
  plan (to show what applies without a decision), and the phase lengths.
- **The tick** (migration `20261114090000_major_tick.sql`):
  - a random secret generated inside Vault (`major_tick_secret`); nobody types or sees it;
  - pg_cron job `major-tick`, every 10 seconds, posts `{"action":"tick"}` to `major-ops` with the
    secret in the `x-major-tick` header;
  - `major-ops` checks it through `major_tick_check` (service role only);
  - `major-ops` is deployed with `verify_jwt = false`: it checks the player's or admin's session
    itself, and the tick carries no session.
  - The `major-advance` job (every 15 s) keeps starting LOCKED events and filling grids.

### Live tracking of a running segment (owner request, 14 November 2026)

- The orchestrator runs each segment as soon as it starts (at the start of the race, and when an
  aid-station window closes, right after the decisions). The end of the running phase only moves
  the category to the aid station (or the finish). A category started by the earlier code still
  runs its segment at the end. Each runner's state keeps `segmentStart` (race time and in-race
  fatigue when the segment began).
- `race-state` keeps the running segment hidden: standings, time and energy are those of its
  start. `live` lists each runner's departure and arrival for the segment.
- The game splits the segment into 8 checkpoints (`LIVE_CHECKPOINTS`) at equal distances. The time
  to each follows the profile's effort: a metre of climb costs as much as ten flat metres
  (`checkpointShares`). The running phase reveals one checkpoint every running time ÷ 8 (7.5 s with
  60 s), with no extra request to the server.
- `liveStandings` gives the order at each checkpoint, which ends in the official one. On screen:
  - the clip;
  - the segment profile with its checkpoints, the number of runners at each and the player's pin;
  - the top 5 with the gap to the leader;
  - the player's place, with ▲/▼ since the last checkpoint.
- A player could learn a segment's result up to one running phase early. They cannot act on it:
  decisions are only taken at the next aid station.

### Immersive live race (owner request, 15 November 2026)

- While the player is on the grid, the Major takes the whole screen: no brand bar, no bottom
  navigation (`useImmersive`). A ✕ in the phase card leads back to Races.
- While a segment runs, the live tracking also shows the gaps to the runners just ahead and just
  behind, at the last checkpoint passed. They are given in checkpoints when the two are not at
  the same one.
- At an aid station, before the decision, a card shows what comes next: the next segment's profile,
  distance, ascent and descent, and the runner's Fatigue and energy.

## Phase 5: results, rewards, ranking and history

Migration `20261115090000_major_results.sql`; engine `src/game-engine/majorRewards.ts`.

- **At the finish** (`major_commit_step`, the same transaction as the last step, once):
  - `major_results`: every runner's place and time;
  - `major_rewards`: one row per player with their result (place, time, splits, nutrition, READY
    snapshot, the other runners' times). Never for an NPC.
  - Both are readable by the service role only.
- **Into the career** (`career-ops`):
  - the orchestrator never writes careers. `career-ops` adds every waiting result to the career
    before any request of that player (`save`, a training day, a purchase…), and right after the
    finish through the new action `claim`, which the live screen calls when the race ends;
  - the result is a finished race entry with id `major-{event id}` and `major: {eventId, name}`.
    An entry already in the career is never added again, so a reward is applied once even if
    marking it claimed fails.
- **What the result gives** (owner decisions §8.1, §8.2 and §8.7 of the phase 0 audit):
  - outside the calendar: no game day is used, the week does not move on;
  - coins and XP: the course's prize table by place, **no level multiplier**;
  - Fatigue: the in-race fatigue at the finish minus the Fatigue at READY, added to the career's
    Fatigue now. Above the injury threshold, the usual injury (Fitness lost, forced Rest days);
  - the gel and bar taken leave the stock (never below 0);
  - achievements are checked as after any race.
- **Ranking:**
  - the course's points for the place with the Major's ×1.5 (`competition,major,150` in
    `ranking_points.csv`), in the season of the race's finish;
  - the database's trigger records it in `ranking_results` like any race, now with
    `competition` = `major` (every other result: `standard`).
- **History:** the Major appears in Career › History with its name and opens the usual result
  screen (time, prize band, splits, the explanation). Its standings tab is left out: the field was
  the real one, not the solo race's rivals.
- **Finish screen:** place and time, and the coins, XP and points it gives.

### NPCs are not identifiable (owner request, 11 November 2026)

- Players no longer read `kind` of the grid (column privileges), and `race-state` sends no kind,
  level or `auto` tag for anyone but the player.
- An NPC's name ends with a full stop (`Ana91.`); a player's never does (trailing stops are removed
  when the grid is filled). That is the only hint.
- The live screen shows the solo races' aid-station picture at every aid station (a per-event
  picture from Trail Studio can come later).

### Trail Studio: post-race report

- Majors › **Informe** (events running or finished): players and NPCs in each category and in
  total, and each category's standings with who was an NPC, the level, the time and whether the
  player's result is already in their career.
- `major-ops` admin action `event-report`.

## Phase 6: the pilot

### Automated pilot (`src/server/majorPilot.test.ts`)

A staged Major run end to end by the real orchestrator and career-ops, over in-memory stores
that keep the database's rules (compare-and-swap steps, decisions only in their window, results
and rewards once). Three test players and 47 NPCs on RACE-007:

- one player decides at every aid station; one loses the connection after the start and never
  returns (their plan decides everything); one decides too late (refused) and later in time;
- the function dies twice in the middle of a step: nothing is half applied, the step is taken
  again at the next call;
- the scheduler stops for 20 minutes during an aid station; when it comes back, three calls
  overlap and the race catches up to the finish, each step once;
- at the finish: the 50 places once, a reward for each player only, the official finish time;
- into the careers: one player claims twice at once, one saves days later, one trains; each
  career gets the result once, with its coins and ranking points.

### Pilot in production (with the owner)

1. Setup, once: the Studio's address in Supabase Auth's Redirect URLs, and the owner's user id in
   `major_admins` (see docs/STUDIO.md).
2. In Trail Studio › Majors: a draft with a near start (for example in 45 minutes, a short
   course), then publish. Registration opens at once; READY opens 30 minutes before the start.
   A published Major is visible to every player.
3. With two or three test accounts (each its own browser profile or device): register, save a
   plan, mark READY.
4. During the race: decide at some aid stations with one account, close the other's tab, reload
   pages, switch a phone to airplane mode for a window.
5. After the finish: Studio › Informe (players, NPCs, standings, results in careers), each test
   account's history, coins and ranking.
6. What to watch in the database: `major_log` (every step), `net._http_response` (the tick every
   10 seconds), `major_results`, `major_rewards.claimed_at`.

## The Major Village (owner request, 4 December 2026)

A Major opens straight on its **Village**, on the whole screen with no app bars, as the race does
(owner feedback, 5 December 2026: no tabs, immersive). Its name, the clock, the way back to Races and
Chat sit over the village. Race Info holds the **Event** (with Register / Withdraw / READY), the
**Plan** and the course. Tapping a place first shows its picture or video on the whole screen,
at most 2.8 screens wide (the rest softly blurred) and swiped left and right, opening on its middle ("Tap to enter"); a tap on
it opens the place. A place without media opens at once. The start
room keeps the app bars. The village is one still panorama of a big race's village, the same scene for
every Major (`DEFAULT_VILLAGE` in `src/features/majors/village/village.ts`; the owner's picture
`assets/ui/backgrounds/major-village.*`, otherwise drawn in code). It is swiped sideways and, like the
Base Camp, at most 2.8 screens wide (owner requests, 6 December 2026: zoomed out, softly blurred); what is left above
and below shows the village blurred. Four hotspots open a place as a sheet,
growing out of the spot tapped (no animation with reduced motion):

- **Expo**: the brands' tents and the village's **shop** (owner request, 4 December 2026): the
  items the owner puts on sale there (gels and bars, poles, packs, shoes, race shirts…), with the
  shop's own cards and buying (the server's `buy`, as in Equipment and Look). The same items stay
  on sale in Equipment (or Look, for glasses, caps and race shirts).
- **Social**: the tables and the fire; it opens the Major's public chat (docs/CHAT.md) while its
  room is open, from registration until a day after the finish.
- **Podium**: once the race is run, the top three of the player's category and its standings (the
  same standings as the live race, names open the runner's card). The server shows a race to the
  runners on its grid only, so the others are told the results are for the runners of the race.
  After a finished Major, its runners leave the race screen for the village with **Go to the Major
  Village**.
- **Race info**: each of the Major's distances: distance, elevation gain, technicality, the number
  of aid stations, the course profile, the course map with the aid stations, and where each aid
  station is (km).

Those are each place's own **actions**; the owner may give a place others, several or none (Trail
Studio), shown in a fixed order: Shop, Chat, Podium, Race info. A place may also have a **photo or
video** (`assets/ui/village/{place}.jpg`, or `{place}.mp4` with `{place}-poster.jpg`) at its top;
a video plays muted, on a loop.

**Race shirts** (owner request, 4 December 2026) are a cosmetic item type of the equipment table,
`shirt`, like glasses and caps: bought with coins (Look or the village's shop), put on in Look,
worn over the body in place of the runner's own shirt; no race effect.

Every place has a **Sponsors** slot ("Sponsor stands coming soon" while it is empty). The picture,
the places' positions and the sponsors (name, link, logo) are edited in Trail Studio (Multimedia ›
Major Village, docs/STUDIO.md) and saved in `src/data/major_village.json` (with the actions and the
shop's items). A Major's own scene later
means choosing another `VillageScene` in `villageOf()`; nothing else changes.

