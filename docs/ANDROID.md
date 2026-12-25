# Android app for testers (owner request, 14 December 2026)

A Capacitor app (`android/`, `capacitor.config.ts`) that opens the game as published on Cloudflare
Pages at the owner's subdomain `https://play-trailmanager.deuxdrapeaux.eu` (a custom domain of the
`trailgame` Pages project). It is the simple first step of milestone M7
(DEVELOPMENT.md): the game lives on the server, so it needs a connection, and offline play is not
here yet.

## What testers see

1. **Native splash:** Android shows the logo on the dark background at once.
2. **The game's launch screen** (`index.html`, `src/app/LaunchScreen.tsx`):
   - the logo, a loading bar ("Getting the latest version…", then "Loading your career…");
   - the version below (`Version 0.1.0 · build a1b2c3d`), in the player's language.
3. **The trailer,** full screen, the first time only (before the runner is created; Skip). The
   video is `public/trailer.mp4`; without it the game goes straight on. The owner's trailer (24 December
   2026): 9 s, InShot export with its black side bars cropped to 608 × 1080, H.264 with sound, 2.8 MB.
4. **The game,** as it is on main at that moment, always inside the app: `server.allowNavigation`
   keeps the game's addresses (the subdomain and `trailgame-f01.pages.dev`) in the WebView, so a
   redirect between them never opens the browser. Other links (Strava, sponsors) open in the browser.

## Updates

- **Faces, prices, races, texts, code:** anything merged on main reaches testers the next time they
  open the app, with no new APK. After the merge, CI checks it and Cloudflare publishes it in about
  5–10 minutes.
- **The app keeps what it already has** (the WebView's cache) and fetches only what changed.
- **An app left open** does not change: close it and open it again.
- **Prices are charged by the server,** so even an old page open on a phone pays the new price.
- **A change to the app itself** (native code, permissions, `capacitor.config.ts`) needs a new APK.
  Raise `AppUpdatePlugin.SHELL` (`android/app/src/main/java/com/trailmanager/game/`) and
  `REQUIRED_ANDROID_SHELL` (`src/app/appUpdate.ts`) together when the old app must stop working
  (an optional native feature, such as Play Games in shell 7, raises only `SHELL`: older apps keep
  working without it, and Play testers are not blocked while Google reviews the new build). An app
  on an older required shell then shows
  **Update** at the start, in the launch screen's look: it downloads the APK from
  `trailmanager-descargas.pages.dev` with a progress bar and opens Android's installer (the first
  time Android asks to allow installs from Trail Running Manager; back from that screen the download carries
  on by itself). The game asks the app for its shell (`info`); only an app that cannot answer, from
  before shell 2, has no in-app update: its button downloads the APK in the browser, once.

## Getting the APK

- **Landing page:** <https://trailmanager.deuxdrapeaux.eu> (repository `deuxdrapeaux-web`, since
  16 December 2026) offers Web (the game, play-trailmanager) and Android (the APK of the "testers"
  release). The app never opens it: its server is play-trailmanager.
- **Download page:** <https://trailmanager-descargas.pages.dev>, with the APK, install steps
  and the version. The game's `public/_redirects` sends `/descargas` to the Cloudflare Pages project
  `trailmanager-descargas`, which `android.yml` publishes from `downloads/`. It works with a private
  repository. It needs two repository secrets: `CLOUDFLARE_API_TOKEN` (a token with
  Account › Cloudflare Pages › Edit) and `CLOUDFLARE_ACCOUNT_ID`.
- **Also:** <https://github.com/pablojali/TRAILGAME/releases/download/testers/trail-manager.apk>
  (the "testers" release; only while the repository is public).
- **When it is rebuilt:** the workflow `.github/workflows/android.yml` rebuilds and republishes it
  when something under `android/`, `android-shell/`, `downloads/`, `capacitor.config.ts` or
  `package.json` changes on main, or by
  hand (Actions › Android tester app › Run workflow).
- **Pull requests:** the APK of a pull request that changes those files is under that run's
  artifacts.
- **Installing:** on the phone, open the link, allow installing from the browser when Android asks,
  and install. If Play Protect warns about an unknown app: More details › Install anyway (it may
  look stuck on "Installing…" while it scans).

## Signing

- **Without the secret:** the APK is a debug build, and each build gets its own key. A new APK then
  does not install over the old one: the tester must uninstall first, which loses an account that
  was not linked (Settings › Account).
- **With the secret:** a debug keystore stored as the repository secret `ANDROID_DEBUG_KEYSTORE`
  (its base64; password `android`, alias `androiddebugkey`) keeps the same key on every build.
- **To make one (owner, once):** without Java, ask Claude Code to generate it and hand over the
  base64 text, then do step 3. With Java:
  1. On a computer with Java: `keytool -genkeypair -keystore debug.keystore -storepass android -keypass android -alias androiddebugkey -keyalg RSA -validity 10000 -dname "CN=Android Debug"`.
  2. Then `base64 -w0 debug.keystore`.
  3. Paste the output in GitHub › Settings › Secrets and variables › Actions › New secret.
- **Store release:** the Google Play app has its own upload key (next section), kept off the repository.

## Size

The APK bundles only `android-shell/` (the "no connection" page shown by `server.errorPath`, a few
KB), not the built game, so it stays a few MB.

## Known limits

- **Changing the game's address** (`server.url`) needs a new APK, and testers start a new session:
  the WebView keeps a session per address, so link the account first (Settings › Account). Supabase
  Auth must list the address too (docs/SUPABASE_SETUP.md).
- **Google sign-in:** Google refuses sign-in inside an app's WebView. Use email and password to link
  an account in the app, or link with Google on the web first.
- **Connection:** the app needs one to open (the M7 offline plan comes later).
- **Building locally:** the Android SDK and Java 21 (Android Studio), then `npm run build`,
  `npx cap sync android`, and `cd android && ./gradlew assembleDirectDebug` (the Play app: `bundlePlayRelease`).

## Rewarded ads (AdMob)

After an NPC race, the result offers **+50% of the race's coins and XP** for watching a rewarded
video (owner request, 16 December 2026; `race_ad_bonus_pct` in `src/data/economy.csv`), once per race,
within a day of the finish. Majors have none.

The **daily reward** (owner request, 23 December 2026) offers one more video. The first visit of each
real (UTC) day shows a "Daily reward" card: collecting gives `daily_xp` (10) XP and `daily_coins`
(20) coins. Afterwards a video adds `daily_ad_coins` (10) coins and `daily_ad_xp` (10) XP, once per
day: 30 coins and 20 XP in all. The four values are in
`src/data/economy.csv`, editable in Trail Studio › Balance; 0 turns a part off. The server decides
everything (`daily-claim`, and `ad-start` with `daily: true`). The card is `src/app/game/DailyRewardDialog.tsx`;
the rules are in `src/game-engine/dailyReward.ts`. The coins are never counted in the shoes ad's
daily limit.

- **Where:** only in the Android app (shell 3, `@capacitor-community/admob`). On the web the offer is
  not shown (except while developing, with the simulated ad).
- **Loaded ahead** (testers' report, 23 December 2026: the video took several seconds to start):
  the app loads one ad a few seconds after it opens and the next one right after each ad, so
  "Watch a video" usually shows it at once. A loaded ad older than 50 minutes is loaded again
  (AdMob drops them after an hour). Web code only (`src/app/game/admobProvider.ts`): no new APK.
- **The owner's AdMob account** (23 December 2026): app id `ca-app-pub-2549809014980372~6759975613`
  in `AndroidManifest.xml` (shell 10), rewarded unit `ca-app-pub-2549809014980372/7686044473` in
  `src/app/game/admobProvider.ts`. Apps on shell 9 or older carry Google's sample app id, so they
  keep Google's test unit (test ads) until they update. The app is added to AdMob unlinked: once it is
  in production on Google Play, link it in AdMob › App settings › Link to a store (the ids stay).
- **Consent (EU/UK):** Google's consent form (UMP), set up in AdMob › Privacy & messaging › GDPR. It
  is asked the first time the player taps "Watch a video"; no ad is loaded ahead before it is
  answered. Settings shows "Ad privacy" to change the answer where Google requires it.
- **app-ads.txt:** served at the root of the developer website on the Play listing, with the line
  AdMob gives (`google.com, pub-2549809014980372, DIRECT, f08c47fec0942fa0`).
- **Testing:** never tap your own real ads; add your phone in AdMob › Settings › Test devices.
- **The server decides:** `ad-start` with the race's entry id, then `ad-claim` once the ad has lasted
  its minimum; the bonus is kept on the result (`adBonus`) so it is given once. A modified client can
  still claim without watching: AdMob's server-side verification (its signed callback to the server)
  closes that once the real ad unit exists.

## Packs: Google Play purchases (owner request, 24 December 2026)

The packs are one-time purchases:

| Pack | Price | Product id | What it gives |
|---|---|---|---|
| Ads Freedom | 1.99 € | `ads_freedom` | All the benefits without videos: the NPC race +50% and the daily extra. |
| Trail Supporter | 4.99 € | `trail_supporter` | Ads Freedom included, unique accessories and clothing (as the owner adds them), 100 Premium Coins (economy.csv `supporter_premium_coins`) and the Trail Supporter status. |
| 50 Premium Coins | 0.99 € | `premium_coins_50` | Consumable: bought again and again (owner request, 25 December 2026). |
| 100 Premium Coins | 1.50 € | `premium_coins_100` | Consumable. |

Ads Freedom was first named Reward Freedom: its pack id in the code and the database stays
`reward-freedom`. Premium Coin purchases are recorded in `play_purchases` (`premium_coins`), given
once by the career (`coinPurchases`) and then consumed by the server, so they can be bought again.

Where and how it works:
- **Where:** only in the Google Play app, from shell 11 (`BillingPlugin.java`, Play Billing Library 8).
  - The packs are in Settings › Account status.
  - The web, the testers' APK and older apps show no packs (owner: none on the web for now).
  - Only a registered account (Play Games or email) can buy; a guest is asked to sign in first.
- **Who decides:** the server.
  - The app opens Google Play's purchase sheet with the player's tag (a SHA-256 of their account id).
  - The `career-ops` function asks Google whether the purchase is real, paid and tagged for this player.
  - It then records it (`play_purchases`; a token can belong to one account only) and adds the pack to the profile.
  - It gives the Premium Coins once, and acknowledges the purchase (Google refunds one not acknowledged within 3 days).
  - A purchase not given yet (the app closed mid-purchase, a pending payment now paid) is given the next time the game opens.

### Setting it up (owner)

1. **Play Console › Monetize with Play › Products › In-app products:** create four one-time products and activate them (the two Premium Coin products are consumable: the server consumes each purchase).
   - `ads_freedom`, price 1.99 €.
   - `trail_supporter`, price 4.99 €.
   - `premium_coins_50`, price 0.99 €.
   - `premium_coins_100`, price 1.50 €.
   - Play needs the payments profile (merchant account) set up first.
2. **Google Cloud (the project linked to Play Console) › IAM › Service accounts:** create a service account, for example `play-purchases`, and download a JSON key.
   - In Google Cloud's API Library, enable the **Google Play Android Developer API**.
3. **Play Console › Users and permissions › Invite new users:**
   - Add the service account's email.
   - App permissions on Trail Manager: **View financial data** and **Manage orders and subscriptions**.
4. **Supabase › Edge Functions › Secrets:** add `GOOGLE_PLAY_SERVICE_ACCOUNT`, whose value is the whole JSON key.
   - Without it, purchases answer "not available" and nothing is charged.
5. **Testing:** Play Console › Settings › License testing. Add your Google account, then buy from an internal-testing install; test purchases are not charged.

## Play Games sign-in (owner decision, 19 December 2026)

In the Android app the account is the player's **Google Play Games** profile, not Google sign-in
(Google refuses its sign-in page inside an app's WebView anyway). Email and password stay available.

- **Play Games starts when the app opens** (shell 9): `MainActivity` starts the SDK at once, as
  Google asks, so Google's own sign-in runs (its "choose a Play Games profile" sheet or "Welcome"
  banner can show). From 21 December 2026 the app only started Play Games on the tap, and Google
  always answered "not authenticated" (shell 8 showed it under the error).
- **The game ties the player to an account only when the player chooses** (owner decision, 22
  December 2026): a tap on **Play with Play Games** (Sign in / Sign up, Settings > Account). The
  game no longer does it by itself at the opening: it tied Play Games to a new, empty guest before
  a player who already had a career on the web could sign in to it. The game sends a one-time code from Play Games (`PlayGamesPlugin`) to the `play-games` Edge Function, which
  exchanges it with Google and learns the player:
  - a player seen for the first time is tied to the account on this phone (usually the guest the
    app started with): same user, same career, and the account becomes permanent;
  - a player already tied to another account (a new phone, a reinstall): the server opens a session
    for that account, the app restarts as it and, if this phone has a different career, asks which
    one to keep (the usual career choice).
- **In Settings > Account** and in the career creation's sign-in, the button is
  **Play with Play Games** (it opens Play Games' own sign-in when the player is signed out).
- The player id comes only from Google, never from the app. One account holds one player
  (`play_games_players`, migration `20261219120000_play_games.sql`).
- A Play Games account without an email gets an internal address
  (`<user id>@players.trailmanager.invalid`, never shown, never mailed): Supabase needs it to open a
  session for another phone.

### Setting it up (owner)

1. **Play Console > Grow users > Play Games Services > Setup and management > Configuration:**
   create the game project (new game). Its **project ID** is a number.
2. **Credentials** in that configuration (they live in the linked Google Cloud project):
   - **Android**, package `com.trailmanager.game`, one credential per SHA-1 of each certificate that
     signs the app: the testers' APK (the keystore in the `ANDROID_DEBUG_KEYSTORE` secret) and, for
     the Play Store, **every** app signing key (Play Console > Test and release > App integrity >
     "Copy all certificate fingerprints": the current key, earlier ones and the post-quantum one).
   - **Game server**: an OAuth client of type **Web application**. Note its **client ID** and its
     **client secret**.
3. **Testers** (same page): add the testers' Google accounts while the game is not published.
4. **Supabase > Edge Functions > Secrets:** `PLAY_GAMES_APP_ID` (the project ID),
   `PLAY_GAMES_CLIENT_ID` and `PLAY_GAMES_CLIENT_SECRET` (the Web application client). The secret
   never goes in the repository or the chat.
5. **The app:** the project ID and the Web client ID (not secret) go in
   `android/app/src/main/res/values/play_games.xml`. While either is empty the app does not offer
   Play Games and works as before; filling them needs a new APK (raise the shell). Filled on
   20 December 2026 (project 821077445139), shell 7.
6. **When it fails** (shell 8, 22 December 2026): under the error the app shows what Google
   answered (also in `adb logcat`, tag `PlayGames`). `status 10 DEVELOPER_ERROR`: the installed
   app's SHA-1 or package is not in the Android credentials. `not authenticated` with no status:
   Google refused without a reason (tester list, the phone's Play Games account, or the
   configuration still spreading).

## Google Play app (owner request, 19 December 2026)

One code, two apps (Gradle flavors in `android/app/build.gradle`):

| | direct (the testers' APK) | play (AAB) |
| --- | --- | --- |
| Where | download page and the "testers" release | Google Play |
| Updates | itself: downloads the APK (`src/direct/.../Updater.java`) | Google Play's update screen (`src/play/.../Updater.java`) |
| Install permission | yes (`src/direct/AndroidManifest.xml`) | none: Google Play forbids self-updates |
| Signed with | the testers' key (`ANDROID_DEBUG_KEYSTORE`) | the upload key (below) |

- `android.yml` builds both on every change. The AAB's manifest is checked to have no install
  permission. On main, with the upload key, the signed `trail-manager-play.aab` goes to the
  "play-store" release (GitHub › Releases) for Play Console. Its version code is the workflow's run
  number, so each one is higher than the last.
- **The game is the same.** Both load it from the server; only a native change needs a new
  version (raise the shell). In the Play app, Update opens Google Play's screen; if Google Play
  does not have the new version yet (in review), the app says to try again later.
- **Upload key:** a keystore with the alias `upload`, as the secret `ANDROID_UPLOAD_KEYSTORE`
  (its base64) and its password as `ANDROID_UPLOAD_KEYSTORE_PASSWORD`. Google Play re-signs the app
  with its own app signing key (Play App Signing); a lost upload key can be reset in Play Console.
- **Same package as the testers' APK** (`com.trailmanager.game`) but another key: a phone with the
  testers' APK must uninstall it before installing from Google Play. An account tied to Play Games
  (or with an email) keeps its career.

## Deleting an account (owner request, 19 December 2026)

Google Play requires that players can delete their account, in the app and from a web page.

- **In the app:** Settings › Account › Delete account, then Delete everything. The `account-ops`
  Edge Function deletes the caller's own Auth user; the database's cascades remove everything tied
  to it (profile, career, races, equipment, coins, friends, visits, chat, Major entries and
  rewards, analytics, the Play Games player). The device then forgets the account (its save and
  session; the language and the trailer flag stay) and restarts as a new guest.
- **Web page for Play Console** (Data safety › Data deletion):
  `https://play-trailmanager.deuxdrapeaux.eu/delete-account` (`public/delete-account.html`, also at
  `/borrar-cuenta`). It explains the steps in the player's language and what is deleted, and offers
  deletion by email (support@deuxdrapeaux.eu, within 30 days) for players who cannot open the app.

## Privacy policy (owner request, 19 December 2026)

`https://play-trailmanager.deuxdrapeaux.eu/privacy` (`public/privacy.html`, also at `/privacidad`),
in English and Spanish: what the game collects (account, game, social, play statistics, technical
data, AdMob), why, who processes it (Supabase, Cloudflare, Google), retention, rights and contact
(support@deuxdrapeaux.eu). Used by Play Console and by the Google sign-in branding (OAuth consent).
Update it when the game starts collecting something new.
