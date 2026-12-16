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

/**
 * Real rewarded ads through AdMob (Android app). Completed only when AdMob reports the reward was
 * earned; closing the ad early, no ad to show or no connection gives nothing.
 */
export function admobAdProvider(): RewardedAdProvider {
  let ready: Promise<void> | null = null
  return {
    kind: 'real',
    async show(): Promise<AdShowResult> {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return { completed: false, reason: 'offline' }
      const handles: PluginListenerHandle[] = []
      try {
        ready ??= AdMob.initialize({ initializeForTesting: TESTING })
        await ready
        await AdMob.prepareRewardVideoAd({ adId: ADMOB_REWARDED_UNIT, isTesting: TESTING })
        let rewarded = false
        const closed = new Promise<void>((done) => {
          void AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
            rewarded = true
          }).then((h) => handles.push(h))
          void AdMob.addListener(RewardAdPluginEvents.Dismissed, () => done()).then((h) => handles.push(h))
          void AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => done()).then((h) => handles.push(h))
        })
        await Promise.race([AdMob.showRewardVideoAd().then(() => (rewarded = true)), closed])
        // The reward can arrive just before the ad is closed: wait for the close.
        await closed
        return rewarded ? { completed: true } : { completed: false, reason: 'closed' }
      } catch {
        ready = null
        return { completed: false, reason: 'unavailable' }
      } finally {
        for (const h of handles) void h.remove()
      }
    },
  }
}
