import { useId } from 'react'
import { formatDelta, formatFatigueDelta } from '../../components/format'
import { SESSION_TYPES, type SessionType } from '../../domain/training/sessions'
import type { DayOutcome } from '../../game-engine/gameState'
import { useI18n } from '../../i18n/i18n'
import { SessionIcon } from './SessionIcon'
import styles from './SessionPicker.module.css'

interface SessionPickerProps {
  /** The group's accessible name, e.g. "Session for Monday". */
  label: string
  value: SessionType
  disabled?: boolean
  /** What each session would do on this day (the engine's figures). */
  effectsOf(session: SessionType): DayOutcome
  onPick(session: SessionType): void
}

/**
 * The visual session list (owner design, 23 December 2026): one row per session with its icon, name,
 * short description and effects (XP, Fitness, Fatigue, the attribute it trains); the chosen one is
 * highlighted. Native radio buttons, so keyboards and screen readers get a normal radio group.
 */
export function SessionPicker({ label, value, disabled, effectsOf, onPick }: SessionPickerProps) {
  const { t } = useI18n()
  const base = useId()
  return (
    <fieldset className={styles.picker} disabled={disabled}>
      <legend className={styles.srOnly}>{label}</legend>
      {SESSION_TYPES.map((id) => {
        const effects = effectsOf(id)
        const gain = effects.attributeGain
        const tone = (n: number, goodWhenUp: boolean) => (n === 0 ? styles.flat : n > 0 === goodWhenUp ? styles.good : styles.bad)
        return (
          <label key={id} className={`${styles.row} ${id === value ? styles.chosen : ''}`}>
            <input
              type="radio"
              className={styles.radio}
              name={label}
              value={id}
              checked={id === value}
              aria-labelledby={`${base}-${id}-name`}
              aria-describedby={`${base}-${id}-more ${base}-${id}-fx`}
              onChange={() => onPick(id)}
            />
            <span className={styles.icon} aria-hidden="true">
              <SessionIcon session={id} size={30} />
            </span>
            <span className={styles.text} id={`${base}-${id}-more`}>
              <span className={styles.name} id={`${base}-${id}-name`}>{t(`session.${id}`)}</span>
              <span className={styles.desc}>{t(`session.desc.${id}`)}</span>
              {gain && (
                <span className={styles.attr}>
                  {t(`attr.${gain.attribute}`)} {formatDelta(gain.amount)}
                </span>
              )}
            </span>
            <span className={styles.effects} id={`${base}-${id}-fx`}>
              <span className={`${styles.effect} ${tone(effects.xpGained, true)}`}>
                <span className={styles.effectLabel}>{t('stat.xp')}</span> {formatDelta(effects.xpGained)}
              </span>
              <span className={`${styles.effect} ${tone(effects.fitnessChange, true)}`}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M13 2 4 14h6l-1 8 9-12h-6z" />
                </svg>
                <span className={styles.srOnly}>{t('stat.fitness')}</span> {formatDelta(effects.fitnessChange)}
              </span>
              <span className={`${styles.effect} ${tone(effects.fatigueChange, false)}`}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 21s-7-4.5-9-9.5C1.6 8 3.8 4 7.5 4c2 0 3.5 1.2 4.5 2.6C13 5.2 14.5 4 16.5 4 20.2 4 22.4 8 21 11.5 19 16.5 12 21 12 21z" />
                </svg>
                <span className={styles.srOnly}>{t('stat.fatigue')}</span> {formatFatigueDelta(effects.fatigueChange)}
              </span>
            </span>
          </label>
        )
      })}
    </fieldset>
  )
}
