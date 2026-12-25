import { Link } from 'react-router'
import { useCareer } from '../../app/game/gameContext'
import { activeCoach, coachWeeksLeft } from '../../game-engine/coaches'
import { useI18n } from '../../i18n/i18n'
import { coachLabel, coachName, coachPortrait } from './coach'
import styles from './CoachLink.module.css'

/** The player's coach on the Training screen (coaches, 22 December 2026): opens the coaches. */
/** `compact`: the name only (in the coach's plan, where the role is the card's title). */
export function CoachLink({ compact = false }: { compact?: boolean }) {
  const { state } = useCareer()
  const { t } = useI18n()
  const coach = activeCoach(state)
  const portrait = coachPortrait(coach)
  const weeksLeft = coachWeeksLeft(state)
  const bonus = coach.attribute && coach.bonus > 0 ? t('coaches.bonus', { bonus: coach.bonus, attribute: t(`attr.${coach.attribute}`) }) : ''
  return (
    <Link to="/coach" className={styles.link} data-coach="coach">
      {portrait && <img className={styles.portrait} src={portrait} alt="" />}
      <span className={styles.text}>
        <strong>{compact ? coachName(t, coach) : coachLabel(t, coach)}</strong>
        {bonus && (
          <span className={styles.detail}>
            {bonus}
            {weeksLeft !== null && ` · ${t('coaches.nextPayment', { count: weeksLeft })}`}
          </span>
        )}
      </span>
    </Link>
  )
}
