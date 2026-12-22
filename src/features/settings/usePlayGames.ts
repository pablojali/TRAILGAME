import { useEffect, useState } from 'react'
import { getAccountService, type AccountService } from '../../repositories/supabase/accountLinking'

/** Whether this app offers Play Games (the Android app with Play Games set up); false until known. */
export function usePlayGamesAvailable(service: AccountService | null): boolean {
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    let cancelled = false
    void service?.playGamesAvailable().then((value) => {
      if (!cancelled) setAvailable(value)
    })
    return () => {
      cancelled = true
    }
  }, [service])
  return available
}

let autoStarted = false

/**
 * Play Games signs the player in by itself when the Android app opens (owner decision, 19 December
 * 2026; back on 22 December 2026, as signing in from a tap alone did not work): once per opening, the
 * game asks for the player Play Games signed in (no window of its own), and ties them to this
 * account, or moves this device to the account that already holds the player (a new phone: the
 * career comes back). Nothing happens in the browser or when Play Games is signed out.
 */
export function usePlayGamesAutoSignIn(service: AccountService | null = getAccountService()) {
  useEffect(() => {
    if (!service || autoStarted) return
    autoStarted = true
    void (async () => {
      if (await service.playGamesAvailable()) await service.signInWithPlayGames(false)
    })()
  }, [service])
}
