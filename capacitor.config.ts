import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The Android app for testers (owner request, 14 December 2026): a shell that opens the game as
 * published on Cloudflare Pages, so every change merged on main (faces, prices, code) reaches the
 * testers the next time they open the app, with no new APK. While the page loads, the game's own
 * launch screen (index.html) shows the logo, the bar and the version. Offline play (M7) is not here.
 */
const config: CapacitorConfig = {
  appId: 'com.trailmanager.game',
  appName: 'Trail Manager',
  webDir: 'dist',
  backgroundColor: '#0b0d0e',
  server: {
    url: 'https://trailgame-f01.pages.dev',
    androidScheme: 'https',
  },
  android: {
    // The pages' own links (Strava, sponsors) open in the browser; the game stays in the app.
    allowMixedContent: false,
  },
}

export default config
