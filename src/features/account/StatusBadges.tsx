import type { StatusId } from './accountStatus'
import { useI18n } from '../../i18n/i18n'
import styles from './StatusBadges.module.css'

const KEYS = { regular: 'status.regular', founder: 'status.founder', supporter: 'status.supporter' } as const

/** The status badges, as small pills. `hideRegular`: nothing for a Regular player (another runner's card). */
export function StatusBadges({ statuses, hideRegular = false }: { statuses: readonly StatusId[]; hideRegular?: boolean }) {
  const { t } = useI18n()
  const shown = hideRegular ? statuses.filter((s) => s !== 'regular') : statuses
  if (shown.length === 0) return null
  return (
    <span className={styles.badges}>
      {shown.map((status) => (
        <span key={status} className={`${styles.badge} ${styles[status]}`}>
          <span aria-hidden="true" className={styles.icon}>
            {status === 'supporter' ? '★' : status === 'founder' ? '◆' : '●'}
          </span>
          {t(KEYS[status])}
        </span>
      ))}
    </span>
  )
}
