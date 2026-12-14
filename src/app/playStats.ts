import { useEffect, useSyncExternalStore } from 'react'
import { getAnalyticsService, type AnalyticsPlatform, type AnalyticsService } from '../repositories/supabase/analyticsClient'

/**
 * Play statistics (owner request, 14 December 2026): while the game is open, it tells the server
 * about this session about once a minute: its random id, the platform, the build and the active
 * seconds. A second counts as active when the game is shown and the player tapped, clicked or typed
 * in the last 3 minutes. Never sent from the dev server, automated browsers, or when the player
 * turned it off in Settings (kept on this device).
 */
export const STATS_KEY = 'trailgame.shareStats'
const SEND_MS = 60 * 1000
const TICK_MS = 5 * 1000
/** Idle time after the last input that still counts as playing. */
export const IDLE_MS = 3 * 60 * 1000

const listeners = new Set<() => void>()

export function sharingStats(): boolean {
  try {
    return localStorage.getItem(STATS_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setSharingStats(on: boolean): void {
  try {
    if (on) localStorage.removeItem(STATS_KEY)
    else localStorage.setItem(STATS_KEY, 'off')
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
  listeners.forEach((listener) => listener())
}

/** The player's choice, kept in step with Settings. */
export function useSharingStats(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    sharingStats,
    () => true,
  )
}

/** android inside the app (Capacitor's bridge, or Android's WebView mark), else web. */
export function currentPlatform(): AnalyticsPlatform {
  const capacitor = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  if (capacitor?.isNativePlatform?.()) return 'android'
  return /Android.*; wv\)/.test(navigator.userAgent) ? 'android' : 'web'
}

function newSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // Older WebViews: a version-4 UUID from Math.random.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

/** Whether this build and browser may send at all. */
export function statsAllowed(): boolean {
  if (import.meta.env.DEV || import.meta.env.MODE === 'test') return false
  return !(typeof navigator !== 'undefined' && navigator.webdriver)
}

/** Sends the session while `active` (the player is in the game) and sharing is on. */
export function usePlayStats(active: boolean, service: AnalyticsService | null = getAnalyticsService(), allowed = statsAllowed()): void {
  const sharing = useSharingStats()
  useEffect(() => {
    if (!active || !sharing || !service || !allowed) return
    const session = newSessionId()
    const platform = currentPlatform()
    let activeMs = 0
    let lastInput = Date.now()
    let lastTick = Date.now()
    let stopped = false

    const send = () => {
      if (stopped) return
      void service.track(session, activeMs / 1000, platform, __APP_BUILD__).then((answer) => {
        if (answer === false) stop()
      })
    }
    const input = () => {
      lastInput = Date.now()
    }
    const tick = () => {
      const now = Date.now()
      if (document.visibilityState === 'visible' && now - lastInput < IDLE_MS) activeMs += now - lastTick
      lastTick = now
    }
    const visibility = () => {
      tick()
      if (document.visibilityState === 'hidden') send()
    }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    events.forEach((name) => window.addEventListener(name, input, { passive: true }))
    document.addEventListener('visibilitychange', visibility)
    const ticker = window.setInterval(tick, TICK_MS)
    const sender = window.setInterval(() => {
      tick()
      if (document.visibilityState === 'visible') send()
    }, SEND_MS)
    send()

    function stop() {
      if (stopped) return
      stopped = true
      events.forEach((name) => window.removeEventListener(name, input))
      document.removeEventListener('visibilitychange', visibility)
      window.clearInterval(ticker)
      window.clearInterval(sender)
    }
    return () => {
      tick()
      send()
      stop()
    }
  }, [active, sharing, service, allowed])
}
