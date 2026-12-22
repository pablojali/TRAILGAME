import { useI18n, type MessageKey } from '../../i18n/i18n'
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import button from '../../components/Button.module.css'
import { Card } from '../../components/Card'
import {
  MIN_PASSWORD_LENGTH,
  type AccountError,
  type AccountService,
  type AccountStatus,
  type LinkResult,
} from '../../repositories/supabase/accountLinking'
import { SignInPanel } from './SignInPanel'
import { usePlayGamesAvailable } from './usePlayGames'
import styles from './SettingsScreen.module.css'

const PROVIDER_NAMES: Record<string, string> = { email: 'Email', google: 'Google', apple: 'Apple', 'play-games': 'Play Games' }

type Message = { kind: 'success' | 'error'; text: string; error?: AccountError; detail?: string } | null

/**
 * Account (Phase 2B): shows whether the player is a guest (anonymous) or has a linked account, and
 * links an email or Google to the same account. Never required to play: the game, its local save
 * and the career are unchanged by anything here.
 */
export function AccountCard({ service }: { service: AccountService }) {
  const [status, setStatus] = useState<AccountStatus | null>(null)
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState<Message>(null)
  const [signInOpen, setSignInOpen] = useState(false)
  // In the Android app the account is Play Games (owner decision, 19 December 2026), not Google.
  const playGames = usePlayGamesAvailable(service)
  const { t } = useI18n()

  const show = useCallback((result: LinkResult, success: string) => {
    setStatus(result.status)
    setMessage(
      result.ok
        ? { kind: 'success', text: success }
        : { kind: 'error', text: t(`account.error.${result.error}` as MessageKey), error: result.error, detail: result.detail },
    )
  }, [t])

  // On opening: finish a Google link the player is coming back from, else read the account.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const returned = await service.completeRedirect()
      if (cancelled) return
      if (returned) {
        show(
          returned,
          returned.ok && returned.signedIn
            ? t('account.signedIn')
            : t('account.googleLinked'),
        )
      }
      else setStatus(await service.status())
    })()
    return () => {
      cancelled = true
    }
  }, [service, show, t])

  // The email may be confirmed in another tab or app: read the account again when coming back.
  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState === 'visible') void service.status().then(setStatus)
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [service])

  async function run(action: () => Promise<LinkResult>, success: string) {
    if (working) return
    setWorking(true)
    setMessage(null)
    try {
      show(await action(), success)
    } finally {
      setWorking(false)
    }
  }

  return (
    <Card title={t('account.title')}>
      {status === null && <p className={styles.muted}>{t('account.checking')}</p>}
      {status?.kind === 'unavailable' && (
        <>
          <p className={styles.muted}>{t('account.unavailable')}</p>
          <div className={styles.actions}>
            <button
              type="button"
              className={`${button.button} ${button.secondary}`}
              onClick={() => void service.status().then(setStatus)}
            >
              {t('account.tryAgain')}
            </button>
          </div>
        </>
      )}
      {(status?.kind === 'anonymous' || status?.kind === 'email-pending') && (
        <>
          <p>
            <strong>{t('account.guest')}</strong> <span className={styles.muted}>{t('account.guestText')}</span>
          </p>
          {status.kind === 'email-pending' && (
            <p className={styles.notice}>
              {t('account.checkInboxBefore')}
              <strong>{status.email}</strong>
              {t('account.checkInboxAfter')}
            </p>
          )}
          <EmailForm
            key={status.kind === 'email-pending' ? status.email : 'new'}
            label={status.kind === 'email-pending' ? t('account.anotherEmail') : t('account.email')}
            initial={status.kind === 'email-pending' ? status.email : ''}
            working={working}
            onSubmit={(email) =>
              run(() => service.linkEmail(email), t('account.emailSent'))
            }
          />
          <p className={styles.or}>{t('account.or')}</p>
          <div className={styles.actions}>
            {playGames ? (
              <PlayGamesButton working={working} onClick={() => run(() => service.signInWithPlayGames(true), t('account.playGamesLinked'))} />
            ) : (
              <button
                type="button"
                className={`${button.button} ${button.secondary}`}
                aria-disabled={working || undefined}
                onClick={() => run(() => service.startOAuthLink('google'), t('account.openingGoogle'))}
              >
                {t('account.linkGoogle')}
              </button>
            )}
          </div>
          <SignInPanel key={signInOpen ? 'open' : 'closed'} service={service} initiallyOpen={signInOpen} />
        </>
      )}
      {status?.kind === 'linked' && (
        <>
          <p>
            <strong>{t('account.linked')}</strong>{' '}
            <span className={styles.muted}>
              {[status.email, status.providers.map((p) => PROVIDER_NAMES[p] ?? p).join(', ')].filter(Boolean).join(' · ')}.
              {' '}
              {t('account.protected')}
            </span>
          </p>
          {playGames && !status.providers.includes('play-games') && (
            <div className={styles.actions}>
              <PlayGamesButton working={working} onClick={() => run(() => service.signInWithPlayGames(true), t('account.playGamesLinked'))} />
            </div>
          )}
          {status.email && status.providers.includes('email') && (
            <PasswordForm
              working={working}
              onSubmit={(password) =>
                run(() => service.setPassword(password), t('account.passwordSaved'))
              }
            />
          )}
        </>
      )}
      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={message.kind === 'error' ? styles.error : styles.success}>
          {message.text}
        </p>
      )}
      {message?.detail && <p className={styles.detail}>{message.detail}</p>}
      {/* The Google account or email belongs to another account: offer to sign in to it instead. */}
      {message?.error === 'identity-in-use' && (
        <div className={styles.actions}>
          <button
            type="button"
            className={`${button.button} ${button.primary}`}
            aria-disabled={working || undefined}
            onClick={() => run(() => service.startOAuthSignIn('google'), t('account.openingGoogle'))}
          >
            {t('account.signInInstead')}
          </button>
        </div>
      )}
      {status && status.kind !== 'unavailable' && <DeleteAccount service={service} />}
      {message?.error === 'email-in-use' && !signInOpen && (
        <div className={styles.actions}>
          <button type="button" className={`${button.button} ${button.primary}`} onClick={() => setSignInOpen(true)}>
            {t('account.signInInstead')}
          </button>
        </div>
      )}
    </Card>
  )
}

/**
 * Deleting the account for good (owner request, 19 December 2026; Google Play requires it): two
 * steps, the second spelling out what goes. The app then restarts as a new guest.
 */
function DeleteAccount({ service }: { service: AccountService }) {
  const [step, setStep] = useState<'closed' | 'confirm' | 'deleting' | 'failed'>('closed')
  const { t } = useI18n()

  async function remove() {
    if (step === 'deleting') return
    setStep('deleting')
    const { ok } = await service.deleteAccount()
    if (!ok) setStep('failed')
  }

  if (step === 'closed') {
    return (
      <div className={styles.actions}>
        <button type="button" className={`${button.button} ${button.secondary}`} onClick={() => setStep('confirm')}>
          {t('account.delete')}
        </button>
      </div>
    )
  }
  return (
    <section className={styles.form} aria-label={t('account.delete')}>
      <p className={styles.notice}>{t('account.deleteWarning')}</p>
      <div className={styles.actions}>
        <button type="button" className={`${button.button} ${button.danger}`} aria-disabled={step === 'deleting' || undefined} onClick={remove}>
          {step === 'deleting' ? t('account.deleting') : t('account.deleteConfirm')}
        </button>
        <button type="button" className={`${button.button} ${button.secondary}`} onClick={() => setStep('closed')}>
          {t('common.cancel')}
        </button>
      </div>
      {step === 'failed' && (
        <p role="alert" className={styles.error}>
          {t('account.deleteFailed')}
        </p>
      )}
    </section>
  )
}

export function PlayGamesButton({ working, onClick }: { working: boolean; onClick(): void }) {
  const { t } = useI18n()
  return (
    <button type="button" className={`${button.button} ${button.primary}`} aria-disabled={working || undefined} onClick={() => !working && onClick()}>
      {t('account.playGames')}
    </button>
  )
}

function EmailForm({
  label,
  initial,
  working,
  onSubmit,
}: {
  label: string
  initial: string
  working: boolean
  onSubmit(email: string): void
}) {
  const id = useId()
  const { t } = useI18n()
  const [email, setEmail] = useState(initial)
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!working) onSubmit(email)
  }
  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <div className={styles.row}>
        <input
          id={id}
          className={styles.input}
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <button type="submit" className={`${button.button} ${button.primary}`} aria-disabled={working || undefined}>
          {t('account.linkEmail')}
        </button>
      </div>
    </form>
  )
}

function PasswordForm({ working, onSubmit }: { working: boolean; onSubmit(password: string): void }) {
  const id = useId()
  const hintId = useId()
  const { t } = useI18n()
  const [password, setPassword] = useState('')
  function submit(event: FormEvent) {
    event.preventDefault()
    if (working) return
    onSubmit(password)
    // The password is not kept once it has been sent.
    setPassword('')
  }
  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <label htmlFor={id} className={styles.label}>
        {t('account.passwordOptional')}
      </label>
      <div className={styles.row}>
        <input
          id={id}
          className={styles.input}
          type="password"
          autoComplete="new-password"
          aria-describedby={hintId}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <button type="submit" className={`${button.button} ${button.primary}`} aria-disabled={working || undefined}>
          {t('account.setPassword')}
        </button>
      </div>
      <p id={hintId} className={styles.hint}>
        {t('account.passwordHint', { count: MIN_PASSWORD_LENGTH })}
      </p>
    </form>
  )
}
