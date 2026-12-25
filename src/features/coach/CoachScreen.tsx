import { useState } from 'react'
import { useCareer } from '../../app/game/gameContext'
import button from '../../components/Button.module.css'
import { Coins } from '../../components/Coins'
import { Screen } from '../../components/Screen'
import { COACH_PERIOD_WEEKS, COACHES, getCoach, type Coach } from '../../domain/coaches/coaches'
import { activeCoach, coachWeeksLeft, type HireCoachError } from '../../game-engine/coaches'
import { useI18n, type MessageKey } from '../../i18n/i18n'
import type { ServerError } from '../../repositories/supabase/careerOpsClient'
import { coachName, coachPortrait } from './coach'
import styles from './CoachScreen.module.css'

const ERRORS: Record<HireCoachError | ServerError, MessageKey> = {
  'unknown-coach': 'coaches.error.unknown',
  'already-hired': 'coaches.error.already',
  'salary-changed': 'coaches.error.salaryChanged',
  'insufficient-coins': 'coaches.error.coins',
  offline: 'coaches.error.offline',
  'server-error': 'coaches.error.server',
}

/**
 * Coaches (owner decision, 22 December 2026): the six coaches, the player's own first. A paid coach
 * costs coins every 4 training weeks and helps one attribute in races only.
 */
export function CoachScreen() {
  const { state, hireCoach } = useCareer()
  const { t } = useI18n()
  const current = activeCoach(state)
  const weeksLeft = coachWeeksLeft(state)
  const left = state.coachHire?.left && getCoach(state.coachHire.left.id)
  const [working, setWorking] = useState<string | null>(null)
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)

  async function hire(coach: Coach) {
    if (working) return
    setWorking(coach.id)
    setMessage(null)
    const error = await hireCoach(coach.id, coach.salary)
    setWorking(null)
    setMessage(error ? { kind: 'error', text: t(ERRORS[error]) } : { kind: 'success', text: t('coaches.hired', { name: coachName(t, coach) }) })
  }

  // Free coaches have no bonus: nothing is shown (owner request, 22 December 2026).
  const bonusText = (coach: Coach) => (coach.attribute && coach.bonus > 0 ? t('coaches.bonus', { bonus: coach.bonus, attribute: t(`attr.${coach.attribute}`) }) : null)

  return (
    <Screen
      back="/training"
      eyebrow={t('coaches.eyebrow')}
      title={t('coaches.title')}
      description={t('coaches.description', { weeks: COACH_PERIOD_WEEKS })}
    >
      {left && <p className={styles.notice}>{t('coaches.left', { name: coachName(t, left) })}</p>}
      <ul className={styles.list} aria-label={t('coaches.title')}>
        {[current, ...COACHES.filter((c) => c.id !== current.id)].map((coach) => {
          const active = coach.id === current.id
          const portrait = coachPortrait(coach)
          const name = coachName(t, coach)
          const affordable = coach.salary <= state.coins
          return (
            <li key={coach.id} className={`${styles.card} ${active ? styles.active : ''}`} aria-current={active ? 'true' : undefined}>
              {portrait && <img className={styles.portrait} src={portrait} alt="" />}
              <div className={styles.body}>
                <p className={styles.level}>{t(`coaches.level.${Math.min(coach.level, 2)}` as MessageKey)}</p>
                <h2 className={styles.name}>{name}</h2>
                {bonusText(coach) && <p className={styles.bonus}>{bonusText(coach)}</p>}
                <p className={styles.salary}>
                  {coach.salary > 0 ? (
                    <>
                      <Coins amount={coach.salary} /> {t('coaches.perWeeks', { weeks: COACH_PERIOD_WEEKS })}
                    </>
                  ) : (
                    t('coaches.free')
                  )}
                </p>
                {active ? (
                  <p className={styles.status}>
                    {t('coaches.current')}
                    {weeksLeft !== null && ` · ${t('coaches.nextPayment', { count: weeksLeft })}`}
                  </p>
                ) : (
                  <button
                    type="button"
                    className={`${button.button} ${coach.salary > 0 ? button.primary : button.secondary} ${styles.hire}`}
                    aria-disabled={!affordable || working !== null}
                    onClick={() => (affordable ? void hire(coach) : setMessage({ kind: 'error', text: t('coaches.error.coins') }))}
                  >
                    {working === coach.id ? t('coaches.hiring') : coach.salary > 0 ? t('coaches.hire', { name }) : t('coaches.choose', { name })}
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={message.kind === 'error' ? styles.error : styles.success}>
          {message.text}
        </p>
      )}
    </Screen>
  )
}
