# Android app for testers (owner request, 14 December 2026)

A Capacitor app (`android/`, `capacitor.config.ts`) that opens the game as published on Cloudflare
Pages (`https://trailgame-f01.pages.dev`). It is the simple first step of milestone M7
(DEVELOPMENT.md): the game lives on the server, so it needs a connection, and offline play is not
here yet.

## What testers see

1. **Native splash:** Android shows the logo on the dark background at once.
2. **The game's launch screen** (`index.html`, `src/app/LaunchScreen.tsx`):
   - the logo, a loading bar ("Getting the latest version…", then "Loading your career…");
   - the version below (`Version 0.1.0 · build a1b2c3d`), in the player's language.
3. **The game,** as it is on main at that moment.

## Updates

- **Faces, prices, races, texts, code:** anything merged on main reaches testers the next time they
  open the app, with no new APK. After the merge, CI checks it and Cloudflare publishes it in about
  5–10 minutes.
- **The app keeps what it already has** (the WebView's cache) and fetches only what changed.
- **An app left open** does not change: close it and open it again.
- **Prices are charged by the server,** so even an old page open on a phone pays the new price.

## Getting the APK

- **Link:** <https://github.com/pablojali/TRAILGAME/releases/download/testers/trail-manager.apk>
  (the "testers" release; the repository is public).
- **When it is rebuilt:** the workflow `.github/workflows/android.yml` rebuilds and republishes it
  when something under `android/`, `capacitor.config.ts` or `package.json` changes on main, or by
  hand (Actions › Android tester app › Run workflow).
- **Pull requests:** the APK of a pull request that changes those files is under that run's
  artifacts.
- **Installing:** on the phone, open the link, allow installing from the browser when Android asks,
  and install.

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
- **Store release:** a Play Store version needs a real release key, kept off the repository.

## Size

The APK bundles only `android-shell/` (the "no connection" page shown by `server.errorPath`, a few
KB), not the built game, so it stays a few MB.

## Known limits

- **Google sign-in:** Google refuses sign-in inside an app's WebView. Use email and password to link
  an account in the app, or link with Google on the web first.
- **Connection:** the app needs one to open (the M7 offline plan comes later).
- **Building locally:** the Android SDK and Java 21 (Android Studio), then `npm run build`,
  `npx cap sync android`, and `cd android && ./gradlew assembleDebug`.
