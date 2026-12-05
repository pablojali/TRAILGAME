import { useState } from 'react'
import { useI18n } from '../../i18n/i18n'
import styles from './PositionBadge.module.css'

/**
 * The player's place, always in view on the side of the screen during a race (owner request,
 * 5 December 2026). Each time it changes, a green +n (places gained) or a red −n (places lost)
 * pops up next to it. `since` keeps one on show instead: the places gained or lost since the
 * previous aid station.
 */
export function PositionBadge({ position, field, since }: { position: number; field: number; since?: number }) {
  const { t } = useI18n()
  // The last change, kept from the previous renders; a new key replays the pop-up.
  const [last, setLast] = useState({ position, change: 0, key: 0 })
  if (position !== last.position) setLast({ position, change: last.position - position, key: last.key + 1 })
  const change = since ?? last.change
  const label = change > 0 ? t('raceRun.side.gained', { count: change }) : change < 0 ? t('raceRun.side.lost', { count: -change }) : ''
  return (
    <aside className={styles.badge} aria-label={t('raceRun.side.label')}>
      <span className={styles.caption}>{t('raceRun.side.label')}</span>
      <strong className={styles.position}>{position}</strong>
      <span className={styles.field}>/ {field}</span>
      {change !== 0 && (
        <span
          key={since === undefined ? last.key : 'since'}
          className={`${styles.change} ${change > 0 ? styles.up : styles.down} ${since === undefined ? styles.pop : ''}`}
          role="status"
          aria-label={label}
        >
          {change > 0 ? `+${change}` : `−${-change}`}
        </span>
      )}
    </aside>
  )
}
