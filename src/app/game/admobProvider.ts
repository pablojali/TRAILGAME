import { AdMob, AdmobConsentStatus, RewardAdPluginEvents } from '@capacitor-community/admob'
import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import { AppUpdate } from '../appUpdate'
import type { AdShowResult, RewardedAdProvider } from './ads'

/**
 * The owner's AdMob rewarded-ad unit (23 December 2026). Its app id is in
 * android/app/src/main/AndroidManifest.xml, from shell 10. An app on an older shell still carries
 * Google's sample app id, which only works with Google's sample unit (test ads), so those keep it.
 */
export const ADMOB_REWARDED_UNIT = 'ca-app-pub-2549809014980372/7686044473'
/** Google's sample rewarded unit: test ads only. */
export const ADMOB_TEST_UNIT = 'ca-app-pub-3940256099942544/5224354917'
/** The first shell whose manifest carries the owner's AdMob app id. */
export const ADMOB_REAL_SHELL = 10

/** True inside the Android app when it carries AdMob (shell 3 or later). */
export function admobAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('AdMob')
}

/** The app's shell, or 0 when it cannot say. */
async function appShell(): Promise<number> {
  try {
    return (await AppUpdate.info()).shell
  } catch {
    return 0
  }
}

/** AdMob drops a loaded ad after an hour; one older than this is loaded again before showing. */
const AD_FRESH_MS = 50 * 60 * 1000
/** The first ad is loaded a little after the app opens, so it does not slow the start. */
const FIRST_LOAD_DELAY_MS = 4000

/** What the provider talks to: the AdMob plugin, replaceable in tests. */
export interface AdmobApi {
  /** The app's shell version (AppUpdatePlugin.SHELL). */
  shell(): Promise<number>
  /**
   * Google's consent (UMP, required in the EU/UK): asks once where needed, and says whether ads may
   * be requested. ask: false only checks, without showing the form.
   */
  consent(ask: boolean): Promise<boolean>
  initialize(options: { initializeForTesting: boolean }): Promise<void>
  prepareRewardVideoAd(options: { adId: string; isTesting: boolean }): Promise<unknown>
  showRewardVideoAd(): Promise<unknown>
  addListener(event: 'rewarded' | 'dismissed' | 'failedToShow', listener: () => void): Promise<PluginListenerHandle>
}

const pluginApi: AdmobApi = {
  shell: appShell,
  async consent(ask) {
    let info = await AdMob.requestConsentInfo()
    if (ask && info.status === AdmobConsentStatus.REQUIRED && info.isConsentFormAvailable) info = await AdMob.showConsentForm()
    return info.canRequestAds
  },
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
  /** The unit for this app: the owner's from shell 10, Google's test unit before. */
  let ready: Promise<{ unit: string; testing: boolean }> | null = null
  /** The ad being loaded or loaded, and when its load started. */
  let loaded: { promise: Promise<boolean>; at: number } | null = null

  const init = () =>
    (ready ??= api
      .shell()
      .then(async (shell) => {
        const testing = shell < ADMOB_REAL_SHELL
        await api.initialize({ initializeForTesting: testing })
        return { unit: testing ? ADMOB_TEST_UNIT : ADMOB_REWARDED_UNIT, testing }
      })
      .catch((error: unknown) => {
        ready = null
        throw error
      }))

  /**
   * Loads the next ad unless one is loading or loaded and still fresh. True when it loaded. Ahead of
   * a tap (ask: false) nothing is loaded while the player still has to answer Google's consent
   * question: the question is only shown when they ask for a video.
   */
  function preload(ask = false): Promise<boolean> {
    if (loaded && now() - loaded.at < AD_FRESH_MS) return loaded.promise
    const promise = init()
      .then(async (setup) => {
        if (!setup.testing && !(await api.consent(ask))) throw new Error('no consent')
        await api.prepareRewardVideoAd({ adId: setup.unit, isTesting: setup.testing })
      })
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
      if (!(await preload(true)) && !(await preload(true))) return { completed: false, reason: 'unavailable' }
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

/**
 * Google requires a way to change the ad consent where it applies (EU/UK): Settings shows "Ad
 * privacy" then. True when the app should offer it.
 */
export async function adPrivacyOptionsNeeded(): Promise<boolean> {
  if (!admobAvailable() || (await appShell()) < ADMOB_REAL_SHELL) return false
  try {
    const info = await AdMob.requestConsentInfo()
    return String(info.privacyOptionsRequirementStatus) === 'REQUIRED'
  } catch {
    return false
  }
}

/** Opens Google's ad privacy form. */
export async function showAdPrivacyOptions(): Promise<void> {
  await AdMob.showPrivacyOptionsForm()
}
