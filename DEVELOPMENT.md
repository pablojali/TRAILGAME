# Trail Manager — Development Specification

**Document:** `DEVELOPMENT.md`  
**Version:** 0.4.0  
**Status:** Active — M0, M1 and M2 (Athlete Progression) accepted and merged into `main`; UI Improvements v1 and the post-M2 gameplay changes merged into `main` (28 October 2026); Avatar creation Stage A merged into `main` (29 October 2026); M4 Race System — M4.1–M4.3 implemented and M4.4 validated on the working branch (`docs/M4_VALIDATION.md`), pending owner review  
**Game design reference:** [`docs/GAME_DESIGN_BIBLE.md`](./docs/GAME_DESIGN_BIBLE.md) (v1.2) · UI pass: [`docs/UI_IMPROVEMENTS.md`](./docs/UI_IMPROVEMENTS.md)  
**Product type:** Cross-platform trail-running career management game  
**Working name:** Trail Manager  
**Product owner / PM:** Claude (chat)  
**Developer / coder:** Claude Code  
**Tester and final feedback:** User

---

## 1. Product vision

Build a trail-running management game in which the player develops an athlete's career by planning training, managing fatigue, buying equipment, entering races, earning rewards and progressing through rankings.

The product should feel like a sports management game, not a spreadsheet or a fitness tracker.

### Core gameplay loop

1. Plan the athlete's training week.
2. Balance fitness gains against fatigue and recovery.
3. Unlock and purchase equipment.
4. Enter races appropriate to the athlete's current level.
5. Simulate the race and review the result.
6. Earn experience and currency, improve the athlete and progress to harder events.

### Product principles

- **Mobile-first:** design for touch and small screens first.
- **One product, shared codebase:** web, Android and iOS should share the same interface and game logic wherever practical.
- **Offline-tolerant:** the game should not lose a session because of a temporary connection issue. Full offline gameplay and conflict resolution are later milestones.
- **Deterministic core rules:** game calculations should be testable independently of the interface.
- **No pay-to-win assumptions:** monetization is not part of the MVP.
- **Real-world integrations later:** plan extension points for Strava and Vertical Trail Labs (VTL), but do not make the MVP depend on either.
- **Privacy by default:** import only data needed for a clearly explained feature; request permissions only when the integration is implemented.

---

## 2. Roles and workflow

### Responsibilities

| Role | Responsibility |
|---|---|
| Claude (chat) — PM | Product requirements, scope, architecture decisions, task briefs, acceptance criteria, review of implementation and prioritization of feedback |
| Claude Code — Developer | Implement approved tasks, run checks, update documentation and report files changed, commands run, results and known issues |
| User — Tester / product owner | Test the running build, provide screenshots and reproducible feedback, decide product direction and approve major changes |

### Development cycle

1. PM defines one milestone and its acceptance criteria.
2. Claude Code inspects the repository before editing.
3. Claude Code implements only the agreed scope.
4. Claude Code runs lint, type-check, tests and production build as available.
5. Claude Code reports: summary, files changed, checks run, failures, manual test steps and next blockers.
6. User tests the deployed build and reports observations to the PM.
7. PM triages feedback into bug, usability issue, balancing issue or new feature.
8. Only then is the next task approved.

### Rules for Claude Code

- Read this file and `docs/GAME_DESIGN_BIBLE.md` before starting work.
- Do not silently change the stack, architecture, dependencies or product rules.
- Do not implement future integrations before their milestone.
- Avoid large rewrites; make small, reviewable changes.
- Do not commit secrets, tokens, service keys or `.env` files.
- Never expose Supabase service-role credentials in frontend code.
- Do not claim a feature works unless it has been tested or clearly label it unverified.
- Update this document when an approved technical decision changes.
- Ask the PM when a requirement is ambiguous or conflicts with this specification.

---

## 3. Technical baseline

Versions below are the intended starting baseline, not a reason to force an incompatible package. At project initialization, use stable releases compatible with one another, pin exact dependency versions in the lockfile and record any justified deviation here.

| Layer | Choice | Baseline / policy |
|---|---|---|
| Language | TypeScript | Strict mode enabled |
| UI | React | 19.x |
| Build tooling | Vite | 7.x, or compatible stable release if the current ecosystem requires it |
| Runtime | Node.js | 24 LTS; use the same major version locally and in CI |
| Package manager | npm | Commit `package-lock.json`; use `npm ci` in CI |
| Styling | CSS Modules or organized plain CSS + CSS variables | Avoid adding a large UI framework before there is a demonstrated need |
| Routing | React Router | Stable compatible release; use route-level screens |
| Backend | Supabase | Hosted PostgreSQL, Auth and later Edge Functions |
| Database | PostgreSQL via Supabase | Schema migrations committed to the repository |
| Hosting | Cloudflare Pages | Deploy web/PWA from GitHub |
| Repository | GitHub | Main branch protected where practical; feature branches for tasks |
| Mobile packaging | Capacitor | Later milestone; reuse the web app |
| Testing | Vitest + React Testing Library | Unit tests for game rules; component tests for critical flows |
| E2E testing | Playwright | Introduce once core flows exist |
| CI | GitHub Actions | Install, lint, type-check, test and build on pull requests/pushes |
| Integrations | Strava API / VTL data interface | Future milestones; no dependency in MVP |

### Resolved versions (M0)

Exact versions pinned in `package.json` / `package-lock.json` at project initialization:

| Package | Version | Note |
|---|---|---|
| react / react-dom | 19.3.1 | |
| react-router | 7.18.4 | v8 exists; 7.x kept as the established stable line with React 19 |
| vite / @vitejs/plugin-react | 7.3.7 / 5.2.0 | Per baseline (Vite 8 exists, not adopted) |
| typescript | 5.9.3 | TypeScript 7 exists but typescript-eslint supports `<6.1` |
| vitest | 4.1.12 | 3.x has open security advisories (tinypool, @vitest/mocker) |
| eslint / typescript-eslint | 9.39.5 / 8.72.0 | Flat config |
| @testing-library/react / jsdom | 16.3.3 / 26.1.0 | |
| @supabase/supabase-js | 2.118.0 | M7 foundation (30 October 2026); see docs/SUPABASE_SETUP.md |

Deviations / notes:
- CI and `.nvmrc` use Node 24. `package.json` `engines` allows Node ≥ 22.12 (Vite 7 minimum); the M0 checks were run locally on Node 22.22.0.
- npm 10.9 fails to resolve Vitest 4's optional peer dependencies (`Cannot read properties of null (reading 'edgesOut')`) when *adding* packages. The lockfile was generated with npm 11 (bundled with Node 24). `npm ci` works with both npm 10 and 11.

### Dependency policy

- Do not use floating or wildcard dependency versions.
- Commit the lockfile.
- Keep dependencies minimal.
- Before installing or upgrading a major dependency, explain why and verify compatibility.
- Do not add analytics, advertising SDKs or crash-reporting services in the MVP without approval.

### Environment variables

Use `.env.local` for local development and Cloudflare/Supabase secret settings for deployment. Commit only `.env.example` with placeholder names.

Expected public frontend variables:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

The Supabase anon/publishable key may be used in the client only with appropriate Row Level Security policies. Any service-role key or third-party secret must remain server-side.

---

## 4. Architecture

### High-level structure

```text
React UI (web / PWA / later Capacitor)
        |
        v
Application services and typed domain models
        |
        +--> Game engine (pure TypeScript, independently testable)
        |
        v
Repository / data-access layer
        |
        v
Supabase Auth + PostgreSQL
        |
        +--> Future server-side validation / Edge Functions
        +--> Future Strava integration
        +--> Future VTL data adapter
```

### Architecture rules

1. Game calculations must not live inside React components.
2. UI components must not issue ad-hoc SQL or contain game-balance formulas.
3. Access data through a repository/service layer so storage can evolve.
4. Keep static game definitions separate from player-owned state.
5. Validate important game actions on the server before introducing competitive or shared rankings.
6. Use database migrations; do not rely on manual-only schema changes.
7. Use Row Level Security (RLS) on all player-specific tables.
8. Store times in UTC where applicable and render local time in the interface.
9. Store units explicitly: distance in metres or kilometres consistently; elevation in metres; money as integer minor units or integer game currency; never use floating-point for currency.
10. Use stable IDs for game entities; do not depend on display names as identifiers.

### Suggested repository structure

```text
/
├── DEVELOPMENT.md
├── README.md
├── package.json
├── package-lock.json
├── .env.example
├── public/
├── src/
│   ├── app/                 # app shell, routes, providers
│   ├── components/          # reusable UI components
│   ├── features/
│   │   ├── dashboard/
│   │   ├── training/
│   │   ├── equipment/
│   │   ├── races/
│   │   ├── results/
│   │   └── rankings/
│   ├── domain/
│   │   ├── athlete/
│   │   ├── training/
│   │   ├── equipment/
│   │   ├── race/
│   │   └── economy/
│   ├── game-engine/         # pure rules and race simulation
│   ├── services/            # application-level operations
│   ├── repositories/        # persistence adapters
│   ├── integrations/        # future Strava and VTL adapters
│   ├── styles/
│   └── test/
├── supabase/
│   ├── migrations/
│   └── seed.sql
└── e2e/                     # Playwright tests, when introduced
```

Claude Code may adjust the structure slightly if there is a clear technical reason, but must explain the change before a significant restructuring.

---

## 5. Interface and UX

### Design direction

- Dark-first interface.
- Palette: forest green, charcoal, off-white, orange and ochre accents.
- Sports-management aesthetic with strong terrain and race imagery.
- Cards for summaries and equipment; dedicated screens for training planning and race results.
- Clear status indicators for fitness, fatigue, money, XP and upcoming races.
- Touch-friendly controls; no essential action should require hover.
- Avoid spreadsheet-like layouts on mobile.

### Main navigation

1. **Dashboard** — athlete overview, weekly status, next race and key action.
2. **Training** — seven-day calendar, session selection and training feedback.
3. **Equipment** — owned gear, shop, stats and terrain-specific bonuses.
4. **Races** — event calendar, eligibility, course profile and race entry.
5. **Career** — results, ranking, season progression and achievements.

On mobile, use a persistent bottom navigation bar. On larger screens, adapt to a sidebar or wider layout while retaining the same information architecture and visual identity.

### Cross-platform requirements

- Start with a mobile viewport, then verify tablet and desktop.
- Use responsive layouts, not separate web and mobile implementations.
- PWA installation is a target for the web MVP.
- Capacitor packaging is a later target, not an MVP blocker.
- Do not assume that browser features, native integrations or app-store behavior are identical; verify them when packaging begins.
- Use accessible contrast, keyboard support on web and visible focus states.

---

## 6. MVP scope

> **Note:** §6–§8 are the original technical baseline. Game rules (profiles, attributes, starting
> values, training rewards, progression) are defined in `docs/GAME_DESIGN_BIBLE.md`; the profile and
> attribute lists below were updated to the M2 implementation. Where other parts differ, the Bible is
> the intended design and the code is the delivered state; see §15. Changes are implemented only
> through a milestone approved by the PM.

### Included in MVP

- Local development and deployable responsive web app.
- Dashboard for one player-controlled athlete.
- Four starting profiles (implemented in M2):
  - Climber
  - Sprinter
  - All-rounder
  - Endurance
- Six core attributes (implemented in M2):
  - Endurance
  - Climbing
  - Speed
  - Technical
  - Recovery
  - Consistency
- Weekly training planner.
- Session types: easy run, intervals, hill training, long run, strength, technical practice and rest.
- Separate fitness and fatigue values.
- Experience points and athlete progression.
- Equipment categories: shoes, hydration vest and poles.
- Equipment inventory and in-game shop.
- Twelve initial fictional races, from approximately 8 km / 250 m D+ to 100 km / 5,500 m D+.
- Race simulation using athlete attributes, fatigue, equipment, terrain and race strategy.
- Race results, rewards and basic season ranking against simulated rivals.
- Persistent player progress using Supabase.
- Seed/demo data so the app can be tested without waiting for a long career.
- Automated tests for critical game calculations.

### Explicitly out of MVP

- Strava connection.
- VTL live/API connection.
- Real athlete personal data.
- Multiplayer or live races.
- Payments, subscriptions, ads or premium currency.
- Native-only features.
- Fully playable offline mode with robust synchronization (planned later: offline training and NPC races in M7, owner decision of 6 December 2026).
- Real-world official race names/logos unless licensing and data rights are confirmed.
- Medical advice or real training prescriptions.

---

## 7. Initial game rules — design baseline

These values are starting assumptions for a playable prototype and must be tuned through testing. Keep them in configuration/data, not hardcoded across UI components.

### Athlete attributes

Each attribute is an integer on a 1–100 scale. Starting values per profile live in
`src/domain/athlete/profiles.ts` (Bible §2.3); every profile totals 96 points.

| Attribute | Main influence (Bible §2.3) |
|---|---|
| Endurance | Capacity to maintain performance over long distances |
| Climbing | Performance on uphill terrain |
| Speed | Performance on fast and runnable terrain |
| Technical | Ability to handle technical trails and difficult descents |
| Recovery | Ability to recover from training and fatigue |
| Consistency | Ability to sustain training and perform reliably over time |

Profiles provide a starting distribution with strengths and weaknesses; they must not permanently block a play style.

### Training

Each session has:
- Type
- Duration or workload
- Attribute emphasis
- Fitness stimulus
- Fatigue cost
- Risk/penalty if overused, if implemented
- XP reward

Fitness and fatigue are separate values. A hard session may increase fatigue immediately while its fitness benefit accumulates through recovery. Rest must have a meaningful role.

**The coach's weekly plan** (owner brief, 25 December 2026; `src/game-engine/coachPlan.ts`):
- At the start of a week the coach offers three plans for the days left:
  - **Training load**: for a week without a race.
  - **Recovery and pre-race activation**: lighter, with Friday's activation and Saturday's Rest.
  - **Strong recovery**: mostly Rest.
- The advised plan comes from deterministic rules:
  - Strong recovery with Fatigue 60 or more, or after a hard race (30 Fatigue or more) with Fatigue 30 or more.
  - Otherwise pre-race when Sunday's race is entered, otherwise training load.
- Entering Sunday's race plans the days left again; nothing is caught up late in the week.
- A plan is the existing sessions put on the existing days (`planSession`).
  - Days done, forced Rest days and the race Sunday are never touched.
  - The player accepts, changes any day, or ignores it.
  - The accepted strategy is kept as `week.coachPlan`.
- A better coach advises better, never more progress:
  - Level 0: base plans, and Rest first when Fatigue is high.
  - Level 1: adds its specialty on the quality day.
  - Level 2: adds the race's profile (steep or technical) and plans Fatigue day by day (under a cap, about 30 on race morning).
  - It explains more (1 + level reasons).
  - Sessions keep their own XP, Fitness, Fatigue and attribute gains.

### Race simulation

A race is represented as ordered segments. Each segment includes:
- Distance
- Elevation gain/loss
- Terrain type
- Technical difficulty
- Runnable/climbing/descending characteristics

Race outcome should consider:
- Athlete attributes
- Current fitness and fatigue
- Equipment bonuses
- Segment terrain
- Pacing strategy
- Controlled randomness

The simulator must return a reproducible result when supplied with the same state and random seed. This is essential for automated testing and balancing.

### Economy and progression

- Use one simple in-game currency in MVP.
- Race completion rewards currency and XP.
- Equipment has a price and clearly described effects.
- Unlock requirements must be visible before purchase.
- Do not allow negative currency or duplicate unique inventory entries.
- Persist race results and progression history rather than overwriting past results.

### Balance rule

Do not tune the game around realism alone. Prioritize choices that are understandable, meaningful and fun. All starting values must be adjustable without rewriting the engine.

---

## 8. Data model — conceptual baseline

Final SQL types and constraints are to be proposed by Claude Code and reviewed before implementation.

| Entity | Purpose |
|---|---|
| `profiles` | Auth-linked player profile and preferences |
| `athletes` | Player's career athlete, archetype, level and attributes |
| `training_sessions` | Catalog of available training session definitions |
| `training_days` | Planned/completed sessions by athlete and date |
| `training_state` | Current fitness, fatigue and other derived state |
| `equipment_catalog` | Static equipment definitions and effects |
| `inventory` | Items owned by each athlete |
| `races` | Race definitions and entry requirements |
| `race_segments` | Ordered course segments |
| `race_results` | Historical race outcomes and rewards |
| `seasons` | Season definitions and status |
| `rivals` | Simulated rival profiles |
| `leaderboard_entries` | Season ranking values |
| `game_events` | Optional audit/event history for key progression actions |

Use UUIDs or other stable IDs where appropriate, foreign keys, sensible indexes and database constraints. Static catalogs may be seeded from SQL migrations. Player-specific tables must enforce ownership through RLS.

Do not build every table in the first commit. Implement only the schema needed for the current milestone.

---

## 9. Security, persistence and integrity

- Supabase Auth is the planned identity provider.
- Enable RLS for player-specific tables before connecting the UI.
- A player must not be able to read or mutate another player's private state.
- Do not trust client-submitted race rewards, XP, currency or leaderboard scores once competitive ranking matters.
- In MVP, client-side simulation may be acceptable for rapid prototyping, but document the limitation.
- Before public/competitive launch, move reward calculation and other sensitive mutations to trusted server-side logic.
- Never place secret API tokens in frontend variables.
- Validate inputs and handle network errors, duplicate submissions and retries.
- Provide loading, empty, success and error states in the UI.

### Account statuses (owner request, 24 December 2026)

Each player has one or more statuses:
- **Regular player:** free, with ads and everything else in the game.
- **Trail Founder:** accounts registered (Play Games or email, not an anonymous guest) during the
  beta, free and for good (owner, 24 December 2026).
- **Trail Supporter:** bought in the app (4.99 €).

How it works:
- The statuses live on the database's profile (`20261224100000_account_status.sql`).
  - `profiles.founder` is set while `account_config.founder_open` is true, for a registered account:
    when its profile is created, or when a guest registers (`20261224130000_registered_accounts.sql`).
  - The window is open now. Every registered account that existed on 24 December 2026 is a founder.
  - The owner closes the window in Trail Studio (Analysis › Account statuses) when the game launches.
- `profiles.packs` holds the packs bought:
  - `reward-freedom` (1.99 €);
  - `trail-supporter`, which includes Ads Freedom.
  - Only a registered account can buy a pack (a guest's would be lost with the phone): the server
    answers `purchase-needs-account`, and the shop asks a guest to sign in first.
  - Only the service role writes packs: `record_purchase` (`20261224120000_play_purchases.sql`), once
    `career-ops` has checked the Google Play purchase with Google (`purchase` op, `src/server/googlePlay.ts`).
  - Trail Supporter's 100 Premium Coins (economy.csv `supporter_premium_coins`) are given once
    (`GameState.packGifts`). The packs are sold only in the Play Store app (shell 11); see docs/ANDROID.md.
- Every career op copies the profile's status into `GameState.account`.
  - The client's copy is never taken.
  - If the profile cannot be read, the career keeps the status it was saved with.
- **Ads Freedom** (pack id `reward-freedom`, its first name) gives the ad bonuses without the ads:
  - the NPC race +50% is added at the finish (`adBonus.freedom`);
  - the daily video extra is added when the daily reward is collected (`reward.freedom`).
- The statuses show in Settings (Account status) and on a runner's card in the chat (Founder and Supporter only).
- **Premium Coins** (owner request, 25 December 2026): 50 for 0.99 € and 100 for 1.50 €, consumable
  Google Play products. Each purchase is recorded once (`record_coin_purchase`), its coins given once
  by the career (`coinPurchases`), then consumed by the server.

---

## 10. Future integrations

### Strava — later milestone

Potential features:
- OAuth connection.
- Import activities with explicit user consent.
- Map activity fields to game challenges.
- Idempotent import: the same activity must not grant rewards twice.
- Disconnect/revoke flow and deletion of imported data where required.
- Respect Strava API terms, scopes, quotas and current branding requirements.

Do not assume every desired metric is available. Verify the current API capabilities and access requirements before implementation.

### Vertical Trail Labs (VTL) — later milestone

Potential features:
- Import or consume approved race/course data.
- Build richer terrain profiles for race simulation.
- Use aggregate performance patterns for simulated rivals, only where data rights permit.
- Keep VTL integration behind an adapter so the game can work without it.
- Confirm available API/export formats and permitted use before coding the integration.

Neither integration may block core gameplay or app startup.

---

## 11. Milestones and acceptance criteria

### M0 — Repository foundation

**Status:** Delivered and accepted. Merged into `main` with merge commit `694bf6b`.

**Goal:** establish a clean, deployable application skeleton.

Acceptance criteria:
- React + TypeScript + Vite application runs locally.
- Strict TypeScript enabled.
- Responsive shell with dark theme and mobile navigation.
- Routes/placeholders for Dashboard, Training, Equipment, Races and Career.
- Lint, type-check, test and production build scripts exist and pass.
- `.env.example` exists; secrets are not committed.
- README explains local setup and deployment.
- GitHub deployment to Cloudflare Pages is documented or configured, depending on repository access.

### M1 — Dashboard and Training prototype

**Status:** Delivered, tested by the owner on the Cloudflare Pages preview (Android) and accepted.
Delivered in commit `dd61ee6`; merged into `main` with merge commit `e0d8822`.

**Goal:** a playable, persistent, single-player training-management prototype on the Dashboard and
Training screens, without authentication or a backend.

Delivered scope (as approved by the PM; this replaces the original M1 draft):
- Fixed All-rounder demo athlete: Level 1, 0 XP, Fitness 50, Fatigue 10, six attributes at 50
  (unchanged during M1).
- Deterministic seven-day plan (Easy run, Intervals, Strength, Rest, Hills, Long run, Rest), repeated
  every week.
- Seven sessions with XP / Fitness / Fatigue values in `src/domain/training/sessions.ts`; Fitness and
  Fatigue clamped to 0–100.
- Levels by cumulative XP in `src/domain/athlete/levels.ts` (1: 0–99, 2: 100–249, 3: 250–449, 4: 450+).
- Daily state machine: only the current day can be edited or executed, exactly once; after day 7 a new
  week starts and progression is kept.
- Versioned localStorage save (`trailgame.save`, `schemaVersion: 1`) behind a repository interface;
  invalid or unsupported saves recover to a new demo with a notice.
- Reset demo action; unit and integration tests for rules, engine, persistence and both screens.
- Equipment, Races and Career remain placeholders.

Moved out of M1 (not yet scheduled): equipment purchase, race entry and simulation, race rewards and
career progression. They will be assigned to milestones defined by the PM following the Bible (§15).

### M2 — Athlete Progression

**Status:** Delivered and formally accepted by the General PM on 28 October 2026, with documented
non-blocking limitations. Merged into `main` with merge commit `c1f22a0` (implementation commit
`2058f48`).

Validation:
- Owner-reported: tested by the owner on the Cloudflare Pages preview.
- Independently rerun technical validation at `c1f22a0`: 182 automated tests passed; lint, type-check
  and production build passed; GitHub Actions CI passed on `main`.
- Not independently verified by the developer: physical-device behaviour and the Cloudflare
  deployments.

Documented non-blocking limitations (from the final audit):
- Displayed Fitness and the Training preview can lag after more than 24 h in the foreground without
  any action or tab switch; decay is applied before every state change, so saved data is unaffected.
- Attribute 100 is not reachable in M2 (Level 5 grants 8 points in total); the cap is enforced and
  tested in the engine.
- With two tabs open on the same career, the last save wins (no cross-tab sync); rewards and points
  are never duplicated, but an update can be lost.
- A saved decay reference in the future (device clock moved back) causes no decay until the device
  clock passes it.

**Goal:** athlete creation with four profiles and long-term progression through levels, attribute
points and real-time Fitness decay, as specified in the PM brief and Bible §2–§6.

Delivered scope:
- Profile selection (Climber, Sprinter, All-rounder, Endurance) before a career exists; attributes from
  `src/domain/athlete/profiles.ts`. New careers: Level 1, 0 XP, Fitness 20, Fatigue 0, 0 points.
- Training rewards in `src/domain/training/sessions.ts`: XP / Fitness / Fatigue — Easy run 9/2/5,
  Intervals 16/3/14, Strength 11/2/8, Hills 14/3/12, Long run 18/3/16, Trail technique 11/2/6,
  Rest 0/0/−12 (Rest changed to −8 after M2; see "Gameplay changes after M2"). Weekly plan unchanged; Trail technique is selectable but not in the plan.
- Levels at 0 / 100 / 250 / 450 / 700 XP (`src/domain/athlete/levels.ts`). Each level gained grants
  2 attribute points. Level and earned points derive from XP; the save stores points spent, so
  points can be neither lost nor granted twice.
- Attribute screen (`/attributes`): +1 per action, capped at 100; stale or repeated requests are
  rejected by the engine (`src/game-engine/attributes.ts`). No automatic attribute growth.
- Fitness decay (`src/game-engine/fitnessDecay.ts`): −1 per complete 24 h since the reference, which
  is set at career creation and on each completed non-rest session (not Rest). Applied on load, when
  the tab becomes visible again and before each action; the reference advances by whole periods so
  partial time is kept and no period is applied twice. Invalid or future references reset to now.
  Independent of the simulated week.
- Save schema v2 (`src/repositories/gameRepository.ts`). Loading never writes or deletes. v1 saves,
  unknown versions and malformed data show a blocking screen (Restart Career / Exit); Restart needs an
  explicit acknowledgement and only overwrites the old save when a new profile is confirmed. Exit
  leaves the save untouched.
- Approved UX decisions (D1–D4): the blocking screen also covers malformed and unsupported saves;
  Exit shows a static "save left untouched" screen; every route shows the setup flow until a career
  exists; Reset demo deletes the career and returns to profile selection.
  (D3 was later superseded by UI Improvements v1: the navigation is now hidden in the setup flow.)

### Training, levels, races and shop changes (owner decisions, 29 October 2026, after M4)

On the working branch, not merged.

- **Training:**
  - Default week of 4 training days and 3 rest days: Easy, Intervals, Rest, Hills, Rest, Long run,
    Rest. Sunday is also race day.
  - Strength now adds +4 Fatigue (was +8) and Trail technique +3 (was +6). Other values are
    unchanged.
  - The default plan now adds +57 XP, +5 Fitness and +23 Fatigue a week (was +68, +9 and +39).
    Followed without changes it reaches injury risk on Saturday of week 4 (was Tuesday of week 3).
- **Levels to 50** (`MAX_LEVEL`, `src/domain/athlete/levels.ts`):
  - Same curve, each level costing 50 XP more: 10 at 2,700, 20 at 10,450, 30 at 23,200, 50 at
    63,700.
  - Levels 1–5 are unchanged, so no saved career changes level.
  - Attribute points stay 2 per level (98 at level 50).
- **Races:**
  - Recommended levels: Open 4/6/8 (owner decision, 30 October 2026; were 1/4/8), Trail 11/14/18, Mountain 21/25/28, Elite 31/40/50. Category
    levels are 1/11/21/31.
  - Fees halved: Trail 50/125, Mountain 125/300, Elite 300/700.
  - The field's typical runner now reaches Fitness 90 at level 30
    (`min(90, 25 + 65 × (L − 1) / 29)`; was level 7) and keeps its attributes formula. The approved
    model is otherwise unchanged.
  - The prototype and `docs/race-simulation/results.md` are regenerated. Reference times are
    unchanged; positions in races recommended above level 1 change because the fields changed.
- **Coins:** new careers and careers saved before coins existed start with **25**. Existing
  balances are not changed.
- **Shop** (`src/domain/equipment/items.ts`, `buyItem`):
  - Items: hydration backpack 150, poles 100 and trail shoes 200 coins. The starter shoes are owned
    from the start.
  - Buying needs a confirmation (price and balance after), charges once and never goes below 0.
    Items without enough coins show the shortfall.
  - Owned items are saved in `ownedEquipment` (older saves own the starter shoes) and can be
    equipped, one per slot.
  - Only the starter shoes have artwork; the other items show an icon and are not drawn on the
    avatar yet.
- **Equipment race effects — approved and implemented (owner, 29 October 2026).** Each item helps
  where it makes sense. Below, the time change and position for an All-rounder at Fitness 60 and
  Fatigue 20:

  | Item | Effect | RACE-001 | RACE-004 | RACE-007 | RACE-008 | RACE-012 |
  |---|---|---:|---:|---:|---:|---:|
  | Poles | climbs −4 % | −1.4 % (#6→#4) | −2.0 % (#27→#25) | −2.2 % | −2.2 % | −2.3 % |
  | Trail shoes | technical-descent penalty halved | 0 % | −1.1 % | −2.2 % | −3.2 % | −3.3 % |
  | Hydration backpack | slowdown over distance −20 % | −0.3 % | −0.7 % | −1.7 % | −2.2 % | −5.2 % |
  | All three | | −1.7 % (#6→#3) | −3.7 % (#27→#23) | −6.1 % (#47→#40) | −7.4 % | −10.5 % |

  - The effects are stored on each item (`raceEffect` in `src/domain/equipment/items.ts`) and
    applied by `raceSeconds`. Several items multiply.
  - The equipped items are saved with each race result.
  - "Equipment (…)" appears in the result explanation only when it changed the time.
  - The field's typical runner has no equipment. Training is never affected.
  - The prototype reproduces this table (`results.md` §10) and checks the effects against `src/`.
- **Balance check after these changes** (one-off 16-week simulation, All-rounder, real game code):

  | Policy | Result |
  |---|---|
  | Default plan, no races | 6 injuries; Fitness 5 |
  | Careful (rest when Fatigue would pass 75), no races | No injuries; Fitness 20 → 30 (before these changes it fell to 3) |
  | Default plan + a race every Sunday | 10 injuries; Fitness 0 |
  | Careful + a race every Sunday | No injuries; Fitness falls to 4; 164 coins |

  Racing every week still piles up Fatigue: a race adds 10–14 and takes the Sunday rest. Racing
  every 2–3 weeks with a careful plan is sustainable; that choice is left to the player.

### Equipment rules and strategic shop (owner, 29 October 2026)

**Rules 1–4 are met and now pinned by tests** (`src/game-engine/equipmentRules.test.ts`):
1. **Independent bonuses:** effects are race multipliers, never attribute points. Attributes, spent
   points, levels and training stay identical with any equipment, before and after a race.
2. **Only while equipped:** the simulation reads `state.equipment` when the race starts.
3. **One per slot:** equipping another item replaces the previous one, and its bonus stops.
4. **Inventory:** bought items stay in `ownedEquipment` when unequipped.

**Rule 5 is not met yet: the current shop is a ladder.**
- No item has a downside, so wearing everything is always best.
- The trail shoes beat the starter shoes on every course.

**Owner's catalog (29 October 2026), implemented.** It replaces the trade-off proposal and the
first items:
- **Two kinds of effect:** attribute bonuses that apply in the race only (rule 1), plus time
  multipliers. Both are defined per item in `src/domain/equipment/items.ts`.
- **Items bought before:** they keep their id and become Poles lvl 1, Hydration backpack lvl 1
  and Technical trail shoes lvl 2. There is no refund (owner decision) and no save migration.

| Item | Price | Race effect |
|---|---:|---|
| Trail shoes lvl 1 | 35 | Speed +1, Technical +1 |
| Technical trail shoes lvl 2 | 70 | Technical +4, technical-descent penalty −30 % |
| Light trail shoes lvl 2 | 70 | Speed +3, descents −2 %, technical-descent penalty +30 % |
| Poles lvl 1 | 25 | Climbing +2, flats +1 % (balance review: was Endurance +1, flats +3 %) |
| Poles lvl 2 | 50 | Climbing +3, Endurance +1, flats +1 % (was Endurance +2) |
| Hydration backpack lvl 1 | 30 | Endurance +1, wear over distance −10 % (was Endurance +2) |
| Hydration backpack lvl 2 | 90 | Endurance +2, wear over distance −15 % (was Endurance +3) |

Effects per race and the best loadout are in `docs/race-simulation/results.md` §10; the prototype
checks every item's effect against `src/`.

**Findings (All-rounder, Fitness 60, Fatigue 20):**
1. **The shoes are a real choice:**
   - The light shoes are best on runnable courses (−3.9 % in RACE-001, almost nothing in ultras).
   - The technical shoes are best on technical courses (−3.6 % in RACE-012, nothing in RACE-001).
2. **Poles and backpack:** the attribute bonuses outweigh the flats cost, so they help almost
   everywhere.
   - Only Poles lvl 1 costs time in the flattest race (+0.2 % in RACE-001).
   - Level 2 is better than level 1 in its slot, as decided ("an upgrade").
3. **The full loadout is strong:**
   - −7 % in Open races (6th → 1st in Forest First Steps) up to −14 % in the longest ultra.
   - At these prices (25–90 coins) it is affordable early.

Possible adjustments if wanted:
- smaller attribute bonuses;
- larger flats costs;
- a level requirement for lvl 2 items.

**Balance review (PM proposal, owner approval 30 October 2026):** see
`docs/EQUIPMENT_BALANCE_REVIEW.md`. Poles and backpacks lose 1 Endurance each (Poles lvl 1 none),
shoes and prices are unchanged. Poles lvl 1 slow flats by 1 % instead of 3 %: with the proposal as
written they were up to 0.9 % slower than no poles in short races; at 1 % they help in every race
(−0.1 % to −1.0 %). Full loadout for the typical runner: about −6 % in Open races and −12.6 % in the
longest ultra at Fitness 60 / Fatigue 20 (was −7 % / −14.4 %). The findings above describe the
values before this review.

### Recovery bonus on Rest (owner decision, 29 October 2026)

After the M4.4 balance finding the owner kept the training values ("in real life you balance
training and recovery; be smart") and added one rule (`src/domain/training/recovery.ts`):
- **Rule:** Rest recovers 2 more Fatigue for every 3 Recovery points above the profile's starting
  Recovery. It applies to planned and forced Rest days.
- **Where it shows:** the Training planned effects and the Attributes screen.
- **Reach:** Recovery only grows by spending attribute points (2 per level), so by level 5 the bonus
  is at most −4 (Rest −12) with all 8 points in Recovery.
- **Unchanged:** other session values and the injury rule.

### Gameplay changes after M2 (owner decisions, 28 October 2026)

Requested by the owner during UI Improvements v1; implemented in a separate commit.

- **Rest:** Fatigue −8 (was −12) and Fitness −2 per Rest day (was 0), including forced Rest days
  (Fitness −2 added on 28 October 2026, owner decision). Rest still grants no XP and still does not
  reset the Fitness decay reference. Other session values unchanged.
- **Injury** (`src/domain/training/injury.ts`): completing a non-rest session that leaves Fatigue
  above 95 (measured after the session) injures the athlete. Training is never blocked; the player is
  warned first. The injured session grants no XP, Fitness drops by 15 instead of the session gain,
  and the next 5 days are forced to Rest (carried into the next week if needed) and cannot be
  changed. Implementation choices not specified by the owner: the session's Fatigue cost still
  applies, and it still counts as training for the Fitness decay reference.
- **Consequences:** the unchanged default weekly plan now adds +39 Fatigue and +9 Fitness per week
  (was +13), so a player who never changes the plan is injured on Tuesday of week 3. An injury now
  costs 15 Fitness plus 2 per forced Rest day (10 over 5 days), plus any inactivity decay.
- **Saves:** new `forcedRestDays` field and optional `injured` flag on day outcomes; still schema v2.
  Careers saved before these fields load with no forced Rest days.

### UI Improvements v1

**Status:** UI/UX pass defined in `docs/UI_IMPROVEMENTS.md`; not a gameplay milestone. Merged into
`main` on 28 October 2026 (`08017b3`, owner authorization). The runner creation flow and the
Dashboard runner were later extended by Avatar creation Stage A (next section).

- **Runner creation — implemented.** Two steps with no page scroll at 360×640 and 412×915:
  (1) Female/Male toggle (Female preselected), a snapping profile carousel with dots, six attribute
  bars — strengths green with ▲, neutral values grey, weaknesses very soft red with ▼ (owner
  decision, 28 October 2026) — and a fixed "Choose [profile]" button; (2) runner name
  (required, 1–16 characters, trimmed) with a preview. The bottom navigation is hidden on every
  screen shown before a career exists, including the incompatible-save warning.
- **Cosmetic identity:** `athlete.sex` (`female` | `male`) and the chosen name are saved; sex never
  affects gameplay values. Save schema stays v2: careers saved before the field existed load with
  `sex: 'male'` (owner decision), without being rewritten on load.
- **Creation artwork:** final images go in `assets/runner/creation/{sex}/{profile}.webp` (or `.png`)
  and are picked up without code changes; profiles without an image show a labelled placeholder.
  Climber (female and male) uses the owner's illustrations (`assets/runner/Climber_women.jpg`,
  `Climber_men.jpg`, kept as sources), prepared with `scripts/prepare_creation_art.py`: white
  background removed (including gaps between limbs and poles), cropped and placed on a transparent
  640×960 (2:3) canvas with the feet on a common baseline, saved as WebP (60 kB and 77 kB). The
  other six images are still placeholders. On phones up to 700 px tall the brand bar is hidden during
  the setup flow so the runner image has more room.
- **Dashboard — implemented.** The first screen fits between the brand bar and the bottom navigation
  at 360×640 and 412×915: "Name - Profile · Lv N" and "Week N · Monday" above a centred runner,
  attributes on the left (full names, with the bar and value on the line below each name — owner
  decision), Level, XP (bar to the next level), Fitness and
  Fatigue on the right. Fatigue of 70 or more is shown as "High" in a warning colour (display-only
  threshold, not a gameplay rule). Attribute points, Today, the week summary and Reset demo are cards
  below the first screen (owner decision).
- **Dashboard runner:** separate from the creation art. Shows the runner's avatar plus stacked
  equipment layers (`src/features/dashboard/dashboardArt.ts`). There is no equipment system yet, so it
  shows the avatar only. (The labelled placeholder body of UI v1 was replaced by the avatar in Stage A.)
- **Week days:** labelled Monday–Sunday (`src/domain/training/weekdays.ts`); day 1 of every simulated
  week is Monday, independent of the real date (owner decision).
- **Training — implemented.** No page scroll at 360×640 and 412×915, including the injury and
  feedback states: a Monday–Sunday strip (session icon, status, today highlighted), then the selected
  day's full detail shown directly below it — no "Details" button and no popup (owner decision,
  28 October 2026, replacing the spec's popup and the first implementation's bottom sheet). Tapping a
  day's tab shows its detail: for today, the session selector, description, XP/Fitness/Fatigue
  effects (before → after) and the complete button; for other days, the planned effects or the
  result. Only today can be changed or completed. Only existing data is shown — not duration,
  distance or intensity (owner decision). After completing a day the button shows "Saved ✓" and
  ignores taps for 0.7 s, so a double tap cannot complete two days. Injury risk shows a warning and
  the button "Complete anyway — injury"; during forced Rest the selector is locked and the detail
  shows the forced rest days left. The feedback message names the completed day and its effects;
  the next day is highlighted in the strip, and a new week is announced.

### Avatar creation — Stage A

**Status:** PM brief "Avatar creation & progressive customization", Stage A only. Merged into `main`
on 29 October 2026 (`f2c7898`, owner authorization). Owner decisions (28 October 2026): the developer's
recommendations were accepted except one — **shoes are equipment**, not part of the appearance.

- **Style (superseded on 29 October 2026 by the owner's layered artwork, next section):** the painted illustrations stay on the profile cards only. The avatar is a separate SVG
  drawing — standing, three-quarter view facing right — in `src/components/avatar/Avatar.tsx`, reused
  by creation and the Dashboard. After owner review (the first coloured drawing was rejected), it is
  a **black silhouette placeholder** with a light rim (owner decision, 28 October 2026) until final
  layered artwork exists. The customization options are kept: hairstyles change the outline, and
  skin tone is saved and shown on its colour swatch ("Skin tone shows with the final art").
- **Flow:** Profile → Appearance → Name (three steps). The Female/Male toggle is on the profile step
  and mirrored on the appearance step (one shared choice). The name step is the final confirmation
  with the avatar preview. No page scroll at 360×640, 412×915 and 1280×800.
- **Options** (`src/domain/athlete/appearance.ts`, stable ids): 3 hairstyles per sex (female
  `ponytail`, `bob`, `braid`; male `short`, `buzz`, `curly`), 4 skin tones (`tone-1`…`tone-4`, colours
  as CSS variables in `Avatar.module.css`), and one outfit, `basic` (white top, dark shorts). Tabs
  Hair / Skin / Outfit with 48 px swatches. Changing sex keeps the hairstyle's position in the list.
- **Shoes:** equipment, not appearance. There is no equipment model, so the avatar is drawn without
  shoes (bare feet) and never shows shoes as equipped. Shoes and other equipment will be layers on the
  avatar canvas (`AVATAR_VIEWBOX`, 80 × 216) once an equipment model says an item is equipped:
  `assets/runner/dashboard/{sex}/equipment/{item}.svg|webp|png`.
- **Saves:** new `athlete.appearance` (`{ hair, skin, outfit }`); still schema v2, no migration.
  Careers saved without it load with the default for their sex (first hairstyle, `tone-2`, `basic`)
  and are not rewritten on load; unknown or invalid values fall back to the default field by field and
  never make a career fail to load. `sex` keeps its meaning. Appearance has no gameplay effect (tested).
- **Out of scope (unchanged):** shop, currency, unlocks, rewards, inventory, equipment effects,
  monetization.

### Dashboard name plate (owner decision, 29 October 2026)

The runner fills the first screen's height behind the semi-transparent side cards, with no empty
space above it. A video-game style name plate over the head shows the name and "Profile (Lv N)".

### Avatar artwork and cosmetic equipment (owner decisions, 29 October 2026)

Replaces the silhouette and the Stage A placeholder options above. On the working branch, not merged.

- **Artwork:** the owner's layered images: 4 men and 3 women in `assets/runner/bodies`, a white
  T-shirt in `clothing` and starter shoes in `footwear`, all on one 1024 × 1536 canvas.
  - `scripts/prepare_avatar_art.py` converts them to WebP layers on a 640 × 960 canvas in
    `assets/runner/avatar/` (about 300 kB in total, from 4.4 MB). It also removes a leftover white
    patch next to the neck of `woman_03`.
  - The originals are not modified.
  - The avatar (`src/components/avatar/Avatar.tsx`) stacks body → shoes → top. It is used in creation
    and on the Dashboard; the painted Climber illustrations stay on the profile cards.
- **Options** ("keep hair + skin", owner decision): each body has its face, hair and skin painted in.
  - **Skin** chooses the body: tones 1–3 for women and 1–4 for men, lightest first by measured skin
    lightness (`female-1` = woman_03, `female-2` = woman_02, `female-3` = woman_01; `male-1` =
    mens_04, `male-2` = mens_03, `male-3` = mens_02, `male-4` = male_01).
  - **Hair** has one option, "As drawn", with a note that more hairstyles need hair artwork.
  - **Clothing:** "No shirt" (default, as drawn) or "White T-shirt" (owner decision), for both sexes.
  - Switching sex keeps a valid tone: men's tone 4 becomes tone 3 for women.
- **Saves:** older or Stage A appearance values (hairstyles, `basic`) fall back field by field to the
  defaults (as drawn, tone 2, no shirt) and never reject a career.
- **Shoes = equipment** (owner decision):
  - The avatar shows no shoes by default: men in socks, women barefoot.
  - Every runner owns the **Starter shoes** (Bible §8.1); they start unequipped.
  - The Equipment screen lists them with **Equip** / **Take off**. The equipped shoes are drawn on
    the avatar in creation previews and on the Dashboard.
  - Saved as `equipment` (equipped item ids, one per slot; older saves: none).
  - Cosmetic only: no effect on training or races (tested). The race simulation does not read
    equipment.

### Appearance after creation, level unlocks and face zoom (owner request, 30 October 2026)

- **Appearance screen** (`/appearance`, "Change look" on Equipment): the same Skin / Hair / Clothing
  editor as career creation (`src/features/appearance/AppearanceEditor.tsx`), for the current
  runner. Each change is saved at once through `setAppearance` (`src/game-engine/appearance.ts`),
  which refuses values the runner's sex has no art for (`invalid`) and options above the runner's
  level (`locked`). The sex cannot change. Cosmetic only: nothing else in the state changes.
- **Level unlocks:** one T-shirt colour per level, Level 2 to Level 13 (red, orange, yellow, lime,
  green, teal, sky blue, blue, purple, pink, navy, black; `TSHIRT_COLORS`). They tint the white
  T-shirt artwork (SVG colour matrix, shading kept), so they need no new art.
  - Locked colours show dimmed with "Lvl N" on the Appearance screen; career creation (Level 1)
    hides them and says new colours unlock as you level up.
  - The level-up messages (training feedback and race result) name what was unlocked, with a
    "Change look" link.
  - Saved as `outfit: 'tshirt-<colour>'` in the existing appearance; unknown values still fall
    back to "No shirt". Levels 14–50 unlock nothing yet: they need new art (hairstyles, caps,
    sunglasses, shorts), to be added to the same table.
- **Face zoom:** on the Hair tab (creation and the Appearance screen) the preview zooms in on the
  head and shoulders (×3.2, 450 ms, no animation with reduced motion) and zooms back out on the
  other tabs. The frame keeps its size.

### Career screen (owner request, 30 October 2026)

`/career` replaces the placeholder with three sections, all read from the saved race results
(`src/game-engine/career.ts`; nothing new is stored):
- **Medal table:** gold (1st), silver (2nd) and bronze (3rd) by category (Open, Trail, Mountain,
  Elite) and in total, with the races run.
- **Personal bests:** for each race run, the best position and the best time (they can come
  from different runs), each linking to its result; and how many times it was run.
- **Race history:** every race, newest first: week and day, race, position of 50 (with its medal)
  and time. Each row opens the result with all 50 runners.

### Owner's bodies and heads in the game (30 October 2026)

Art rules: `docs/AVATAR_ART_SPEC.md`.
- **Bodies:** `bodies/{men|women}_body_01_tone{n}.png` replace the earlier bodies (deleted with
  the owner's approval). Tones follow the owner's numbering, tone 1 darkest (it was lightest
  first): saved careers keep their tone number, so their skin can look different; it is cosmetic
  and can be changed in "Change look". The white T-shirt and the starter shoes still fit; so do
  the placeholder vest and poles.
- **Heads:** `heads/lvl{L}_{men|women}_head_{NN}_tone{n}.png`, drawn over the body's basic head.
  The catalog is read from the prepared file names (`src/domain/athlete/heads.ts`): one head per
  sex, level and design, offered in the tones it has art for; named "Hairstyle N" per sex in
  unlock order; id `head-l{L}-{NN}` (saved in `appearance.hair`; `natural` is the basic head).
- **Hair tab:** the basic head plus the tone's heads, locked ones with "Lvl N" (hidden at
  creation). Choosing another skin tone keeps the head only if it has art in that tone, otherwise
  the basic head. Level-up messages name the heads unlocked for the runner's sex and tone.
- **Cleanup on preparation** (`scripts/prepare_avatar_art.py`; originals untouched): loose specks
  removed, leftover white taken out of the edges (two passes), and the bottom of the neck faded
  over 22 px so the join with the body does not show. The black ponytail
  (`lvl1_women_head_03_tone2`) keeps a few light streaks inside its outline: best retouched in
  the source.
- **Today's art:** men tones 1–3 have Hairstyle 1 (Level 1); women tone 2 has 3 heads and tone 3
  has 5 (Level 1 and 2). Women tone 1 and men tone 4 have only the basic head.

### Weekly Consistency, no attribute cap, coins at the top (owner decisions, 30 October 2026)

- **Consistency rewards finished weeks** (owner decision, 30 October 2026; first set to +0.1 per new
  real day played, changed the same day): completing the last day of a week (training, Rest or
  race), which saves it, adds Consistency +0.1 (`WEEKLY_CONSISTENCY_GAIN`, `completeCurrentDay`).
  Shown in the Training feedback: "Consistency +0.1 (week completed)". Saves of the daily version
  load; their `lastPlayedDay` field is dropped.
- **No attribute cap:** training and attribute points can raise attributes past 100
  (`ATTRIBUTE_MAX` removed; `ATTRIBUTE_SCALE` = 100 is only where bars are full). Saves accept any
  value ≥ 1. The race formula's technical-descent penalty stops at Technical 100 and never turns
  into a bonus (`Math.max(0, 1 − Technical/100)`; mirrored in the prototype).
- **Dashboard coins** moved from the Condition column to the top right, on the week/day line.
- **Year progress** (owner choice, option a): the Dashboard top bar shows the career year and week
  on the left ("Year 1", "Week 24 / 52 · 46%" and a bar), the day in the centre (short name below
  360 px wide) and the coins on the right. A year is 52 weeks; week 53 starts Year 2
  (`getCareerProgress`, `WEEKS_PER_YEAR`).

### Fractional Fitness and attributes trained by sessions (owner decision, 30 October 2026)

After the 16- and 52-week simulations (`docs/SEASON_SIMULATION_16W.md`):

| Session | Fitness before → now | Trains (+0.1) |
|---|---|---|
| Easy run | +2 → +0.5 | Endurance |
| Intervals | +3 → +0.75 | Speed |
| Hills | +3 → +0.5 | Climbing |
| Long run | +3 → +1 | Endurance |
| Strength | +2 → +0.5 | Recovery |
| Trail technique | +2 → +0.25 | Technical |
| Rest | 0 after an active day, −2 after Rest (unchanged) | — |

- XP and Fatigue are unchanged. Injured sessions, Rest and races train no attribute; attributes have
  no upper limit (`ATTRIBUTE_GAIN_PER_SESSION`, `SessionDefinition.attribute`, `DayOutcome.attributeGain`).
- **Decimals:** Fitness, Fatigue and attributes are kept at 2 decimals (`roundStat`) so repeated
  fractions never drift, and shown with 1 decimal (`formatStat`): "20.5", "16.1". Changes are shown
  exactly ("+0.75", "+0.1"), so a session's effect is never rounded away.
- **Where it shows:** Training (today's effects and "Trains Endurance +0.1 (16.0 → 16.1)", planned
  and completed days), the Dashboard Today card, Dashboard and Attributes values, race explanation.
- **Saves:** decimals with at most 2 places are accepted; older whole-number saves load unchanged.
  The attribute total must now be at least the profile total plus points spent (training adds to it).
- **Simulation (sensible player):** Fitness about +0.6 a week, slightly below the typical runner of
  the level for 4 months, then a few points ahead; mid-field to podium over a year.
- **Consistency:** no session trains it; it rewards finished weeks (see the next decision).

### Recovery Rest and decay on played days (owner decisions, 30 October 2026)

After the 16-week simulation (`docs/SEASON_SIMULATION_16W.md`) showed a sensible daily player at
Fitness 0 by week 6:
- **Decay only for days not played:** completing any day (training, race or Rest) resets the
  Fitness decay reference (`completeCurrentDay`). The decay notice now says "without playing".
- **Grace day:** the first full 24 h without playing costs nothing (`DECAY_GRACE_PERIODS`), so
  playing once a day at the same time never decays (it cost 1 a day before). The reference only
  advances by the periods charged, so the free day is never granted twice in one absence.
- **Recovery Rest:** a Rest right after a training day or race keeps Fitness (0 instead of −2;
  `RECOVERY_REST_FITNESS`, `isRecoveryRest`). It was +1 first; at +1 a sensible player reached
  Fitness 96 at level 3 and won every Open race from week 8 (owner chose option b: 0). A second Rest in a row keeps −2; forced Rest after
  an injury always −2. Today's hint and the planned effects of future days show which applies.
- **Previous day:** saved as `previousDayActive` (set by every completed day, so it carries from
  Sunday to Monday). Older saves derive it from the previous day of the current week; on Monday it
  is unknown and gives no bonus. New careers start with no bonus.

### Equipment on the avatar, coins symbol, Open levels (owner decisions, 30 October 2026)

- **Avatar shows all equipped gear** (bug: only the starter shoes had art, so other shoes showed
  the runner barefoot, and backpack and poles were never drawn). `src/components/avatar/Avatar.tsx`:
  - Shoes without their own art reuse the starter-shoe art, recoloured per model (Trail shoes blue,
    Technical orange, Light lime). Only the bluish shoe pixels are recoloured; the grey socks are
    not. The shop shows each shoe on the avatar's feet.
  - Poles: placeholder vector poles held in the hands, drawn behind the body (lvl 1 aluminium with
    a red band, lvl 2 carbon with an orange band).
  - Backpack: placeholder vector running-vest front (straps, chest pockets with soft flasks,
    sternum straps) drawn over the top (lvl 1 slate, lvl 2 charcoal with orange trim).
  - All bodies share the same neck, shoulder and hand positions, so one set of coordinates fits
    all. Owner artwork can replace any placeholder later.
- **Coins:** a gold coin symbol (`src/components/Coins.tsx`) with the balance on the Dashboard
  (Condition column) and on Equipment, and next to each item's name in the shop.
- **Open races** at levels 4, 6 and 8 (were 1, 4 and 8). Open entry stays free; a new runner
  (Fitness 20) now finishes about 24th in Forest First Steps instead of 19th.

### Async persistence and Supabase foundation (M7 phase 1, 30 October 2026)

- **Repository is asynchronous** (`src/repositories/gameRepository.ts`): `load(): Promise<GameState | null>`,
  `save(state): Promise<void>`, `clear(): Promise<void>`. An incompatible save rejects with
  `IncompatibleSaveError` (its reason drives the blocking screen); a failed write rejects with
  `SaveError`. localStorage stays the only implementation; the save format (key `trailgame.save`,
  schema v2) is unchanged.
- **Loading phase:** `GameProvider` starts in `loading` ("Loading your career…") and refuses game
  actions until the save is read. Fitness decay is applied once after loading and saved. A save
  that cannot be read for another reason shows "Could not load your career" with **Try again**.
- **Save queue** (`src/repositories/saveQueue.ts`): one write at a time, in order; rapid changes
  are coalesced to the latest state, so an older state never overwrites a newer one. A failed save
  keeps the latest state, shows the existing "could not be saved" notice and is retried (2 s,
  doubling up to 30 s, on the next change or when the app becomes visible). Reset demo is queued
  after earlier writes, and writes queued before it are dropped, so an old save cannot bring a
  reset career back.
- **Head catalog as data:** `src/domain/athlete/heads.ts` lists the prepared head file names
  (`HEAD_FILES`); the domain and game engine use no Vite runtime API. The avatar turns a file name
  into its bundled URL (`src/components/avatar/avatarArt.ts`). When a head file is added or removed,
  update `HEAD_FILES`; a test fails until it matches `assets/runner/avatar/heads`.
- **Supabase foundation:** one client in `src/repositories/supabase/`, configured by
  `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`, unused by the game for now. Setup and the
  connection check: docs/SUPABASE_SETUP.md.

### Owner tables and race clips (owner requests, 3 November 2026)

- **Levels table** `src/data/levels.csv` (`level,xp,attribute_points`): one row per level, total XP
  to reach it and the attribute points it gives. Add rows for more levels. Read by
  `src/domain/athlete/levels.ts` (`LEVEL_TABLE`, `getAttributePointsBetween`), checked on load
  (levels in order, level 1 at 0 XP, XP rising).
- **Equipment table** `src/data/equipment.csv`: id, name, type, level, price, pack, thumbnail
  (`assets/ui/equipment/`), avatar layer (`assets/runner/avatar/`, e.g. `footwear/x.webp`; poles and
  backpacks without one are drawn), race-only attribute bonuses, time multipliers (`flat`, `climb`,
  `descent`, `technical_penalty`, `wear`), effect text (written from the bonuses when empty) and
  description. Read by `src/domain/equipment/items.ts` (`parseEquipment`). Ids are saved: never
  rename or remove one. Tests check every named file exists.
- **Race field table** `src/data/race_field.csv` (owner request, 4 November 2026): one row per race
  category with the typical runner's `training_gain` (attribute points per level, each attribute)
  and `fitness_bonus`, and how the first `front_ranks` rivals race (`front_intensity`, `front_stop`;
  `best` = the fastest plan on that course, resolved per race into `RaceField.frontPlan`). Read by
  `src/domain/races/raceField.ts`; used by `typicalRunner` and `getRaceField` (raceEngine.ts).
- **Achievements table** `src/data/achievements.csv` (owner request, 5 November 2026): one row per
  achievement level (`achievement,level,target,coins,xp`). The engine pays a level's coins and XP
  once when it is reached, after a training day or a race (`applyAchievementRewards`); the levels
  paid are kept in `state.achievementLevelsRewarded` (a career saved before it existed is credited
  with the levels it had reached, without paying them). Tests use a copy with no rewards.
- The tables are also in the Edge Function bundle (`scripts/functionsBuild.mjs` loads `?raw`
  imports). **Automatic deploy:** on every push to main, CI (`.github/workflows/ci.yml`) rebuilds the
  bundle, runs every check, and only then deploys `career-ops` with the Supabase CLI
  (`supabase/config.toml`: entrypoint `index.js`, JWT verification on; secret
  `SUPABASE_ACCESS_TOKEN`) and commits the rebuilt `index.js` if it changed. Editing a CSV on
  GitHub is enough; a broken table stops at the checks and nothing is deployed.
- **Race clips** `assets/race/clips/{race id}/segment-{n}.mp4` (optional `.webm`, poster `.jpg`):
  played full screen after Start and after each aid station (`RaceClipPlayer`, `raceClips.ts`),
  before the next aid-station report or the result; skippable, skipped with reduced motion or when
  not started within 5 s. Format and naming: `assets/race/clips/README.md`. The server step is
  sent once from the tap; the clip only delays showing its result. The screen also waits for the
  last step before moving to the result, so the level-up note reaches the result screen.
- **Play statistics and Studio Analysis** (owner request, 14 December 2026): the game sends one
  row per session (platform, build, active seconds) for Trail Studio's Analysis tab, unless the
  player turns it off in Settings › Privacy. See docs/STUDIO.md, "Analysis".
- **Launch screen** (owner design, 14 December 2026): the logo in the middle over a blurred, dimmed
  picture, "Trail Manager" and its tagline, a loading bar with its percentage, and the version below
  (`Version 0.1.0 · build a1b2c3d`: package.json's version and the commit's short id, from
  `vite.config.ts`). `index.html` shows it at once, before the game's code arrives ("Getting the
  latest version…", up to 60%), in the player's language (Settings, else the browser's).
  `src/app/LaunchScreen.tsx` keeps it while the career loads ("Loading your career…", on to 95%).
  The words of `index.html` are checked against `launch.*` in the locales by
  `LaunchScreen.test.tsx`. Pictures: `assets/ui/brand/logo-320.webp` and `launch-bg.webp`, small
  copies of the logo and the dashboard's picture.
- **Position badge in NPC races** (owner request, 5 December 2026): `PositionBadge`
  (`features/races/PositionBadge.tsx`) keeps the player's place fixed on the right side of the live
  segment and of the aid station. During the segment, each change of place pops up a green +n or a
  red −n for 3 s; at the aid station, the change since the previous aid station stays on show.
- **Segment live tracking in NPC races** (owner request, 30 November 2026): after each segment
  (and its clip), the segment is followed live as in the Majors: `SegmentTracker`
  (`features/majors/LiveTracker.tsx`, shared with the Majors) shows the profile with its 8
  checkpoints, the map, the top 5 and the gaps, revealed over about 20 s (owner, 23 December 2026; 30 s from 5 December, 15 s before; Skip shows the end), then
  "On to the aid station" / "On to the finish", or on by itself 5 s later. The field comes from `segmentRunners`
  (`game-engine/races.ts`): the edition's rivals (shown by bib, shuffled so bibs do not give the
  finishing order away) and the player's splits; at the last checkpoint the order is the official one.
  Since 2 December 2026 (owner report: the player arrived after 3 or 4 points while others ran on,
  and the dots jumped): the clock follows the player (`liveStandings(..., window)`: their departure
  to their arrival), so they reach the aid station at the end, those ahead already there and those
  behind still running; and every runner moves between checkpoints too (`progress`, updated every
  100 ms), the map's dots kept in a fixed order so they do not swap. The Majors keep the whole
  field's clock.

### Simple strategy, stops by race length, nutrition default (owner decisions, 2 November 2026)

Owner: strategy must not be complicated; it should move a few places, not take a winner to 18th.

- **Intensity:** Recovery / Easy / Target / Hard pace ×1.04 / 1.02 / 1.00 / 0.98 (was 1.10 / 1.05 /
  1.00 / 0.95); fatigue multipliers unchanged.
- **Stops scale with the race** (`stopDurations`, `stopSeconds`): Quick / Normal / Slow are
  10 s / 20 s / 45 s at 6.2 effort-km, 30 s / 2 min / 5 min at 65, 1 / 4 / 10 min at 165 (linear,
  whole 5 s). Recovery shares unchanged.
- **In-race fatigue** above the plan is taken halfway through the segment and weighs ×2 at 6.2
  effort-km, ×1 from 65 (`fatigueWeights`): Hard all the way is not free in short races.
- **Leading group apart:** in the field, 2 levels either side of the race's level are at least 3%
  slower or faster than it (`minLevelGap`), so small choices do not move many places. The NPC winner
  finishes one rank ahead of the leading group.
- Result for a typical runner of the race's level (15th with Target and Normal): a smart plan
  (Target, Hard finish, Quick stops) about 11th–13th, Hard all the way 14th–23rd (worse in long
  races), gel and bar about 9th, Recovery with Slow stops about 22nd–23rd. Up to level 28 the
  typical runner 2 levels above finishes 2nd and 2 below 22nd; from level 30 (Fitness stops
  growing) 2 levels matter less (about 10th–12th and 18th–21st).
- **Nutrition:** gel and bar are taken by default whenever there is stock, also if the stock
  arrives after the preparation screen opened.

### Realistic race times, race photos, aid station column (owner requests, 2 November 2026)

- **Field and race times** (owner decisions, 2 November 2026; `RACE_STRATEGY.fieldSize`,
  `paces`, `levelAnchors`, `getRaceField`): 30 runners (29 NPC; older results keep their 49).
  Rivals are anchored on typical runners of the race's level with Target pace and Normal stops:
  2 levels above the recommended level finishes 2nd, the recommended level 15th, 2 below 22nd.
  The winner and the last run at the owner's paces per effort-km (6.2: 3.2 / 7, 65: 4.0 / 8,
  118: 4.5 / 9, 165: 5.0 / 10 min; linear between), stops on top; ranks between anchors are
  interpolated. Each race has a course factor (`timeScale`) that turns the ability model's times
  into race time for rivals and runner alike. Within a level, strategy, gel and bar, Fitness,
  Fatigue and equipment decide. The one-shot model (`raceSeconds`, `simulateRace`, results.md)
  is unchanged. Redeploy `career-ops`.
- **Field Fatigue and the back of the field** (owner decision, 26 December 2026;
  `RACE_STRATEGY.fieldFatigue`, `tailCurve`): the typical runners race with Fatigue 50 (it was
  the simulation's reference, 20), in solo races and as Major NPCs, so a player at about 50
  places like the typical runner of their level. Behind 22nd, the gaps to the last finisher grow
  as the cube of the rank instead of a straight line, so day form and Fatigue still move the
  player a few places there. The winner and last paces are unchanged.
- **Race list:** the race's picture fills its card (`assets/ui/races/RACE-001..003.jpg`, owner
  pictures); no recommended level, no elevation profile; a locked race shows "Lvl N" (its opening
  level) instead of "From Lv N".
- **Aid station:** the picture stays visible on the left; the report and the decisions are one
  column on the right, the action across the bottom.

### Race screens as tiles, race-week rest (owner requests, 1 November 2026)

- **Race week rest:** with a race scheduled on this week's Sunday, 2 Rest days in a row after an
  active day keep Fitness (`isRecoveryRest`, `freeRestDays`); the third loses −2. The server runs
  the same engine: redeploy `career-ops`.
- **Race detail, preparation, aid stations and result** are glass tiles that fit the screen without
  scrolling (`.tiles`, `.tile` in `Races.module.css`; hints hidden below 760 px of height). No prize
  explanations, no Condition card, no race-day text (only "Prepare race"), no "Why" tab.
- **Backgrounds:** `assets/ui/backgrounds/aid-station.jpg` (race in progress, `/races/run/*`) and
  `finish.jpg` (results, `/races/results/*`), from the owner's picture.

### Race Engine & Strategy V1 (owner approval, 1 November 2026)

Design and approved values: `docs/RACE_ENGINE_V1_PROPOSAL.md`. Balancing constants:
`src/domain/races/strategyConfig.ts` (`RACE_STRATEGY`).

- **Gels and cereal bars are consumables:** packs of 3 for 10 coins (`packSize`, `price`), bought
  any number of times; the stock is `GameState.consumables {gel, bar}` (old saves: 0). They are
  never owned as items nor equipped (`setItemEquipped` → `consumable`). A race takes at most one of
  each, chosen before the start, and uses it up. Gel: −1.5 % race time; bar: −1.5 % fatigue gained.
- **Segments** (`src/game-engine/raceEngine.ts`): `clamp(round(km / 6), 2, 8)` segments cut at
  equal distances from `generateCourse`; a cut block keeps its gradient and the effort-km before
  it, so the pieces take exactly the block's time (`blockMinutes`, extracted from `raceSeconds`
  without changing it). Segment totals are validated against the race.
- **Intensity per segment:** Recovery / Easy / Target pace / Hard = pace ×1.10 / 1.05 / 1.00 / 0.95
  and fatigue gained ×0.45 / 0.70 / 1.00 / 1.60. Fatigue gained = 0.6 × effort-km × intensity ×
  (20 / Recovery)^0.35 × a per-race calibration scale.
- **In-race fatigue** starts at the runner's Fatigue. Its deviation from the plan (Target pace,
  Normal stops) enters the existing Fatigue factor of the time model (weight 1): pushing early
  slows later segments, holding back speeds them up. "Energy" = 100 − in-race fatigue.
- **Aid stations:** Quick 30 s / 10 %, Normal 2 min / 25 %, Slow 5 min / 45 % of the in-race
  fatigue gained so far, × (Recovery / 20)^0.35, at most 60 %, never below the pre-race Fatigue.
- **Calibration:** Target pace with Normal stops gives exactly the previous running time (plus the
  stops) and, for Recovery 20, exactly the previous race Fatigue `round(6 + 0.6 × effort-km)`.
  Hard everywhere wins on short races (at a large Fatigue cost) and loses on the longest; a negative
  split beats an even pace on long races.
- **Rivals:** existing finishing times, split over the segments like the typical runner, plus a
  stop at every aid station by rank (front third Quick, middle Normal, back third Slow). Results
  store the rivals' times with stops (`rivalTimesS`). Overall position only.
- **Race in progress:** `GameState.activeRace` (inputs fixed at the start, nutrition, elapsed time,
  in-race fatigue, splits), validated by `parseGameState`. While it exists Sunday cannot be trained
  or planned. The finish applies the existing rewards, XP minimum, Fatigue and injury rules once,
  and stores `splits` and `nutrition` in the result. The "Why" tab still explains abilities with
  the one-shot model; its gap is measured on the real times, aid stations included.
- **Server:** `race-start` and `race-step` replace the one-shot `race` operation (now a bad request);
  the client sends decisions only. Same operation ids, version check and `commit_career`. The
  `unsupported-strategy` refusal of 3B.3 is gone. Migration `20261101120000_race_engine_operations.sql`.
- **Screens:** race preparation and aid-station report (`/races/run/:entryId`), "Prepare race" /
  "Continue race" on race day, a Splits tab on the result.
- `raceCurrentDay` remains as "run the whole race with the default plan" for tests.

### Equipment screen redesign, gels and cereal bars (owner request, 1 November 2026)

- **Equipped:** the runner large on the left (Change look) and one box per slot in a column on the
  right: shoes, poles, backpack, gels, cereal bars, each with the worn item's picture, name and
  level, or Empty. A box opens the cards of that slot (`?slot=`; every item of the type, owned or
  not), and a card opens its large card (`?slot=&item=`) to equip, take off or buy. The
  race-attribute spider chart is gone.
- **Shop:** collectible-style cards in a grid (level top left, type, name, picture, attribute
  bonuses, price, and a status bar: Buy, Need N more, Owned, Equipped, Not for sale yet), filtered
  by type (All by default). A card opens a large card (`?item=`): picture, type, level, race effect,
  price, description, and Buy (with confirmation) or Equip / Take off, with Back to shop.
- **Gels and cereal bars** (`energy-gel`, `cereal-bar`; slots `gel`, `bar`): at first without
  level, price or effect ("To be defined"). Since Race Engine V1 they are consumables sold in packs
  (see above). Placeholder icons until there is art.
- The server's item catalog changed (new items, `not-for-sale`): redeploy `career-ops`.

### One starting profile (owner decision, 1 November 2026)

- Every new career is an All-rounder, every attribute at 16 (`STARTING_PROFILE`); the profile step
  (carousel, creation illustrations) is gone. Creation: "Create your runner" (sex, appearance,
  sign-in link) → "Name your runner". The server builds new careers as All-rounders whatever an
  older client sends. Saved careers keep their profile. The prepared creation illustrations
  (`assets/runner/creation`, `scripts/prepare_creation_art.py`) are no longer used.

### Planning ahead, level-up celebration, race XP ×10 (owner decisions, 1 November 2026)

- **Plan any day:** the session of today and every later day of the week can be changed
  (`planSession`; completed days, forced Rest days and a race Sunday stay locked). The server
  takes the whole remaining week's plan from a sync save. Training screen: a session selector on
  every plannable day.
- **Level-up window** (`src/app/game/LevelUpDialog.tsx`, `src/game-engine/levelRewards.ts`): as
  soon as a day or race is confirmed with a level gained, a celebration lists the attribute points,
  looks unlocked and races that open, with Spend points / Change look / Continue.
- **Race XP ×10, never below 18** (`RACE_XP_BASE`, `RACE_MIN_XP`): also when injured and when the
  anti-farming multiplier is 0 %. Prizes are unchanged.
- Level table: `docs/LEVELS.md`. Game Design Bible §4.2, §6.3, §10.9 and §10.10 updated.
- The server runs the same engine, so `career-ops` must be redeployed with these changes.

### Phase 3B.3: server-authoritative NPC races and results (1 November 2026)

- Race execution, NPC ranking and rewards were already computed by the server since 3B.1, and
  client snapshots lost coins, items and entries in 3B.2. 3B.3 adds a minimum-level check at race
  time for free entries (`raceCurrentDay`, `level-too-low`) and refused any race `strategy` value
  (`unsupported-strategy`) until Race Engine V1 replaced the `race` operation.
- No DNF or category position exists; finishing position (field of 50) and injury are kept.
- Tests: `src/server/careerOps.test.ts` ("NPC races on the server"), `src/game-engine/races.test.ts`.
  The `withEntry` test fixture makes pre-minimum-level (`standard`) entries.

### Phase 3B.2: server-authoritative economy and equipment (1 November 2026)

- `career-ops` gains `buy`, `equip` and `enter-race` (`src/server/careerOps.ts`), run with the
  engine's `buyItem`, `setItemEquipped` and `enterRace` on the server's career; prices and fees
  come from the catalog, coins from the server; each request is applied at most once (operation
  id) and atomically (`commit_career`). Race prizes were already paid by the server (3B.1).
- The server now ignores coins, items and race entries in client snapshots (`mergeClientFields`
  keeps only name, sex, look and today's plan).
- The device's Buy, Equip/Take off and race entry wait for the server, with a pending label and
  double-tap guard; nothing is applied locally on failure.
- **Correction (same day): NPC race entry is free, and each race opens 2 levels below its
  recommended level** (owner decision; `getMinimumLevel` in `src/domain/races/access.ts`). This
  replaces the M4 fees (standard and early entry) and the "no level locks" rule (Game Design
  Bible §10.3); old paid entries keep their fee in their results. Prizes and reward multipliers
  are unchanged. The server checks the level from its own career (`level-too-low`).
- Migration `20261101090000_economy_operations.sql` (operation kinds). Details and deployment:
  docs/SUPABASE_SETUP.md.

### Illustrated screens, season and achievements (owner mockups, 31 October 2026)

- **Backgrounds:** every section has a full-screen scene behind the bars and cards
  (`src/components/backdrop/`): the owner's image when it exists (`assets/ui/backgrounds/`,
  list and sizes in `docs/UI_ART_SPEC.md`), otherwise a scene drawn in code (sunset and morning
  mountains, cabin, topographic map, starry summit). Over a scene, bars and cards are dark glass.
  New logo in the top bar (orange mountains).
- **Dashboard:** name plate (name, profile, level) top left; the runner filling the stage height
  between the attributes (a column of bars, left) and the condition card (Level, XP with progress
  to the next level, Fitness, Fatigue; right). Owner feedback the same day, in three rounds: no
  motto, no weather, a bigger runner, attributes back as a list instead of the spider chart, small
  text (11 px upper-case labels for attributes and condition alike, 13 px values), the cards (and
  Today) 80 % transparent, and a thin light rim with a soft glow around the runner (also on
  Equipment) so it stands out from the picture and the rough edges of the art do not show.
- **Equipment:** the runner with Change look and a spider chart of the race attributes with the
  worn equipment's bonuses (outer ring 50 until an attribute passes 45, `radarScale`, so a new
  runner's shape starts small); each slot shows the item's picture.
- **Races:** each card has the race's picture (owner photo in `assets/ui/races/{race id}`, or a
  drawn landscape by category) and an elevation profile drawn from the simulated course.
- **Career:** Season card (the career year: week, races, medals, best finish) and tabs
  Achievements, Trophies (the medal table), Bests and History. Achievements
  (`src/game-engine/achievements.ts`) have levels with targets: races finished (all, trail,
  mountain, elite), podiums, wins, XP, level and training weeks. Like the other career figures
  they are read from the saved career: nothing new is stored and they give no rewards. "Rank"
  in the mockup is shown as the season's best finish (there is no ranking between players).

### Owner's shirts, shoes and men's art (31 October 2026)

Art rules: `docs/AVATAR_ART_SPEC.md`. Prepared by `scripts/prepare_avatar_art.py`, which now also
deletes prepared files whose source is gone.
- **Men:** new bodies (tones 1–4, bald, barefoot) and one head, `lvl1_men_head_01` (Hairstyle 1,
  Level 1) in every tone.
- **Women:** two more heads: `lvl1_women_head_02` (tones 1–2, Hairstyle 2, Level 1) and
  `lvl5_women_head_01` (tone 3, Level 5).
- **Shirts replace the white and dyed T-shirts** (owner decision): Clothing offers no shirt or
  the shirts of the runner's sex (`src/domain/athlete/shirts.ts`), unlocked at the level in the
  file name. Men: Charcoal T-shirt (1), Navy T-shirt (2), Burgundy and Green T-shirts (3). Women:
  Blue tank top (1), Coral tank top (2), Green tank top (3). Saved as `shirt-l{L}-{NN}`. A career
  that wore the white or a dyed T-shirt loads with the level-1 shirt of its sex.
- **Shoes:** every shoe item has its own art (the recoloured starter shoes are gone): Trail shoes
  → `lvl1_shoes_01`, Technical trail shoes → `lvl2_shoes_01`, Light trail shoes →
  `lvl2_shoes_02`. `lvl3_shoes_01` is prepared but has no shop item yet (to define with the PM).
- **Server:** appearance is checked by the `career-ops` Edge Function too, so the function must be
  redeployed with this change (otherwise the server would not accept the new shirts).
- Known art details: the men's level-1 T-shirt has a ragged neckline, and on the tone-4 body a thin
  line of skin shows along the left shoulder of the T-shirts; best fixed in the source files.

### Phase 3B.1: server-authoritative progression (30 October 2026)

- Training days, race days and attribute points are completed by the Edge Function `career-ops`
  (`src/server/careerOps.ts`, bundled to `supabase/functions/career-ops/index.js` with
  `npm run build:functions`), which runs the same engine as the device. Owner decision: race day
  and attribute points move with training, because they change the same protected fields.
- Every request carries a UUID operation id; `commit_career` (service role only) locks the career,
  checks its version and stores the operation id, so a request is applied at most once.
- Clients cannot write snapshots: `save_my_career` / `create_my_career` are removed; a cloud save
  goes through the function, which keeps the server's progression and takes only the device's
  own fields (name, look, coins, equipment, pending entries, today's plan).
- On the device the actions wait for the server; on failure nothing is awarded and the player
  retries. No offline queue. Coins, shop and race entry stay on the device for now.
- `src/server` must not import React, Vite or browser APIs (a test rebuilds the bundle and
  compares). Details and deployment: docs/SUPABASE_SETUP.md.

### Phase 2C: cloud saves (30 October 2026)

- The career is saved locally first, then uploaded through `save_my_career` (optimistic
  concurrency on `careers.version`; race entries and equipment mirrored). Play never waits for
  the network. Engine: `src/repositories/cloudSync.ts` (pure decisions in `decide`, tested apart
  from Supabase); store: `src/repositories/supabase/supabaseCareerStore.ts`.
- Startup: upload a local-only career, restore a cloud-only one, upload or adopt when only one side
  changed since the last sync, otherwise the player chooses in a dialog (never merged). Offline:
  pending, retried with backoff, online/visibility events and at the next startup.
- UI: cloud indicator in the top bar, conflict dialog, restore notice, Settings → Cloud save, and
  sign-in to an existing account (Settings, and the first career screen).
- The cloud copy is a backup, not anti-cheat. Details: docs/SUPABASE_SETUP.md.

### Phase 2B: account linking (30 October 2026)

- Settings → **Account**: guest (anonymous) or linked; link an email (confirmation link, then an
  optional password) or Google to the **same** Supabase user, so the user id, career and local
  progress are kept. `src/repositories/supabase/accountLinking.ts`; one shared client through
  `supabaseLoader.ts`. Optional; never blocks play; no game data is read or written.
- After a Google redirect the result is verified with the Auth server (same user id, Google
  identity present); errors (identity used by another account, cancelled, linking disabled) leave
  the guest account as it was. Accounts are never merged.
- Apple: prepared in the service, not offered (needs Apple configuration). Sign out: in the
  service, not offered (no sign-in screen yet).
- Dashboard steps (manual linking, SMTP, redirect URLs, Google client): docs/SUPABASE_SETUP.md.

### Phase 2A: Supabase database and anonymous sign-in (30 October 2026)

- Migration `supabase/migrations/20261030170516_player_foundation.sql`: `profiles`, `careers` (one
  per user), `race_entries`, `owned_equipment`, `coin_transactions`; RLS read-only for the owner,
  no client writes; `create_my_career` creates a new career once (idempotent, new careers only).
- `src/repositories/supabase/playerIdentity.ts`: reuses the stored session or signs in
  anonymously once, retries in the background, creates the remote career when a new career
  starts. `GameProvider` takes it as `identity` (null without Supabase); localStorage stays the
  game's only save and is never touched by it.
- `npm run db:test` checks the migration and RLS on a throwaway local PostgreSQL (two players,
  signed-out access, client writes refused). Not part of `npm run check` (needs PostgreSQL).
- Owner steps (apply the migration, enable anonymous sign-ins) and the Phase 2C plan for existing
  local careers: docs/SUPABASE_SETUP.md.

### New women's bodies and head art (owner upload, 30 October 2026)

- Women's bodies (tones 1–3) replaced by the owner: now bald, like the men's.
- The 11 earlier heads were removed; one new head: `lvl1_women_head_01`, tones 1–3 (Hairstyle 1,
  Level 1). Men have no head art for now (basic head only).
- Careers that had chosen a removed head load with the basic head (`parseAppearance`).
- Head rules that need more art (level locks, tones without art) are still tested with the earlier
  11-head list (`src/domain/athlete/appearance.heads.test.ts`).

### App-style layout: no page scroll (owner request, 30 October 2026)

Like a phone app, the page never scrolls: the top bar and the bottom navigation stay still and
every screen fits the space between them (checked at 390 × 844 and 360 × 740).

- **Frame:** `src/app/AppShell.module.css` makes the shell `100dvh` with `overflow: hidden`; the
  content area is exactly the height between the bars. `main` still scrolls as a fallback (very
  small screens, large system fonts) rather than clipping.
- **Shared parts:** `Screen` (`src/components/Screen.tsx`) has a one-line header (title left, an
  optional `aside` right; the description is for screen readers unless `showDescription`), and
  `ScrollPanel` for long lists, which scroll inside their own panel. `Tabs` and `Chips`
  (`src/components/Tabs.tsx`) split a screen into parts; the selected tab is kept in the URL.
- **Screens:**
  - Dashboard: the runner, then a **Today** strip (today's session and effects, Sunday's race,
    unspent attribute points) with the main action, **Train** or **Go to race**.
  - Races: one tab per category (`?category=`), opening on the runner's level band (or the
    entered race's category).
  - Race detail: facts on top, fees, prizes and past results in a scroll panel, the entry action
    always in view as a compact bar (race day and fee, then **Enter race**; confirming shows one
    line: fee and balance before → after). **← All races** returns to the race's category.
  - Race result: tabs **Result** (time, rewards, condition), **Why** (what shaped the time) and
    **Full results** (the 50 runners, scrolled to the player); **Back to races** stays in view.
  - Equipment: tabs **Equipped** (the runner, then one row per slot: Shoes, Poles, Backpack, with
    **Change** to put on or take off an owned item) and **Shop** (filtered by slot,
    `?tab=shop&slot=poles`). Bought items are put on in Equipped.
  - Career: tabs **Medals**, **Bests** and **History**.
  - Appearance: the preview takes the free height; the swatches are one row that scrolls sideways.
  - Attributes: the points left are in the header; compact rows.
- **Settings:** the icon at the top right opens Settings (`/settings`), which holds **Reset demo**
  (moved from the Dashboard).

### M4 — Race System (M4.1–M4.4 done on the working branch, pending owner approval)

**M4.4 validation:** [`docs/M4_VALIDATION.md`](./docs/M4_VALIDATION.md) (29 October 2026).
- Every test in the Bible §10.13 list and every §10.15 acceptance criterion is met, with
  evidence.
- Browser QA at 4 sizes.
- **Balance finding:** under the current training values there is no sustainable way to gain
  Fitness, and weekly races amplify it. Options are listed for the owner; nothing was rebalanced.
- M4 is not marked complete until the owner approves.

**Specification:** Game Design Bible §10 (v1.3, PM, 29 October 2026). Stages: M4.1 catalog and access;
M4.2 simulation model proposal (owner approval required before any formula is coded); M4.3 results
and rewards; M4.4 validation.

**Owner decisions (29 October 2026):** starting balance **0 coins** (new careers and older saves);
levels stay capped at 5, so Mountain (recommended 6–7) and Elite (10–12) races always use the
early-entry fee and their rewards are never reduced by anti-farming; a confirmed entry **charges the
fee once and is saved as pending** until results exist (M4.2/M4.3); races take the M4 number and the
later milestones were renumbered (PWA M5, native packaging M6, Strava/VTL M8).

**M4.1 — implemented on the working branch, not merged:**
- **Configuration** (no values in screens): `src/domain/races/categories.ts` (category fees, prize
  bands, gross prizes, anti-farming multipliers), `src/domain/races/races.ts` (12-race catalog with
  stable ids `RACE-001`…`RACE-012`), `src/domain/economy/coins.ts` (`STARTING_COINS = 0`).
- **Rules** (`src/domain/races/access.ts`): standard fee at or above the race's recommended level,
  early-entry fee below it, Open always free, no level locks; shortfall; anti-farming multiplier by
  `athleteLevel − recommendedLevel` (shown on Race Detail, applied to rewards in M4.3).
- **Entry** (`src/game-engine/races.ts`, `enterRace`): checks the race, that it has no pending entry,
  that the confirmed fee still applies and that the balance covers it; then deducts the fee once and
  records a `pending` entry (`entry-N`, race id, entry type, fee paid, level at entry, time). A
  repeated confirmation (double tap, reload) is rejected as `already-entered`. Entering changes no
  athlete, training or decay value.
- **Screens:** Race Hub at `/races` (Races tab, and a Races card on the Dashboard) with level, coin
  balance and the 12 races grouped Open/Trail/Mountain/Elite, each with distance, D+, recommended level
  and the fee that applies ("Early entry · N coins" below level, "Entered" once entered). Race Detail
  at `/races/RACE-00N`: course facts, both fees with "Your fee", gross prizes by position, the
  anti-farming rule and the athlete's current multiplier, and entry with an explicit confirmation
  (fee, balance, balance after entry). Without enough coins the button is inactive and the shortfall
  is shown.
- **Saves:** new top-level `coins` and `raceEntries`; still schema v2. Careers saved before them load
  with 0 coins and no entries, without being rewritten on load. Negative/fractional coins, unknown
  race ids or entry types, duplicate entry ids or two pending entries for one race are invalid data.
- **Training:** formulas and behaviour unchanged. One integration fix: completing a day rebuilt the
  game state from its own fields and would have dropped coins and entries; it now keeps every other
  field (`src/game-engine/training.ts`, tested).

**M4.2 — Race simulation model: implemented on the working branch, not merged.**

- **Approval:** model in [`docs/RACE_SIMULATION_PROPOSAL.md`](./docs/RACE_SIMULATION_PROPOSAL.md),
  revision 2 after the PM review. The owner approved D1–D10 as recommended on 29 October 2026.
- **Code:**
  - `src/game-engine/raceSimulation.ts`, a pure module:
    - `generateCourse` (whole-metre segments).
    - `raceSeconds` (time formula, including variant V1).
    - `referenceAthlete` and `rivalTimes` (field of 50).
    - `simulateRace` (time and position).
    - `getDayForm` (seeded day form, D1).
    - `explainRace` (top-3 single effects against the typical runner, D10).
  - `src/domain/races/simulationConfig.ts`: every constant.
  - New catalog field `technicality` (D6) in `src/domain/races/races.ts`.
- **Verification:**
  - Unit tests: courses, the 10 reference cases, properties, day form and explanations.
  - A one-off cross-check: 46,513 comparisons of production against the reference prototype
    (`docs/race-simulation/prototype.mjs`), with no difference.
  - The prototype's `--check` mode confirms its data and constants match `src/`.
- **Connection:** M4.3 (below) connects the simulation to the game.

**M4.3 — Results and rewards: implemented on the working branch, not merged.**

- **Sundays only** (owner decision, 29 October 2026, refining D2). Races are run on the last day of
  the training week, one per week (`src/game-engine/raceSchedule.ts`).
  - Entering puts the race on the coming Sunday, replacing that day's session. A second entry is
    refused (`race-scheduled`) until it is run.
  - On race Sunday the day cannot be trained or re-planned (`race-day`): it is completed by running
    the race, from Training or the race page.
  - If Sunday is a forced Rest day, the race moves to the next Sunday and the entry and fee are kept
    (developer assumption, not specified by the owner).
  - The race ends the week, so its outcome is not visible in the next week's calendar; the result
    stays under the race's **Your results**.
  - Older saves with several pending entries (from testing) run them on successive Sundays, oldest
    first.
- **Race day** (`raceCurrentDay`, `src/game-engine/races.ts`; D2–D4). It races a pending entry on
  the current training day.
  - **Guards:** the day must be current (the same `checkDay` as training), there must be no forced
    Rest, and the entry must exist and be pending.
  - **Inputs:** a snapshot of attributes, Fitness, Fatigue and `levelAtStart`, plus the day form
    (`getDayForm`).
  - **The race:** `simulateRace` and `explainRace`. Race Fatigue is `round(6 + 0.6 × effort-km)`.
  - **Injury:** the existing rule. Above 95 Fatigue: no XP, −15 Fitness, 5 forced Rest days; the
    result and prize coins still count.
  - **Day completion:** the day is completed with a race outcome (`raceEntryId`) through
    `completeCurrentDay`, the shared helper extracted from `executeCurrentDay`. The planned session
    is never executed. The race resets the Fitness decay reference.
- **Training refactor:** the end of `executeCurrentDay` (forced Rest count, calendar advance, decay
  reference) moved into `completeCurrentDay` with no behaviour change. The existing tests pass
  unchanged, and a one-off comparison of the old and new code over 9,408 executions found no
  difference. Training formulas are unchanged.
- **Rewards** (`getRaceRewards`; D5, Bible §10.8–§10.9):
  - Coins: `floor(gross × multiplier% / 100)`.
  - XP: `floor(base × band% × multiplier% / 10000)`, with base Open 30, Trail 60, Mountain 100,
    Elite 180 (`RACE_XP_BASE` and `RACE_XP_BAND_PCT` in `categories.ts`).
  - The multiplier uses the level when the race starts.
  - Net coin change: coins awarded − the fee paid at entry.
  - XP goes into the existing `athlete.xp`, so levels and attribute points follow the existing rules.
- **Applied once:** results, rewards, the calendar and the entry's `finished` status change in one
  state change and one save.
  - A repeated request fails: `day-completed` for the same day, `already-finished` for a finished
    entry.
  - The **Start race** button navigates away on success, so a double tap races once (checked in the
    browser).
  - The result screen only reads the stored result.
- **Saves (still schema v2):**
  - Finished entries store the full result: inputs, day form, time, position, rewards and
    explanation.
  - Day outcomes may carry `raceEntryId`, which must name a finished entry.
  - Inconsistent results are invalid data: net coins not matching the fee, a missing result, a
    position outside the field, or a race day without its entry.
- **Screens:**
  - Race Detail, for a pending entry: the race day panel (the day it takes, Fatigue before → after,
    injury warning, **Start race**). Below the race: **Your results**.
  - New Race Result screen at `/races/results/:entryId`:
    - Position, time and band.
    - "What shaped your time": the gap to the typical runner, up to 3 single effects labelled
      "they don't add up", and the day form.
    - Rewards: fee, gross prize, multiplier with the reduced or too-easy explanation, coins, XP and
      net.
    - Condition and injury.
  - Training shows a race day with a flag, "Race: name" and a link to the result.
  - **Full results** (owner request, 29 October 2026): on the result screen, "Full results ·
    50 runners" opens with one click.
    - A table of all 50 finishers: position, runner, time, gap to the winner and gross prize, with
      lines between prize bands and the athlete's row highlighted.
    - Rivals are "Rival 1–49": named rivals belong to Bible §11, not specified yet.
    - Rival times are stored with each result (`rivalTimesS`), so the table always matches the
      stored position. Results saved before this use the same deterministic formula.
- **Not included:** strategy, weather, cutoffs, DNF, equipment effects, rankings and backend
  persistence (out of scope, Bible §10.14). Multi-tab play is still last-write-wins.
- **Limitations:** careers start with 0 coins, so only Open races can be entered at first. Since
  M4.3, Open prizes (10–100 coins) let players earn the fees for paid races. Multi-tab play is still
  last-write-wins.

> **Note:** the milestones below are the original plan. Their names, order and scope are to be
> confirmed by the PM. M3 keeps its original number. The original "Persistence and account"
> milestone, first planned as M2, was renumbered to M7 to avoid conflicting with the delivered M2;
> on 29 October 2026 the original M4–M6 became M5, M6 and M8 because M4 is now the Race System
> (owner decision). Numbers do not set the order.

### M7 — Persistence and account

**Status:** Phase 1 done (30 October 2026): async repository, save queue, Supabase client and connection check (docs/SUPABASE_SETUP.md). Tables, auth and remote saves not started. Originally planned as M2.

**Goal:** save player progress reliably.

Acceptance criteria:
- Supabase Auth works in the chosen development environment.
- Database migrations and seed data are committed.
- Player state persists after refresh and a new session.
- RLS prevents cross-player access.
- Loading, error and retry states are implemented.
- No service-role key is exposed to the client.

### M3 — Balance, UX and responsive testing

**Goal:** make the game understandable and enjoyable.

Acceptance criteria:
- Training choices have meaningful trade-offs.
- Equipment bonuses are visible and understandable.
- Race results explain major performance factors.
- Mobile, tablet and desktop layouts are tested.
- A repeatable test checklist is documented.
- Balance values are centralized and tunable.

### M5 — PWA release candidate

**Goal:** provide an installable web experience.

Acceptance criteria:
- Valid manifest, icons and install behavior.
- HTTPS deployment.
- Appropriate offline fallback and clear handling of unsaved actions.
- Tested on real Android browser/device where available.
- iOS Safari behavior documented and tested where available.

### M6 — Native packaging assessment

**Goal:** decide whether to package with Capacitor for app stores.

Acceptance criteria:
- Capacitor proof of concept builds for Android.
- iOS build path and signing requirements documented (requires Apple tooling/account as applicable).
- Native plugin needs identified.
- No commitment to app-store submission until installation, persistence, navigation and privacy behavior are validated.

### M7 — Android app: hybrid assets, launch screen and offline play (owner decisions, 6 December 2026)

**First step done (14 December 2026): the tester app** (docs/ANDROID.md). A Capacitor shell opening
the game on Cloudflare Pages, with the native splash, the game's launch screen and every merged
change on the next launch. Its APK is built by `.github/workflows/android.yml` and published to the
"testers" release. The hybrid assets and offline play below are still to do.

**Goal:** the Android app (Capacitor, after M6) opens fast, keeps up with what the owner publishes in
Trail Studio without a store release each time, and lets the player train and run NPC races without
a connection, with no way to cheat.

**Assets: hybrid.**
- Inside the app: the code, the logo, the interface and the main pictures.
- On the server: the heavy media and what Trail Studio changes often (race clips, the Major Village
  and its places, sponsors, new backgrounds). Each file is downloaded the first time it is needed and
  kept on the phone.
- The app checks for a new game version at launch, downloads it in the background and applies it at
  the next launch (a Capacitor live-update tool, e.g. Capgo or Appflow; to be chosen).
- Closing and opening the app does not download everything again: only what changed. The build is
  about 92 MB today.

**Launch.**
- A native splash: the logo on a plain background, shown at once by Android (Capacitor's splash
  plugin).
- Then the game's loading screen: the logo with "Loading…" or a progress bar below. Meanwhile the
  app checks the version, loads the career from the server and downloads new content, if any
  ("Downloading updates 3/12").

**Offline: training and NPC races.** Everything else stays online only: the shop, the Majors, chat,
friends' Base Camps and the rankings.
- **The phone sends decisions, never results.** Offline, the device runs the same engine so the
  player sees each result at once, but marks it provisional. It keeps the list of decisions: each
  day's training, each race's entry, intensities, stops and nutrition.
- **Replay on reconnect.** Back online, the device sends that list. The server replays it step by
  step from its own copy of the career, validating each step as today: level, items in stock,
  calendar. It stores its own results; where they differ from the device's, the server wins and the
  device is corrected.
- **Same luck.** Before going offline the server hands out the random seeds for the days ahead.
  Replaying a day, or reinstalling, gives the same luck, so results cannot be re-rolled.
- **At most 7 days offline** (owner decision). The game calendar is the server's, never the phone's
  clock. After 7 days the player must connect to go on.
- **One offline device at a time.** Only one device of a career may hold the offline mode. If another
  device's offline actions come in, they are dropped and the player is told.
- Rankings and every online view count only results the server has confirmed.

Acceptance criteria:
- A tampered app or local save gains nothing: the server recomputes every offline step.
- Re-playing an offline day gives the same result.
- An eighth offline day is refused until the device reconnects.
- A second device's offline actions are refused with a clear message.
- A media file changed in Trail Studio reaches an installed app without a store release, and only the
  changed files are downloaded.
- The launch shows the native splash, then the loading screen with its progress.

### M8 — Strava / VTL integrations

Each integration receives a separate scope, permission review, technical spike and acceptance criteria. Do not start before core gameplay is stable.

---

## 12. Definition of Done

A task is done only when:
- It meets the acceptance criteria agreed for the task.
- Code is typed and reasonably separated by responsibility.
- Relevant tests pass.
- Lint, type-check and production build pass, or failures are explicitly documented.
- UI has loading/empty/error states where applicable.
- Mobile layout is checked for user-facing changes.
- No secrets or unintended data are committed.
- Documentation is updated if setup, behavior or architecture changed.
- Claude Code provides a concise implementation report and manual test steps.

---

## 13. Feedback and bug-report format

When reporting an issue, the tester should provide as much of the following as practical:

- **Screen / feature:**
- **Expected behavior:**
- **Actual behavior:**
- **Steps to reproduce:**
- **Device / browser:**
- **Screenshot or short recording:**

The PM will classify it as:
- **P0 — Blocker:** app cannot run or data/security is at risk.
- **P1 — Critical:** core gameplay flow is broken.
- **P2 — Normal:** important UX or balance issue.
- **P3 — Minor:** visual polish or low-impact improvement.
- **Feature request:** new behavior outside the agreed scope.

---

## 14. First instruction for Claude Code

> **Historical:** this was the instruction for M0, which is complete. Current work follows the
> milestone brief issued by the PM.

Start with **M0 only**.

1. Inspect the repository and current Git state before changing files.
2. Report any existing project files or configuration that would be overwritten.
3. Create or update the application skeleton according to this specification.
4. Do not implement the full game, Supabase persistence, Strava or VTL in M0.
5. Run all available checks and report exact commands and results.
6. Provide a concise summary of changed files, setup instructions, deployment status and manual test steps.
7. If the repository is empty, initialize the project cleanly. If it already contains a project, preserve useful work and ask before destructive changes.

**M0 is accepted only after the user can open the deployed or local application on a phone and navigate the placeholder screens.**

---

## 15. Design reconciliation — Bible vs implementation

Reviewed against `main` at `c1f22a0` (M2 accepted on 28 October 2026); rows 6, 13 and 14 updated on
the working branch for Bible v1.2. The Bible is the intended
design; the code is the delivered state.

| # | Topic | Bible v1.1 | Implementation | Status |
|---|---|---|---|---|
| 1 | Attributes | Endurance, Climbing, Speed, Technical, Recovery, Consistency; 1–100 | Same | Resolved in M2 |
| 2 | Profiles | Climber, Sprinter, All-rounder, Endurance; chosen at career start | Same | Resolved in M2 |
| 3 | Starting values | Attributes 12–20 (96 total); Fitness 20; Fatigue 0 | Same | Resolved in M2 |
| 4 | Training rewards | XP −10 %, positive Fitness −50 %; Fatigue unchanged | Same | Resolved in M2 |
| 5 | Trail technique | Not listed in the Bible tables | Kept: 11 XP, +2 Fitness, +6 Fatigue (PM brief); not in the weekly plan | Resolved by PM brief |
| 6 | Week days | Monday–Sunday | Monday–Sunday labels; day 1 of each simulated week is Monday | Resolved (owner decision, 28 Oct 2026) |
| 7 | Fitness decay | −1 per full 24 h without a non-rest session | Implemented on real time, independent of the simulated week | Resolved in M2 |
| 8 | Levels and points | Level 5 at 700 XP; 2 points per level; manual allocation | Same; no refunds | Resolved in M2 |
| 9 | Money and equipment | 100 coins; basic shoes and vest | Not implemented | Open (economy / equipment milestone) |
| 10 | Save data | Migrations, timestamps | Schema v2 with decay timestamp; v1 is not migrated (explicit restart flow, per PM brief) | Resolved in M2 |
| 11 | Attribute adaptation from training | Mapping defined, amounts not balanced | Not implemented; attributes change only by points | Open |
| 12 | Profile change at season end | Requires a season system | Not implemented | Open |
| 13 | Rest effects | Fatigue −8, Fitness −2 (Bible 1.2 §4.4) | Same | Resolved (owner decisions, 28 Oct 2026) |
| 14 | Injury | Fatigue > 95 after a session: no XP, −15 Fitness, 5 forced Rest days (Bible 1.2 §4.7) | Same | Resolved (owner decision, 28 Oct 2026) |


### Languages (owner requests, 4–5 November 2026)

English, Spanish, French, Italian and German, on every screen. Texts are in
`src/i18n/locales/{en,es,fr,it,de}/{part}.json` by key (one file per part of the game, the same files
in every language; a new English file is also added to `EN` in `src/i18n/i18n.tsx`). English is the
reference and the fallback. `useI18n()` gives `t(key, vars)` and the `locale`: `{name}`
placeholders, plural forms as `{ "one": …, "other": … }` chosen by `count`, numbers formatted per
language, positions by `ordinal(n, locale)`. The language comes from Settings (kept on the device,
`trailgame.locale`), else the browser's languages. A test checks that every language has every
English key with the same placeholders.

- Equipment table: optional columns `name_xx`, `effect_text_xx`, `description_xx` (xx = es, fr, it,
  de; `src/i18n/equipmentText.ts`). Empty = English; effects without a text of their own are written
  from the bonuses in the player's language.
- Shirt names: `src/i18n/looks.ts` (a shirt missing there keeps its English name). Race names stay as
  they are; race terrains are in `races.json` by race id.
- The server and the saved data never depend on the language.


### Inbox (owner request, 6 November 2026)

The bell in the top bar replaces the cloud indicator (cloud status stays in Settings; a conflict still
opens its dialog). A red dot means new notifications; tapping it opens the Inbox, which marks them
read. Notifications are built from the career on the device (`src/app/inbox/inbox.ts`), so the
server needs nothing new: race results (position, ranking points), challenge levels, the level
reached, the ranking season under way, race day, and this visit's Fitness loss and cloud-save
messages (which used to be banners). Read ids and first-seen times are kept in localStorage
(`trailgame.inbox.v1`); at most 30 notifications, newest first. Each opens its screen.
**Top 10** (owner request, 7 November 2026): while the app is open the Inbox checks the player's
position in the world and country rankings of the current season (on opening, after each race and
every 10 minutes, `get_ranking` with limit 10; the player's row always comes back). Positions are
kept per scope and season on the device. Since 23 December 2026 (owner request) only entering or
leaving a top makes a notification: the top 10, the top 3 and first place (`TOP_TIERS`). Moving
inside a top (up or down) is not notified. Entering names the narrowest top reached; leaving names
the narrowest top left, or the top 10 when the position falls outside it (`rankingEvent` /
`rememberRank`, stored with the Inbox memory).

### Race catalog table (owner request, 5 November 2026)

The races are the owner's table `src/data/races.csv`, read like the other tables (`parseRaces` in
`src/domain/races/races.ts`; tests use the copy in `src/test/fixtures/`, the real table is checked
in `src/data/tables.test.ts`). Columns: `id` (RACE-nnn, never renamed: saves use it), `name`,
`category` (internal: XP, coin prizes, the rivals' field), `distance_km`, `elevation_gain_m`,
`recommended_level` (entry from 5 below to 2 above), `technicality` 0–5, `terrain` and
`terrain_es/fr/it/de` (empty: English). Races are listed by recommended level.

To add a race: a row in `races.csv`, its difficulty in `ranking_points.csv`, optionally a photo
(`assets/ui/races/RACE-nnn.webp`) and clips (`assets/race/clips/RACE-nnn/`), and a migration with
`python3 scripts/ranking_tables_sql.py --points-only` so the NPC rankings know it (the checks fail
until both tables and the migration agree).

**Technicality 0–5** (owner decision, 5 November 2026): descents weigh the Technical attribute by
technicality / 5 and cost `technicalPenaltyPerLevel` 0.072 per level (0.36 at 5, as 0.12 × 3 was at
the old top). The old values became 0 → 0, 1 → 2, 2 → 3, 3 → 5; races that were 1 or 2 changed by
under half a percent (e.g. the approved RACE-004 All-rounder time 1:55:17 → 1:55:46).

### Rankings (owner request, 5 November 2026; v2 the same day)

World and country rankings, asynchronous: every player races in their own career.

- **Seasons**: 12 per calendar year, one calendar month each (UTC). Season 1 = January, so
  November 2026 is Season 11 · 2026, the first season with points (`first_season` in the table).
  A season id is `year × 100 + month` (`src/domain/ranking/ranking.ts`). The 52-week Career Year is
  unrelated and unchanged.
- **Points** (points system v3, owner decisions 5 November 2026, Game Design Bible §11.2): when the
  server finishes a race (`finishRace`, server clock) the result gets `rankingSeason`, `rankingPoints`
  = difficulty base points × position percent × competition percent, rounded to whole points, and
  `rankingAt` (epoch ms). The runner's level and sex never change the points. Values:
  `src/data/ranking_points.csv` (`best_results`, `first_season`, `annual_months`, base points of the
  difficulties I–V 100/125/160/200/250, each race's difficulty, percent by position 1st–30th, and the
  competitions: standard 100, Major 150, World Cup 200; Majors and the World Cup are future events,
  so every result is standard for now). Results from before rankings carry no season and never
  count. Training and challenges give no ranking points.
- **Race access** (`src/domain/races/access.ts`): from 5 levels below a race's recommended level to
  2 above; the hardest race whose minimum a runner reaches stays open too, so no level is left
  without a race (the catalog has gaps: level 34, 43–44, and nothing above 52 otherwise). The coin
  and XP anti-farming multipliers are unchanged. Races are shown by format (Trail; Ultra Trail over
  42 km) and difficulty (`src/domain/races/format.ts`); the Open / Trail / Mountain / Elite categories
  stay internal (XP, coin prizes, the rivals' field, challenges).
- **Storage**: the trigger `record_ranking_results()` on `careers` copies every finished, scored
  result into `public.ranking_results` (append-only, primary key user + finish time + entry). Players
  cannot read or write it: RLS on, no grants. Results survive a career restart (ready for a future
  Hall of Fame).
- **Modes**: `get_ranking(mode, season, country, sex, best, limit, months)` (security definer,
  authenticated only) returns only public fields (runner name, country, sex, XP, points) for the top
  `limit` plus the caller's row.
  - `season`: the sum of each player's `best` results of that season.
  - `annual`: each season's `best` results (ranked inside their whole season) whose finish is within
    the last `months` months; older results expire day by day.
- **Majors** (future, 4 per season, one each weekend, multiplayer): add their rows to the race
  section of the table with higher base points; a Major result takes one of the season's best-result
  slots like any race. Nothing else needs to change.
- The client (`src/repositories/supabase/rankingClient.ts`) shows it in Career → Ranking
  (Season / Annual, World / Country, season arrows; one general classification for everyone, no
  men / women filter: owner decision, 5 November 2026, Game Design Bible §11.1). Tests: `npm run db:test`.
- **NPC runners** (owner request, 5 November 2026): 200 runners from `src/data/ranking_npcs.csv`
  (name, country, sex, level, XP, strength 0–100, races per week) fill the rankings and look like any
  runner. Migration `20261105160000_ranking_npcs.sql` loads them into `ranking_npcs` (with copies of
  the race points and position percents) and adds `npc_ranking_results(from)`: on each UTC day an NPC
  races with chance races_per_week / 7, picks the race of its window closest to its level (one time
  in four the hardest it may enter; same window as the players, migration
  `20261105180000_ranking_points_v3.sql`), and places about 1 + (100 − strength) / 4 (± 4), scoring
  like a player (no level factor). The draws come from the NPC id
  and the day, so the rankings move every day and are the same on every reload. Each real player with
  ranking points retires one NPC of the same country, the first of that country in the table. All of
  it is server-side: players cannot read the NPC tables or call the function.
  After editing `ranking_npcs.csv` or `ranking_points.csv`, write a new migration with the output of
  `python3 scripts/ranking_tables_sql.py` (`--points-only` for the points tables; rows are upserted,
  nothing is deleted); `src/data/rankingNpcs.test.ts` fails until the latest migration matches the
  tables.
