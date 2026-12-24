import { useCallback, useEffect, useState } from 'react'
import { studioRpc } from './majorClient'

interface WindowState {
  founderOpen: boolean
  founders: number
  supporters: number
  rewardFreedom: number
  accounts: number
}

/**
 * Account statuses (owner request, 24 December 2026): how many players are Trail Founders and
 * Trail Supporters, and the founder window. While it is open every new account is a Trail Founder;
 * close it when the game launches. Closing it changes nobody who already is one.
 */
export function FounderWindow() {
  const [state, setState] = useState<WindowState | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error: failed } = await studioRpc<WindowState>('studio_founder_window')
    setError(failed)
    if (data) setState(data)
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  async function setOpen(open: boolean) {
    const question = open
      ? 'Open the founder window again? New accounts will be Trail Founders.'
      : 'Close the founder window? From now on new accounts are Regular players. Existing Trail Founders stay so.'
    if (!window.confirm(question)) return
    setBusy(true)
    const { data, error: failed } = await studioRpc<WindowState>('studio_set_founder_window', { p_open: open })
    setBusy(false)
    setError(failed)
    if (data) setState(data)
  }

  return (
    <section className="box">
      <h2>Account statuses</h2>
      <p className="hint">
        Trail Founder: accounts created while the founder window is open (the beta), free and for good. Trail Supporter: bought in the app. Close
        the window when the game launches.
      </p>
      {error && <p className="error">{error}</p>}
      {state && (
        <>
          <div className="stats two">
            <div className="stat">
              <span className="statLabel">Trail Founders</span>
              <strong>{state.founders}</strong>
              <small>of {state.accounts} accounts</small>
            </div>
            <div className="stat">
              <span className="statLabel">Trail Supporters</span>
              <strong>{state.supporters}</strong>
              <small>{state.rewardFreedom} more with Reward Freedom only</small>
            </div>
          </div>
          <p>
            Founder window: <strong>{state.founderOpen ? 'open, new accounts are Trail Founders' : 'closed, new accounts are Regular players'}</strong>{' '}
            <button type="button" className="ghost" disabled={busy} onClick={() => void setOpen(!state.founderOpen)}>
              {state.founderOpen ? 'Close the window' : 'Open it again'}
            </button>
          </p>
        </>
      )}
    </section>
  )
}
