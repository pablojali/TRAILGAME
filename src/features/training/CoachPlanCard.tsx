import { useRef, useState } from 'react'
import { useCareer } from '../../app/game/gameContext'
import button from '../../components/Button.module.css'
import { activeCoach } from '../../game-engine/coaches'
import { coachWeekOptions, projectWeekEnd, type CoachReason, type WeekStrategy } from '../../game-engine/coachPlan'
import { formatDelta, formatFatigue, formatFatigueDelta, formatStat } from '../../components/format'
import type { ExecutionResult } from '../../game-engine/training'
import { getRaceWeek, getScheduledEntry, RACE_DAY_INDEX } from '../../game-engine/raceSchedule'
import { useI18n, type Translate } from '../../i18n/i18n'
import { weekdayShortKey } from '../../i18n/labels'
import { coachPortrait } from '../coach/coach'
import { SessionIcon } from './SessionIcon'
import styles from './CoachPlanCard.module.css'

/** Pause between two days of Accept and run. */
const DAY_PAUSE_MS = 600

function reasonText(t: Translate, reason: CoachReason): string {
  switch (reason.id) {
    case 'fatigue-high':
    case 'fatigue-low':
    case 'sunday-fatigue':
      return t(`coachPlan.reason.${reason.id}`, { fatigue: reason.fatigue })
    case 'hard-race':
      return t('coachPlan.reason.hard-race', { race: reason.race })
    case 'specialty':
      return t('coachPlan.reason.specialty', { attribute: t(`attr.${reason.attribute}`) })
    case 'race-profile':
      return t(`coachPlan.reason.${reason.profile}`)
    default:
      return t(`coachPlan.reason.${reason.id}`)
  }
}

/**
 * The coach's weekly plan on the Training screen (owner brief, 25 December 2026): three plans,
 * the advised one marked, the week drawn, Accept. Any day can still be changed by hand.
 */
export function CoachPlanCard() {
  const { state, acceptCoachPlan, executeDay, lastExecution } = useCareer()
  const { t } = useI18n()
  const options = coachWeekOptions(state)
  const advised = options.find((option) => option.recommended)!
  const [picked, setPicked] = useState<WeekStrategy | null>(null)
  const [open, setOpen] = useState(false)
  const [running, setRunning] = useState(false)
  // Each day run by Accept and run, shown as it happens (owner request, 25 December 2026).
  const [log, setLog] = useState<ExecutionResult[] | null>(null)
  const latest = useRef(lastExecution)
  latest.current = lastExecution
  const option = options.find((o) => o.strategy === (picked ?? advised.strategy))!
  const days = state.week.days
  if (log) {
    return (
      <section className={styles.card} aria-label={t('coachPlan.title')}>
        <strong>{t(running ? 'coachPlan.running' : 'coachPlan.ran')}</strong>
        <ol className={styles.log}>
          {log.map((day) => (
            <li key={`${day.executed.week}-${day.executed.dayIndex}`}>
              <span>{t(weekdayShortKey(day.executed.dayIndex + 1))}</span>
              <SessionIcon session={day.executed.session} size={16} />
              <span>
                {day.outcome.injured
                  ? t('coachPlan.injured')
                  : `${t('stat.xp')} ${formatDelta(day.outcome.xpGained)} · ${t('stat.fitness')} ${formatDelta(day.outcome.fitnessChange)} · ${t('stat.fatigue')} ${formatFatigueDelta(day.outcome.fatigueChange)}`}
              </span>
            </li>
          ))}
        </ol>
        {!running && (
          <>
            <p className={styles.end}>
              {t('coachPlan.final', { fitness: formatStat(state.athlete.fitness), fatigue: formatFatigue(state.athlete.fatigue) })}
            </p>
            <button type="button" className={`${button.button} ${button.secondary}`} onClick={() => setLog(null)}>
              {t('coachPlan.close')}
            </button>
          </>
        )}
      </section>
    )
  }

  // Nothing left to plan (Saturday done, or only the race).
  if (options.every((o) => o.sessions.every((s) => s === null))) return null

  const matches = (o: typeof option) => o.sessions.every((s, i) => s === null || s === days[i]!.session)
  const accepted = options.find((o) => o.strategy === state.week.coachPlan && matches(o))
  const coach = activeCoach(state)
  const portrait = coachPortrait(coach)
  const raceSunday = getScheduledEntry(state) !== undefined && getRaceWeek(state) === state.week.number

  const end = projectWeekEnd(state, option)
  const accept = () => {
    acceptCoachPlan(option)
    setOpen(false)
    setPicked(null)
  }

  if (accepted && !open && !running) {
    return (
      <div className={styles.done}>
        <span>{t('coachPlan.accepted', { plan: t(`coachPlan.${accepted.strategy}`) })}</span>
        <button type="button" className={styles.link} onClick={() => setOpen(true)}>
          {t('coachPlan.change')}
        </button>
      </div>
    )
  }

  return (
    <section className={styles.card} aria-label={t('coachPlan.title')}>
      <header className={styles.header}>
        {portrait && <img className={styles.portrait} src={portrait} alt="" />}
        <strong>{t('coachPlan.title')}</strong>
      </header>
      <div className={styles.options} role="radiogroup">
        {options.map((o) => (
          <button
            key={o.strategy}
            type="button"
            role="radio"
            aria-checked={o.strategy === option.strategy}
            className={`${styles.option} ${o.strategy === option.strategy ? styles.picked : ''}`}
            onClick={() => setPicked(o.strategy)}
          >
            {t(`coachPlan.${o.strategy}`)}
            {o.recommended && <span className={styles.star} aria-label={t('coachPlan.recommended')}>★</span>}
          </button>
        ))}
      </div>
      <ol className={styles.week}>
        {option.sessions.map((session, index) => {
          const shown = session ?? (index === RACE_DAY_INDEX && raceSunday ? 'race' : days[index]!.session)
          return (
            <li key={index} className={session ? '' : styles.fixed}>
              <span>{t(weekdayShortKey(index + 1))}</span>
              <SessionIcon session={shown} size={18} />
            </li>
          )
        })}
      </ol>
      <p className={styles.reasons}>{option.reasons.map((r) => reasonText(t, r)).join(' · ')}</p>
      <p className={styles.end}>
        {t(raceSunday ? 'coachPlan.endRace' : 'coachPlan.end', { fitness: formatStat(end.fitness), fatigue: formatFatigue(end.fatigue) })}
      </p>
      <div className={styles.actions}>
        <button type="button" className={`${button.button} ${button.secondary}`} disabled={running} onClick={accept}>
          {t('coachPlan.accept')}
        </button>
        <button
          type="button"
          className={`${button.button} ${button.primary}`}
          disabled={running}
          onClick={async () => {
            accept()
            setRunning(true)
            // Every day left, one by one (the server confirms each); stops before a race Sunday.
            const { number, currentDayIndex } = state.week
            const last = raceSunday ? RACE_DAY_INDEX - 1 : RACE_DAY_INDEX
            const done: ExecutionResult[] = []
            setLog(done)
            for (let dayIndex = currentDayIndex; dayIndex <= last; dayIndex++) {
              if (await executeDay({ week: number, dayIndex })) break
              // A short pause, so the week is seen moving day by day.
              await new Promise((resolve) => window.setTimeout(resolve, DAY_PAUSE_MS))
              const result = latest.current
              if (result && result.executed.week === number && result.executed.dayIndex === dayIndex) {
                done.push(result)
                setLog([...done])
              }
            }
            setRunning(false)
          }}
        >
          {t('coachPlan.run')}
        </button>
      </div>
    </section>
  )
}
