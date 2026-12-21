import { useEffect, useState } from 'react'
import type { AccountService } from '../../repositories/supabase/accountLinking'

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
