import { AdMob, RewardAdPluginEvents } from '@capacitor-community/admob'
import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import type { AdShowResult, RewardedAdProvider } from './ads'

/**
 * The rewarded-ad unit (owner decision, 16 December 2026: AdMob). Google's sample unit, which only
 * shows test ads, until the owner's AdMob account gives the real one: then replace it here (no new
 * APK needed) and the app id in android/app/src/main/AndroidManifest.xml (a new APK).
 */
export const ADMOB_REWARDED_UNIT = 'ca-app-pub-3940256099942544/5224354917'
const TESTING = ADMOB_REWARDED_UNIT.startsWith('ca-app-pub-3940256099942544/')

/** True inside the Android app when it carries AdMob (shell 3 or later). */
export function admobAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('AdMob')
}

/** AdMob drops a loaded ad after an hour; one older than this is loaded again before showing. */
const AD_FRESH_MS = 50 * 60 * 1000
/** The first ad is loaded a little after the app opens, so it does not slow the start. */
const FIRST_LOAD_DELAY_MS = 4000

/** What the provider talks to: the AdMob plugin, replaceable in tests. */
export interface AdmobApi {
  initialize(options: { initializeForTesting: boolean }): Promise<void>
  prepareRewardVideoAd(options: { adId: string; isTesting: boolean }): Promise<unknown>
  showRewardVideoAd(): Promise<unknown>
  addListener(event: 'rewarded' | 'dismissed' | 'failedToShow', listener: () => void): Promise<PluginListenerHandle>
}

const pluginApi: AdmobApi = {
  initialize: (options) => AdMob.initialize(options),
  prepareRewardVideoAd: (options) => AdMob.prepareRewardVideoAd(options),
  showRewardVideoAd: () => AdMob.showRewardVideoAd(),
  addListener: (event, listener) =>
    event === 'rewarded'
      ? AdMob.addListener(RewardAdPluginEvents.Rewarded, listener)
      : event === 'dismissed'
        ? AdMob.addListener(RewardAdPluginEvents.Dismissed, listener)
        : AdMob.addListener(RewardAdPluginEvents.FailedToShow, listener),
}

/**
 * Real rewarded ads through AdMob (Android app). Completed only when AdMob reports the reward was
 * earned; closing the ad early, no ad to show or no connection gives nothing.
 *
 * The next ad is loaded ahead (testers' report, 23 December 2026: the video took several seconds
 * to start): a few seconds after the app opens, and again right after each ad, so tapping "Watch
 * a video" shows one already downloaded. If none is ready yet, it is loaded then, as before.
 */
export function admobAdProvider(
  api: AdmobApi = pluginApi,
  { now = () => Date.now(), preloadAfterMs = FIRST_LOAD_DELAY_MS }: { now?: () => number; preloadAfterMs?: number | null } = {},
): RewardedAdProvider {
  let ready: Promise<void> | null = null
  /** The ad being loaded or loaded, and when its load started. */
  let loaded: { promise: Promise<boolean>; at: number } | null = null

  const init = () => (ready ??= api.initialize({ initializeForTesting: TESTING }).catch((error: unknown) => {
    ready = null
    throw error
  }))

  /** Loads the next ad unless one is loading or loaded and still fresh. True when it loaded. */
  function preload(): Promise<boolean> {
    if (loaded && now() - loaded.at < AD_FRESH_MS) return loaded.promise
    const promise = init()
      .then(() => api.prepareRewardVideoAd({ adId: ADMOB_REWARDED_UNIT, isTesting: TESTING }))
      .then(() => true)
      .catch(() => {
        loaded = null
        return false
      })
    loaded = { promise, at: now() }
    return promise
  }

  if (preloadAfterMs !== null) setTimeout(() => void preload(), preloadAfterMs)

  return {
    kind: 'real',
    async show(): Promise<AdShowResult> {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return { completed: false, reason: 'offline' }
      // The ad loaded ahead, or a fresh load if that one failed or expired.
      if (!(await preload()) && !(await preload())) return { completed: false, reason: 'unavailable' }
      loaded = null
      const handles: PluginListenerHandle[] = []
      try {
        let rewarded = false
        const closed = new Promise<void>((done) => {
          void api.addListener('rewarded', () => {
            rewarded = true
          }).then((h) => handles.push(h))
          void api.addListener('dismissed', () => done()).then((h) => handles.push(h))
          void api.addListener('failedToShow', () => done()).then((h) => handles.push(h))
        })
        await Promise.race([api.showRewardVideoAd().then(() => (rewarded = true)), closed])
        // The reward can arrive just before the ad is closed: wait for the close.
        await closed
        return rewarded ? { completed: true } : { completed: false, reason: 'closed' }
      } catch {
        return { completed: false, reason: 'unavailable' }
      } finally {
        for (const h of handles) void h.remove()
        // The next one, ready for the next tap.
        void preload()
      }
    },
  }
}
