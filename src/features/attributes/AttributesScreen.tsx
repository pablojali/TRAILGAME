import { useI18n, type MessageKey } from '../../i18n/i18n'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { useCareer } from '../../app/game/gameContext'
import button from '../../components/Button.module.css'
import { Meter } from '../../components/Card'
import { Screen } from '../../components/Screen'
import { ATTRIBUTE_IDS, ATTRIBUTE_SCALE, type AttributeId } from '../../domain/athlete/athlete'
import { ATTRIBUTE_POINTS_PER_LEVEL } from '../../domain/athlete/levels'
import { PROFILES } from '../../domain/athlete/profiles'
import { getRestFatigueDelta, RECOVERY_BONUS_FATIGUE, RECOVERY_BONUS_STEP } from '../../domain/training/recovery'
import { formatStat, formatFatigueDelta } from '../../components/format'
import { getUnspentAttributePoints, type AllocationError } from '../../game-engine/attributes'
import type { ServerError } from '../../repositories/supabase/careerOpsClient'
import styles from './AttributesScreen.module.css'

const ERRORS: Record<AllocationError | ServerError, MessageKey> = {
  offline: 'attributes.error.offline',
  'server-error': 'attributes.error.server-error',
  'no-points': 'attributes.error.no-points',
  'unknown-attribute': 'attributes.error.unknown-attribute',
  'stale-request': 'attributes.error.stale-request',
}

/**
 * Spending attribute points (tester report, 25 December 2026): the +1 buttons plan the points, a
 * −1 takes a planned point back, and nothing is spent until Confirm (spent points are not given
 * back). Each confirmed point is then server-decided, one by one.
 */
export function AttributesScreen() {
  const { state, allocateAttributePoint } = useCareer()
  const { athlete } = state
  const unspent = getUnspentAttributePoints(athlete)
  const [planned, setPlanned] = useState<Partial<Record<AttributeId, number>>>({})
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [message, setMessage] = useState('')
  const startRecovery = PROFILES[athlete.profile].attributes.recovery
  const { t } = useI18n()
  const plannedTotal = ATTRIBUTE_IDS.reduce((sum, id) => sum + (planned[id] ?? 0), 0)
  const left = unspent - plannedTotal

  function plan(attribute: AttributeId, delta: 1 | -1) {
    if (busyRef.current) return
    if (delta === 1 && left <= 0) {
      setMessage(t(ERRORS['no-points']))
      return
    }
    const next = (planned[attribute] ?? 0) + delta
    if (next < 0) return
    setMessage('')
    setPlanned({ ...planned, [attribute]: next })
  }

  async function confirm() {
    if (busyRef.current || plannedTotal === 0) return
    busyRef.current = true
    setBusy(true)
    setMessage('')
    let spent = athlete.spentAttributePoints
    const remaining = { ...planned }
    for (const id of ATTRIBUTE_IDS) {
      while ((remaining[id] ?? 0) > 0) {
        const error = await allocateAttributePoint(id, spent)
        if (error) {
          setPlanned(remaining)
          setMessage(t(ERRORS[error]))
          busyRef.current = false
          setBusy(false)
          return
        }
        spent += 1
        remaining[id] = (remaining[id] ?? 0) - 1
      }
    }
    setPlanned({})
    setMessage(t('attributes.confirmed', { points: t('common.points', { count: unspent - plannedTotal }) }))
    busyRef.current = false
    setBusy(false)
  }

  return (
    <Screen
      eyebrow={t('attributes.eyebrow')}
      title={t('attributes.title')}
      description={t('attributes.description', { count: ATTRIBUTE_POINTS_PER_LEVEL })}
      aside={
        <p className={styles.summary}>
          <span className={styles.points}>{left}</span>
          <span>{t('attributes.toSpend', { count: left })}</span>
        </p>
      }
    >
      <section className={styles.panel} aria-label={t('attributes.current')}>
        <ul className={styles.list}>
          {ATTRIBUTE_IDS.map((id) => {
            const label = t(`attr.${id}`)
            const extra = planned[id] ?? 0
            const value = athlete.attributes[id] + extra
            const disabled = left <= 0 || busy
            return (
              <li key={id} className={styles.row}>
                <div className={styles.rowText}>
                  <span className={styles.label}>{label}</span>
                  <span className={`${styles.value} ${extra ? styles.planned : ''}`}>{formatStat(value)}</span>
                </div>
                <Meter
                  label={label}
                  // The bar is full at 100; attributes have no upper limit (owner decision).
                  value={Math.min(value, ATTRIBUTE_SCALE)}
                  min={0}
                  max={ATTRIBUTE_SCALE}
                  valueText={formatStat(value)}
                />
                <div className={styles.buttons}>
                  {extra > 0 && (
                    <button
                      type="button"
                      className={`${button.button} ${button.secondary} ${styles.add}`}
                      aria-label={t('attributes.remove', { attribute: label })}
                      aria-disabled={busy || undefined}
                      onClick={() => plan(id, -1)}
                    >
                      −1
                    </button>
                  )}
                  <button
                    type="button"
                    className={`${button.button} ${button.secondary} ${styles.add}`}
                    aria-label={t('attributes.add', { attribute: label })}
                    aria-disabled={disabled}
                    onClick={() => plan(id, 1)}
                  >
                    +1
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
        {plannedTotal > 0 && (
          <div className={styles.confirmRow}>
            <button type="button" className={`${button.button} ${button.primary}`} aria-disabled={busy || undefined} onClick={() => void confirm()}>
              {t('attributes.confirm', { count: plannedTotal })}
            </button>
            <button type="button" className={`${button.button} ${button.secondary}`} aria-disabled={busy || undefined} onClick={() => !busyRef.current && setPlanned({})}>
              {t('attributes.undo')}
            </button>
          </div>
        )}
        <p role="status" className={styles.muted}>
          {message}
        </p>
        <p className={styles.muted}>
          {t('attributes.recovery', {
            step: RECOVERY_BONUS_STEP,
            start: startRecovery,
            bonus: RECOVERY_BONUS_FATIGUE,
            delta: formatFatigueDelta(getRestFatigueDelta(athlete)),
          })}
        </p>
      </section>

      <Link to="/" className={`${button.button} ${button.secondary} ${styles.back}`}>
        {t('attributes.back')}
      </Link>
    </Screen>
  )
}
