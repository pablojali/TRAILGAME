import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { useEffect, useState } from 'react'

/**
 * Updating the Android app (owner request, 15 December 2026). Pictures, prices, texts and code reach
 * the app by themselves: it loads the game from the server every time it opens. Only a change to the
 * app itself (native code, permissions, capacitor.config.ts) needs a new APK. Then raise this number
 * together with AppUpdatePlugin.SHELL (android/), and the apps still on an older one show an Update
 * button at the start.
 */
export const REQUIRED_ANDROID_SHELL = 6

/** The APK, as android.yml publishes it. */
export const APK_URL = 'https://trailmanager-descargas.pages.dev/trail-manager.apk'

interface AppUpdatePlugin {
  /** store: 'direct' (the testers' APK, updates itself) or 'play' (Google Play updates it); absent in older testers' apps. */
  info(): Promise<{ shell: number; store?: 'direct' | 'play' }>
  /** 'unavailable': the Play app, with no newer version on Google Play yet. */
  install(options: { url: string }): Promise<{ status: 'installing' | 'permission' | 'unavailable' }>
  addListener(event: 'progress', listener: (progress: { percent: number }) => void): Promise<PluginListenerHandle>
}

export const AppUpdate = registerPlugin<AppUpdatePlugin>('AppUpdate')

/**
 * ok: the browser, or an app new enough. outdated: an app that can update itself. legacy: an app
 * from before in-app updates, which downloads the APK in the browser once.
 */
export type ShellStatus = 'checking' | 'ok' | 'outdated' | 'legacy'

export async function checkShell(timeoutMs = 4000): Promise<Exclude<ShellStatus, 'checking'>> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return 'ok'
  // The app itself is asked (owner report, 16 December 2026): a shell that answers can update
  // itself; only one that cannot answer at all is from before in-app updates.
  try {
    const { shell } = await Promise.race([
      AppUpdate.info(),
      new Promise<never>((_, fail) => setTimeout(() => fail(new Error('no answer')), timeoutMs)),
    ])
    return shell >= REQUIRED_ANDROID_SHELL ? 'ok' : 'outdated'
  } catch {
    return 'legacy'
  }
}

export function useShellStatus(): ShellStatus {
  const [status, setStatus] = useState<ShellStatus>(() => (Capacitor.isNativePlatform() ? 'checking' : 'ok'))
  useEffect(() => {
    if (status !== 'checking') return
    let live = true
    void checkShell().then((next) => live && setStatus(next))
    return () => {
      live = false
    }
  }, [status])
  return status
}
