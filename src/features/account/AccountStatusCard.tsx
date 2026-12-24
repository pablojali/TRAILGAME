import { useGame } from '../../app/game/gameContext'
import { Card } from '../../components/Card'
import { AD_RULES, hasRewardFreedom } from '../../game-engine/adReward'
import { useI18n } from '../../i18n/i18n'
import { ownStatuses } from './accountStatus'
import { PackShop } from './PackShop'
import { StatusBadges } from './StatusBadges'
import styles from './AccountStatusCard.module.css'

const HINTS = { regular: 'status.regularHint', founder: 'status.founderHint', supporter: 'status.supporterHint' } as const

/**
 * The player's account status in Settings (owner request, 24 December 2026): Regular player, Trail
 * Founder (the beta's accounts) or Trail Supporter (bought), and Reward Freedom when they have it.
 * The server sets it; nothing here changes it.
 */
export function AccountStatusCard() {
  const { phase } = useGame()
  const { t } = useI18n()
  if (phase.kind !== 'playing') return null
  const statuses = ownStatuses(phase.state.account)
  const freedom = hasRewardFreedom(phase.state)
  return (
    <Card title={t('status.title')}>
      <StatusBadges statuses={statuses} />
      <ul className={styles.list}>
        {statuses.map((status) => (
          <li key={status}>{t(HINTS[status])}</li>
        ))}
        {freedom && (
          <li>
            <strong>{t('status.rewardFreedom')}</strong>: {t('status.freedomHint', { pct: AD_RULES.raceBonusPct })}
          </li>
        )}
      </ul>
      <PackShop />
    </Card>
  )
}
