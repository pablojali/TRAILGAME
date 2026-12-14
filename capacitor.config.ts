import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The Android app for testers (owner request, 14 December 2026): a shell that opens the game as
 * published on Cloudflare Pages at the owner's subdomain trailmanager.deuxdrapeaux.eu, so every change merged on main (faces, prices, code) reaches the
 * testers the next time they open the app, with no new APK. While the page loads, the game's own
 * launch screen (index.html) shows the logo, the bar and the version. Offline play (M7) is not here.
 *
 * The APK bundles only android-shell/ (a "no connection" page, a few KB), not the built game: the
 * shell never serves the bundled copy, and carrying it made the APK about 100 MB.
 */
const config: CapacitorConfig = {
  appId: 'com.trailmanager.game',
  appName: 'Trail Manager',
  webDir: 'android-shell',
  backgroundColor: '#0b0d0e',
  server: {
    url: 'https://trailmanager.deuxdrapeaux.eu',
    androidScheme: 'https',
    // Shown when the game cannot load (no connection), with a retry button.
    errorPath: 'index.html',
  },
  android: {
    // The pages' own links (Strava, sponsors) open in the browser; the game stays in the app.
    allowMixedContent: false,
  },
}

export default config
