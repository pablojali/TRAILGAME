import { useEffect, useId, useRef, useState } from 'react'
import logoUrl from '../../../assets/ui/brand/logo-320.webp'
import button from '../../components/Button.module.css'
import type { AccountService } from '../../repositories/supabase/accountLinking'
import { useI18n } from '../../i18n/i18n'
import { SignInPanel } from '../settings/SignInPanel'
import { DEFAULT_COACH } from '../../domain/coaches/coaches'
import { coachLabel, coachPortrait } from '../coach/coach'
import { LanguageFlag } from './LanguageFlag'
import styles from './SetupIntro.module.css'

type Stage = 'choice' | 'sign-in' | 'coach'

interface SetupIntroProps {
  /** The account service; without one (local-only mode) there is nothing to sign in to. */
  service: AccountService | null
  onDone(): void
}

/**
 * Before the runner is created (owner request, 21 December 2026): a glass popup over the ranking's
 * background to sign in or play as a guest, then the coach says "let's create your runner". A
 * player who signs in to an account with a career gets it instead and never sees the creation.
 */
export function SetupIntro({ service, onDone }: SetupIntroProps) {
  const [stage, setStage] = useState<Stage>(service ? 'choice' : 'coach')
  const heading = useRef<HTMLHeadingElement>(null)
  const first = useRef(true)
  const titleId = useId()
  const { t } = useI18n()

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    heading.current?.focus()
  }, [stage])

  if (stage === 'coach') {
    // No career yet: the coach every career starts with (coaches.csv).
    const portrait = coachPortrait(DEFAULT_COACH)
    const speaker = coachLabel(t, DEFAULT_COACH)
    return (
      <div className={styles.coachStage}>
        <div className={styles.stage}>{portrait && <img className={styles.coach} src={portrait} alt={speaker} />}</div>
        <section className={styles.panel} aria-labelledby={titleId}>
          <p className={styles.speaker}>{speaker}</p>
          <h1 id={titleId} ref={heading} tabIndex={-1} className={styles.coachTitle}>
            {t('setup.coachTitle')}
          </h1>
          <p className={styles.text}>{t('setup.coachText')}</p>
          <button type="button" className={`${button.button} ${button.primary} ${styles.next}`} onClick={onDone}>
            {t('setup.coachNext')}
          </button>
        </section>
      </div>
    )
  }

  return (
    <div className={styles.center}>
      {stage === 'choice' && <LanguageFlag />}
      <section role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.popup}>
        <img className={styles.logo} src={logoUrl} alt="" width="72" height="72" />
        <h1 id={titleId} ref={heading} tabIndex={-1} className={styles.title}>
          {stage === 'choice' ? t('setup.choiceTitle') : t('setup.signIn')}
        </h1>
        {stage === 'choice' ? (
          <>
            <div className={styles.choices}>
              <button type="button" className={`${button.button} ${button.primary}`} onClick={() => setStage('sign-in')}>
                {t('setup.choiceSignIn')}
              </button>
              <button type="button" className={`${button.button} ${button.secondary}`} onClick={() => setStage('coach')}>
                {t('setup.choiceGuest')}
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Play Games tied to this new account: no career to load, so the creation goes on. */}
            <SignInPanel service={service!} initiallyOpen onLinked={() => setStage('coach')} />
            <button type="button" className={`${button.button} ${button.secondary}`} onClick={() => setStage('choice')}>
              {t('common.back')}
            </button>
          </>
        )}
      </section>
    </div>
  )
}
