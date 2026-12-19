import { Capacitor, registerPlugin } from '@capacitor/core'
import type { PlayGamesBridge } from './accountLinking'

interface PlayGamesPlugin {
  available(): Promise<{ available: boolean }>
  signIn(options: { interactive: boolean }): Promise<{ code: string }>
}

const PlayGames = registerPlugin<PlayGamesPlugin>('PlayGames')

/**
 * The Android app's Play Games (android/.../PlayGamesPlugin.java); null in the browser and in an
 * app from before Play Games (its shell has no such plugin).
 */
export function playGamesBridge(): PlayGamesBridge | null {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android' || !Capacitor.isPluginAvailable('PlayGames')) return null
  return {
    available: async () => (await PlayGames.available()).available,
    code: async (interactive) => (await PlayGames.signIn({ interactive })).code,
  }
}
