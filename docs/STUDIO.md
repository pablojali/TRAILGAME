# Trail Studio

> Trail Studio's interface is in English since 20 November 2026 (owner request). Labels quoted below
> in Spanish («Quitar», «Subir imagen»…) are now shown in English («Remove», «Upload picture»…).

The designer's editor for the game's tables (owner request, 9 November 2026). It is a separate site
built from this repository (`studio/index.html`, code in `src/studio`). Its interface is in Spanish.

- **Races** (sub-tabs since 25 November 2026): **NPC Races** (the race table, below), **Majors**
  (the Sunday Majors, below; it was a tab of its own) and **Motor** (the race engine's art, below).
- **Carreras (Races › NPC Races):** every race in a table. The editor sets distance, elevation gain, technicality
  (0–5), recommended level, difficulty (I–V), internal category, name and terrain in five
  languages. It previews the race card and its profile, and shows the effort, segments, entry
  levels, reference time and aid-station stops computed by the game's engine.
  - **Real course from a GPX** (18 November 2026): «Subir GPX» reads the race's track (its
    points and elevation), smooths the elevation and writes `src/data/courses/RACE-xxx.json`
    (evenly spaced points: km, elevation, latitude, longitude). The distance and ascent come from
    it, and the segments are cut on its profile: a click on the profile adds an aid station, each
    station's km can be typed, and each segment's km, ascent and descent come from the GPX (its
    technicality is set by hand). The game keeps reading the `segments` column; the course file
    only draws the real profile (race page, aid stations, Majors) and the map.
  - **Race kind** (18 November 2026): NPC (players enter it in Carreras), Major (only a Sunday
    Major runs it; it is not listed in Carreras and cannot be entered) or Retirada (no longer
    listed nor entered, kept for the careers and rankings that ran it). A race is never deleted:
    saves name it, and a save naming a race the game does not know is refused. A Major whose course has
    a GPX shows each segment from above (the route alone, drawn like the profile; no map tiles, owner
    request 19 November 2026) with the runners on it, during the segment and at the aid station
    before it. The race page shows the same route small, with the aid stations, and each segment's
    km, ascent and descent under the profile.
  - **Segments and aid stations** (12 November 2026): automatic (the profile generated from the
    totals, cut every ~6 km), or set by hand ("Definir tramos a mano", starting from the automatic
    ones). Each segment has its km, ascent, descent and descent technicality; its gradient per km
    is shown. Adding or removing a segment adds or removes an aid station (2 to 20 segments). The
    race's distance, ascent and technicality become the segments' sums (and maximum).
  - **Entry levels and stops**: minimum and maximum level, and the seconds of the quick, normal and
    slow stops. Empty means automatic (5 levels below and 2 above the recommended one; stops from
    the race's effort), shown in each field's hint.
  - Stored in `races.csv`: `min_level`, `max_level`, `stop_quick_s`, `stop_normal_s`,
    `stop_slow_s` and `segments` (`km:ascent:descent:technicality`, `|` between segments).
  - A race in progress keeps the course it started on; a change applies to races started after
    it is published. Do not change a race while a Sunday Major on it is running.
- **Multimedia** (16 November 2026): the game's art in sub-tabs, so the top bar stays short:
  Equipamiento, Avatares, Base Camp (ext) and Base Camp (int) (each described below).
- **Major Village** (Multimedia, 4 December 2026): the panorama every Major opens on.
  - «Upload picture»: a landscape picture, about 3150 × 1350 (21 : 9), saved as
    `assets/ui/backgrounds/major-village.jpg` (at most 3150 px wide). Without it the game draws the
    village; «Remove picture» goes back to the drawing.
  - The four places (Expo, Social, Podium, Race info): pick one, then click the preview where it
    goes, or type its x and y (0 to 1 of the picture's width and height).
  - A photo or video for each place (4 December 2026; since 5 December the four side by side): a photo (1600 px wide JPEG)
    or an MP4 (720p, under 25 MB, best under 3 MB) with its poster, in `assets/ui/village/`.
  - Actions of the chosen place: Shop, Chat, Podium, Race info (any number, or none); «Back to the
    place's own action» restores the default.
  - Shop items (shown while the place has Shop): the equipment table's items sold in the village,
    new ones of this visit included. Race shirts are added in Equipment with the type «Race shirt
    (Look)»: cosmetic, a picture per sex on the runner's canvas, put on in Look.
  - Sponsors of the chosen place (up to 6): name, link (a full `https://` address, else it is not
    a link) and an optional logo (256 × 256 PNG in `assets/ui/sponsors/`, named after the sponsor).
  - The places, actions, shop items and sponsors are saved in `src/data/major_village.json`; everything goes out with
    the next proposal.
- **Base Camp (ext) / (int)** (16 November 2026): the pieces of the player's cabin, one sub-tab per
  scene, from `src/data/basecamp.csv`.
  - Kinds: background (the whole scene), cabin (drawn over the background) and decor (seats,
    banners, flags…, drawn over both). Each has the player level that unlocks it, a price and a
    currency (coins or Premium Coins). Level 0 and price 0: every player has it from the start;
    every scene needs one such background.
  - Every picture of a scene is on its canvas (3200 × 1600 outside, 2600 × 1600 inside since
    17 November 2026, a narrower living room): backgrounds as JPG or PNG, cabins and decor
    as PNG with a transparent background, in their place. Uploads go to
    `assets/ui/basecamp/source/{exterior|interior}/`; CI turns them into the game's WebP
    (`scripts/prepare_basecamp_art.py`) when the proposal is published. A new piece cannot be
    proposed without its picture.
  - A background is the whole scene with its house. Outside it always has the door («Entrar»):
    its button shows at once, and clicking the preview places it. Inside (since 17 November
    2026) the owner picks each background's button, or none.
  - (Older kind, 17 November 2026; since 20 November 2026 houses and fireplaces are objects of a
    family that require their background.) An upgrade («Mejora», 17 November 2026) is another picture of a background, on the same
    canvas (a new stove, another cabin). It picks its background and keeps that background's
    button (shown, not editable). Its shop frame (the `focus` column, x:y:zoom) is the
    dashed box on the preview: a click moves it, and «Zoom en la tienda» sizes it. The player
    shows one upgrade of a background at a time, or none, and needs the background to buy it.
    An upgrade is drawn over its background (19 November 2026): what its PNG leaves transparent
    shows the background, so it can carry only what changes (a firepit, a stove).
  - Objects (decor, 20 November 2026): a picture on the scene's whole canvas, PNG transparent
    but for the object (the gear stand, the mailbox, a firepit…), drawn over the background like
    an upgrade. No places: the player puts in any number at once. Its shop frame (`focus`) is set
    with a click on the preview, and an object with an action (Entrar, Salir, Equipo, Look, Buzón,
    Entreno, Carreras, Trayectoria) has its button at the frame's centre. Free objects are the
    player's from the start but only show once put in. Old cut-out objects are not shown until
    their picture is uploaded again at canvas size. The `slots` and `size` columns are unused.
  - Evolutions (20 November 2026): «Evolution» groups the pieces in the list (e.g. `beach-house`:
    the Beach refuge as level 0, its houses, mailbox and firepit); pieces of one evolution show
    together. «Replaces» names the piece a level takes the place of when put in (Mailbox + replaces
    Mailbox; the house lvl 2 replaces the house lvl 1). «Requires» lists the pieces a player must own
    before buying it, from either scene. «+ New evolution» starts one from scratch; «+ Next level»
    (2 December 2026: on the edited piece, or the family's button with a piece of it chosen; else its
    highest level) copies that piece one level up, requiring and replacing it (a whole scene is not
    replaced: one shows at a time), and raises the level number in its names in every language
    («Sofa lvl2» → «Sofa lvl3», «Mailbox» → «Mailbox lvl2»). An object that requires a
    background (directly or through the pieces it requires, e.g. the River house lvl 2 → lvl 1 → the
    River refuge) is only drawn, and only sold, over that background or a whole scene that evolves
    from it (requires it: the Wood cabin's chimney scenes keep the cabin's gear and sofa).
    Requires and Replaces only offer the pieces of the edited piece's own evolution, in its scene
    (owner request, 1 December 2026); the box under Requires shows every piece, for a requirement
    from another evolution. A piece with no evolution yet is offered every piece.
  - «Quitar esta pieza del juego» removes a published piece and its picture with the next
    proposal; players who used or bought it lose it. The preview draws the piece with the
    scene's free pieces. The free pieces must include «Entrar» outside. Inside, «Equipo» is the
    free gear stand (decor, level 0, `interior-5`): the player puts it in with the coach (19 and
    20 November 2026); the interior backgrounds have no button of their own.
  - The Premium Coin exchange rate (`coins_per_premium` in `src/data/economy.csv`) is in Balance ›
    Economía.
- **Avatares** (13 November 2026): upload new bodies and heads as PNG (transparent, on the runner's
  1024 × 1536 canvas), several at once. They go into the proposal and, once published, to
  `assets/runner/incoming/{bodies,heads}/`, which the game and the art script never read. The tab
  also shows what waits there and what the game uses today. Then ask Claude to prepare the batch:
  naming, moving to `assets/runner/bodies` or `heads`, catalogs (see `assets/runner/incoming/README.md`).
  - **Shirts** (24 November 2026): same flow, to `assets/runner/incoming/shirts/`.
  - **Deleting** (24–25 November 2026): every head and shirt in the game has **Borrar**; CI then
    updates the game's lists (`headFiles.ts`, `shirtFiles.ts`).
  - **Seen from behind** (25 November 2026; names without a design number since 26 November 2026): a
    head or shirt whose name ends in `_back` (`lvl1_men_head_tone2_back.png`, `lvl1_men_shirt_back.png` or
    `…_back_f1.png` per frame) goes straight to the race engine,
    `assets/race/back-view/runner/{heads,clothing}/`, without the name's `_back`, and with no Claude step.
    It must be on the runner's canvas. Each section lists what the engine has, with **Borrar**.
  - **Shoes seen from behind** (26 November 2026), in their own section at the bottom of Avatares:
    `lvl{L}_{men|women}_shoes_back_f{n}.png`, or `lvl{L}_{men|women}_shoes_{NN}_back_f{n}.png` when the
    level has more than one model, → `assets/race/back-view/runner/footwear/lvl{L}_{sex}_shoes(_{NN})_f{n}.png`.
    One picture per frame on the runner's canvas; the engine mirrors frames 4 to 6. A `.webp` of the same
    name is deleted. The front shoes are unchanged (Equipamiento).
- **Hombre / Mujer** (29 November 2026): Avatares and Races › Motor have a "Para:" choice (Según el
  nombre, Hombre, Mujer). With Hombre or Mujer chosen, every upload there is saved for that sex: Studio
  puts `men` or `women` in the file name, replacing the one the file had or adding it after the level
  (`lvl1_shoes_back_f1.png` → `lvl1_men_shoes_back_f1.png`) or in front (`body_tone2_f1.png` →
  `men_body_tone2_f1.png`). Equipamiento already has a button per sex.
- **Races › Motor** (25 November 2026): the art of the race seen from behind
  (docs/RACE_BACK_VIEW_DEMO.md), straight to `assets/race/back-view/`. Once the proposal is published,
  the test screen `/race-demo` uses it; later each race will choose its own.
  - **Corredores:** body frames named `{men|women}_body_tone{n}_f{k}.png` on the runner's canvas.
  - **Mochilas de espaldas** (26 November 2026; by name since 28 November 2026): upload by file name, one
    picture per frame, like shirts and shoes: `lvl{L}_{men|women}_back_f{n}.png` → `runner/accessories/` with
    the same name (a design number or a `_back` mark is dropped); a pack that doesn't move is one picture,
    `lvl{L}_{sex}_back.png`. One pack per sex and level. (The first version had a slot per pack and sex, so
    three frames landed in three slots.)
  - **Fondos:** sky, mountains and far forest (`scene/{sky,mountains,forest}.png`), one slot each.
  - **Decorado:** pine, rock, bush and grass, three of each (`decor/{kind}-{0..2}.png`).
  - A new picture deletes a `.webp` of the same name, which the engine would read first.
- **Corredores** (14 November 2026): every runner in the game, the players' careers and the
  ranking NPCs, read live from the database through `major-ops` (action `runners`, the Studio's server,
  same sign-in as Majors). Totals and average level, bars by level band, country and sex (players
  and NPCs apart), player names used more than once, and a table filtered by type, country and
  name, sorted by level, name, country or last activity. No email or account id reaches the browser.
- **Equipamiento:** every item as its shop card. The editor sets type, level, price, pack, shop
  picture, avatar layer, attribute bonuses, time changes in percent, and texts in seven languages.
  It previews the card as the shop shows it in Spanish.
- **Balance › Coaches** (owner decision, 22 December 2026): `src/data/coaches.csv`, the six coaches'
  level, salary (coins every 4 training weeks), race bonus and its attribute, sex (for the word
  "coach") and portrait. Names are game texts (`coach.name.<id>`, Texts tab).
- **Coach** (owner request, 9 November 2026): the Trail Coach's moments, read from
  `src/data/coach_moments.csv`.
  - The moments are listed in the order the coach checks them; the first one not yet seen that
    fits is shown. Each one can be moved earlier or later.
  - When a moment appears is set by a trigger chosen from the game's list
    (`src/features/coach/triggers.ts`), plus "only after" and "cancelled if" other moments.
  - Each step sets what it points at (from the list of marked screen elements), whether it waits
    for a tap, and the title and text in seven languages. A preview shows the step in Spanish.
  - A moment that needs a trigger or a screen element the game does not have yet is saved with the
    trigger "pending" and never appears. Ask Claude to program it: a new trigger goes into
    `COACH_TRIGGERS`, and a new element gets a `data-coach` mark on its screen plus an entry in
    `COACH_TARGETS`.
- **Notificaciones** (owner request, 9 November 2026):
  - **Avisos a todos:** messages to every player, in `src/data/announcements.csv`.
    - Each has a start date (now by default, or later to schedule it), an optional end date, an
      optional link to a screen, and its title and text in seven languages. English is required,
      because empty languages show it.
    - They appear in every player's Inbox (📣) between those dates.
    - The game's build also publishes the table as `/announcements.csv`, which an open game reads
      every 10 minutes. Players with the game open therefore receive a new announcement within
      minutes of the proposal being published, without reloading.
    - "Terminarlo" ends one; «Quitar» deletes any (19 November 2026: a published one leaves every
      Inbox when the proposal is published). Never reuse an id: players' Inboxes remember it as
      read (new ids carry the date and time).
  - **Notificaciones automáticas:** the texts of the Inbox's own notifications (`inbox.*` in
    `common.json`), with when each appears. Their rules are code: ask Claude for a new kind. Each
    can be turned off (19 November 2026, `src/data/notifications.csv`, `on`: yes or no): the game
    stops showing it once published, and turning it back on shows it again.
- **Textos:** every game text (`src/i18n/locales/{lang}/{screen}.json`) in the seven languages side
  by side, by screen or by search, with a "Solo con problemas" filter.
  - Only the wording can change. New keys need code.
  - Placeholders such as `{name}` must stay as they are in English, and empty texts are refused.
- **Balance:** levels, challenges, ranking points (difficulty bases, points per position, settings),
  the rivals' field by category and the 200 NPC runners of the ranking.
  - Each is an editable grid, with the table's own notes under "Qué es cada columna".
  - Rows can be added or removed where the game allows it.
  - Changes to ranking points or NPC runners add the ranking migration to the proposal (NPCs
    included).
- **Fotos y vídeos** (owner request, 9 November 2026). Uploads are prepared in the browser the way
  the game expects them:
  - **Race photo:** `assets/ui/races/RACE-xxx.jpg`, JPEG, 1672 px wide. Another picture of the same
    race, such as a `.webp`, is removed so the two do not compete.
  - **Race clip, one per segment:** `assets/race/clips/RACE-xxx/segment-N.mp4`. It must be a real
    MP4 (the game's checks refuse anything else) of at most 24 MB (Cloudflare Pages refuses files over 25 MiB); the editor warns above 8 MB and
    aims for 3 MB. A poster `segment-N.jpg` is taken from the video automatically.
  - **Shop picture:** `assets/ui/thumbnails/thumb_<item>.png`, 512 × 512 with transparency kept. The
    item's thumbnail column is updated to point at it. On main, CI crops it for the shop
    (`prepare_shop_art.py`).
  - Uploads go into the proposal like table changes, with what is already on main shown beside
    them. They are not kept as a draft, so the Studio warns before you leave the page.
- **Propuestas:** saving creates a pull request on a `studio/…` branch, with the changes listed in
  words.
  - CI checks it, and Cloudflare previews the game with it ("Probar en el juego").
  - "Publicar" merges it, and main then deploys the game and the Edge Function.
  - While a proposal is open, the server still uses the published data.

The editor checks every change with the game's own table readers (`parseRaces`, `parseEquipment`)
before it can be proposed. Only edited rows change in the CSV files.

The proposal also adds a ranking migration (`src/studio/migration.ts`, the same SQL as
`scripts/ranking_tables_sql.py`) when any of these change:

- a race's recommended level or difficulty, or a race is added;
- the difficulty base points or the points per position;
- the NPC runners.

After publishing, apply that migration to Supabase.

Drafts are kept in the browser until they are proposed or discarded.

## Setting it up (once)

1. **Cloudflare Pages project.** Go to Workers & Pages → Create → Pages → Connect to Git, choose
   `pablojali/TRAILGAME`, and set:
   - Project name: `trailgame-studio` (the address becomes `trailgame-studio.pages.dev`).
   - Production branch: `main`. Framework preset: None.
   - Build command: `npm run build:studio`. Output directory: `dist-studio`.
   - Branch deployments: none. Only main matters, and this avoids a Studio build for every branch.
2. **Address: the studios hub (22 December 2026).** The Studio is opened at
   **https://studio.deuxdrapeaux.eu/trail/**. The hub (another repository) takes `/trail/<rest>`,
   asks `trailgame-studio` for `/<rest>` with the same cookies, and returns the answer. It turns a
   `Location: /x` into `/trail/x`, and sends `x-forwarded-prefix: /trail` and
   `x-forwarded-host: studio.deuxdrapeaux.eu`. No custom domain on the Pages project.
   - The build's base is `/trail/` (`vite.studio.config.ts`), so every file and link the Studio
     makes goes through the hub. Code in the Studio never writes an address that starts with `/`;
     it uses `import.meta.env.BASE_URL`. `npm run check:studio-base` (in `npm run check` and CI)
     plays the hub in front of `dist-studio` and fails if a file is outside `/trail/`.
   - The hub adds a fixed 44 px bar at the top: it sets `--dd-studio-bar: 44px` and pads the body.
     Full heights (`100dvh`) and anything pinned to the top subtract `var(--dd-studio-bar, 0px)`.
   - `trailgame-studio.pages.dev` still works on its own: the lock serves `/trail/...` from the
     files at `/...`.
3. **Only the owner gets in (the studio key).**
   - In the project → Settings → Variables and Secrets, add the secret `STUDIO_KEY` (Production
     and Preview), at least 24 characters, and redeploy. Use the hub's key: the hub signs its own
     session cookie the same way and forwards it, so signing in on the hub opens the Studio. Without
     the key, or with a shorter one, the site answers 503.
   - The lock is `functions/_middleware.ts` (Cloudflare Pages Functions) with the session in
     `studio-server/auth.ts`. Without a session, pages show the key form and `/api/...` answers 401
     (JSON). The form posts to `/studio-login` (through the hub's prefix); a wrong key waits 1.5 s.
     `/studio-logout` (the Studio's "Sign out") removes the cookie.
   - The cookie: `studio_session=<exp>.<hex HMAC-SHA256(STUDIO_KEY, "studio:<exp>")>`, exp in Unix
     seconds, 30 days, `HttpOnly; Secure; SameSite=Strict; Path=/`, no Domain. Every cookie with
     that name is tried.
   - The game's site has the same `functions/` folder, but its `public/_routes.json` sends only
     `/studio-login` and `/studio-logout` there (without a key they answer 503); the game itself
     never runs the lock.
4. **The server's variables (23 December 2026).** The Studio has no sign-in of its own besides
   the key: the browser never holds a GitHub token or a Supabase session. Everything that needs a
   secret goes through the Studio's API (below), which reads these variables of the Pages project
   `trailgame-studio` (Settings → Variables and Secrets, Production; encrypt the secrets):

   | Variable | Kind | Value |
   |---|---|---|
   | `STUDIO_KEY` | secret | the studio key, at least 24 characters (the hub's key) |
   | `GITHUB_TOKEN` | secret | a fine-grained token, see below |
   | `GITHUB_REPO` | text | `pablojali/TRAILGAME` |
   | `GITHUB_BRANCH` | text | `main` |
   | `SUPABASE_URL` | text | `https://zalyfrjfmsirvsrkdroy.supabase.co` |
   | `SUPABASE_SECRET_KEY` | secret | Supabase → Project Settings → API Keys → a secret key (`sb_secret_…`) |

   - Without `STUDIO_KEY` the whole site answers 503. Without the GitHub variables the
     `github/*` routes answer 503, and without the Supabase ones the `supabase/*` routes do
     (closed, never open). Redeploy after changing a variable.
   - **The GitHub token:** GitHub → Settings → Developer settings → Fine-grained tokens → Generate.
     Resource owner `pablojali`, repository access *Only select repositories* → `TRAILGAME`.
     Repository permissions: Contents *Read and write* (tables, pictures and videos, the
     `studio/…` branches and the merge), Pull requests *Read and write*, Checks *Read*, Commit
     statuses *Read* (Metadata *Read* comes with them). Nothing else.

## The Studio's API (23 December 2026)

Pages Functions under `/api/studio/*` (`functions/api/studio/[[route]].ts`, code in
`studio-server/api.ts`), relative to the base: `/trail/api/studio/...` through the hub. Every
request checks the key's session again (401 without it) and the variables (503 without them).

- `GET info`: whether GitHub and Supabase are configured.
- `GET github/file?path=`, `github/raw?path=` (a picture or video, served sandboxed),
  `github/folder?path=`.
- `GET github/proposals`, `POST github/proposals` (one commit on a new `studio/YYYYMMDD-HHMMSS`
  branch and its pull request into `GITHUB_BRANCH`), `POST github/proposals/publish`
  (`{number, headSha}`: merges only a Studio branch into `GITHUB_BRANCH`, at the head the Studio
  showed, then deletes the branch) and `POST github/proposals/discard` (`{number}`).
- `POST supabase/major-ops`: the Majors' and Runners' administration. The server calls the Edge
  Function `major-ops` with the secret key in `apikey` and `x-studio-key`; the function asks the
  database (`studio_service_check`) whether that key is the service role, then acts as the
  administration with no user (the actor columns stay empty).
- `POST supabase/rpc/<name>`: only `studio_analytics`, `studio_analytics_player`,
  `studio_analytics_exclude` and the `chat_admin_*` functions, with the secret key in `apikey`.
  Since `supabase/migrations/20261223090000_studio_service_role.sql` only the service role may run
  them (anon and authenticated lost execute).

Tests: `src/studio/studioApi.test.ts` (fetch mocked: 401 without a session, 503 without variables,
the server's keys sent to GitHub and Supabase, a non-Studio branch refused).

## Developing

- `npm run dev:studio`: the Studio on a local server, at `/trail/` (the build's base). Vite has no
  Pages Functions, so the API (tables, proposals, Majors, Analysis, Chat) does not answer there;
  to try it, run `npm run build:studio` and
  `npx wrangler pages dev dist-studio --binding STUDIO_KEY=... GITHUB_REPO=...` with the variables above.
- `npm run build:studio`: builds it into `dist-studio`. `npm run build` builds both sites, so CI
  checks the Studio too.

## Majors (Sunday Major, phase 1, 10 November 2026)

The **Majors** tab (Races › Majors since 25 November 2026) manages the Sunday Majors in the database (not in the repository): no pull
request, no code publish.

- **Access:** the studio key, nothing else (23 December 2026). The Studio's server calls
  `major-ops` with the project's secret key (see the Studio's API above).
- **Events:**
  - create and edit drafts: name, description, up to three distances (races of the catalog: the
    first is the course; 2 December 2026), any date and a time in UTC, also shown in local time;
  - publish: the event copies the configuration and the level bands, and registration opens per the
    configuration;
  - cancel, with a reason;
  - **banner and videos** ("Banner y vídeos"): a banner image (saved as a JPEG up to 1672 px
    wide) and a clip per segment (MP4 up to 24 MB, uploaded as it is, with its poster picture).
    A segment without its own clip plays the course race's clip.
    - The files go to the Supabase Storage bucket `major-media` (public to read) through one-time
      uploads signed by `major-ops`; nothing goes through GitHub.
    - They can change until the race is run.
  - A published event can no longer be edited (its media aside). The database refuses every invalid transition.
  - **Report** ("Informe", events running or finished; phase 5): how many players and NPCs raced
    each category, and the standings with who was an NPC, the level, the time and whether the
    player's result is already in their career. Players never see who is an NPC (in the game, only
    a name ending with a full stop hints at it).
- **Configuration:** default start time (UTC), when registration and READY open, the aid-station
  decision window, the running phase per segment, participants per category, and the level bands.
  The bands are contiguous from level 1, with the last one open-ended. The configuration applies to
  Majors published from then on.
- **Equipamiento › Imagen en el corredor** (14 November 2026): uploads the art an item wears on the
  runner. It must be a PNG on the runner's 1024 × 1536 transparent canvas, in its place; anything
  else is refused. It is saved in `assets/runner/accesories/{name}.png`, and the item's
  `avatar_layer` becomes `accessories/{name}.webp`. The art script, which CI runs before every
  build, makes the layer and the shop's cropped picture. A name with `{sex}` asks for two files
  (men, women). Since 27 November 2026 shoes are uploaded here too, like any other item (their older
  art stays mapped in the art script's `FOOTWEAR` until replaced).
- **Equipamiento › level** (23 December 2026): an item's level is the runner's level that unlocks
  it. Below it the shop shows the item as locked ("Locked until level N") with no Buy button, and
  the server refuses the purchase (`level-locked`). Empty level: never locked. An item already
  owned can always be replaced. Gels and bars and accessories (glasses, caps) follow the same rule.
- **Equipamiento › Delete item** (27 November 2026): removes the item from the table. Careers that own,
  wear or have wear on it simply lose it when they load (`src/repositories/gameRepository.ts`); race
  history keeps its id. The starting kit (`OWNED_FROM_START`, the starter shoes) can't be deleted.
- **Reloj, gafas y gorras** (owner request, 15 November 2026): three new equipment types.
  - **Reloj** (`watch`) is equipment like the others. It has its own slot in Equipo › Equipado and
    a filter in the shop, and its bonuses are set here (the owner's choice: Regularidad).
  - **Gafas** (`glasses`) and **Gorra** (`cap`) are accessories for the look. They are sold and worn
    in Apariencia › Accesorios, never in Equipo, and never when creating a runner. They are
    cosmetic: a race bonus on them is refused.
  - A cap is drawn with its face, in place of the head and hairstyle. "Imagen en el corredor" asks
    for 8 files, men and women in tones 1–4; the layer name has `{sex}` and `{tone}`.
  - Glasses and watches take one file per sex. The men's file serves both while there is no
    women's one.

## Chat (3 December 2026)

The Chat tab (through the Studio's API, with the secret key) reviews the messages runners reported
in the firepits and the Majors' rooms (keep, hide, or hide and ban the author from every chat), lists
the banned runners (lift a ban), and edits the word filter. Its changes go straight to the database
(no proposal). See `docs/CHAT.md`.

## Analysis (14 December 2026)

The Analysis tab (through the Studio's API, with the secret key) shows how the public game is
played. It refreshes every 30 seconds.

**Account statuses** (24 December 2026) sit at the top of the tab:
- How many accounts are Trail Founders and Trail Supporters.
- The founder window. While it is open, every new account is a Trail Founder.
- Close it when the game launches. Existing founders stay founders.

- **What it shows:**
  - Totals: players with and without an account, new players, visits, active players, playing now.
  - Retention: came back, day 1, day 7 and day 30, in UTC days.
  - Play time: total, per session, median and per player, with a table of sessions by length.
  - Activity: the last 14 days.
  - What players do: the server's actions by kind, and the equipment owned.
  - NPC races: runs, average and best place, wins, average time and injuries per race.
  - Majors: registered, ready, withdrew, finished and the best place of the game's players.
  - Players: runner name, email or anonymous, level, started, last seen, active days, visits, time
    played, trainings, races, coins and device.
- **One player in detail** (click a row): every race entry with place, time, day form, equipment,
  rewards and the engine's seeds: `raceId|entryId|enteredAt` for the day's form and
  `raceId|entryId|startedAt` for the field. Also their Majors, their latest actions and their sessions.
- **Leave out / Count again:** removes an account (testers, the owner) from every figure. It stays
  in the list, and its game stops sending sessions. This is the only change made from this tab.

**Where the data comes from:**
- Most of it is the game's own data (careers, actions, race entries, Majors).
- Visits and play time come from `analytics_sessions`: the game sends one row per session (when it
  opens, then about once a minute) through `analytics_track`, from `src/app/playStats.ts`.
- A second counts as played when the game is shown and the player tapped, clicked or typed in the
  last 3 minutes.
- Nothing is sent from the dev server, automated browsers, or when the player turned off
  Settings › Privacy › "Share play statistics" (kept on that device).

**Access:** nobody reads the tables directly. Trail Studio reads them through `studio_analytics`,
`studio_analytics_player` and `studio_analytics_exclude`, which only the service role (the Studio's
server, with the secret key) may run.
Migration: `supabase/migrations/20261214120000_analytics.sql`, tested by
`supabase/tests/analytics.test.sql`.
