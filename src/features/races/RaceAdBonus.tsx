import { useRef, useState } from 'react'
import { useCareer } from '../../app/game/gameContext'
import button from '../../components/Button.module.css'
import { AD_RULES, raceAdBonus } from '../../game-engine/adReward'
import type { FinishedRaceEntry } from '../../game-engine/gameState'
import { useI18n } from '../../i18n/i18n'
import styles from './RaceAdBonus.module.css'

/**
 * After an NPC race (owner request, 16 December 2026): watch a rewarded ad for +50% of the race's
 * coins and XP (economy.csv race_ad_bonus_pct), once. Only with real ads (AdMob, in the Android app),
 * and on the web while developing. The server checks the race and adds the bonus.
 */
export function RaceAdBonus({ entry }: { entry: FinishedRaceEntry }) {
  const { state, watchRewardedAd, realAds } = useCareer()
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; done: boolean } | null>(null)
  const pending = useRef(false)
  const bonus = raceAdBonus(state, entry.id, Date.now())
  // Reward Freedom (owner request, 24 December 2026): the bonus was added at the finish, no video.
  const freedom = entry.result.adBonus?.freedom ? entry.result.adBonus : null
  if (freedom) {
    return (
      <section className={styles.card} aria-labelledby={`bonus-${entry.id}`}>
        <h2 id={`bonus-${entry.id}`} className={styles.title}>
          {t('result.adBonus.title', { pct: AD_RULES.raceBonusPct })}
        </h2>
        <p className={styles.granted}>{t('result.adBonus.freedom', { coins: freedom.coins, xp: freedom.xp })}</p>
      </section>
    )
  }
  if (!realAds && !import.meta.env.DEV) return null
  if (!bonus && !message) return null

  async function watch() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setMessage(null)
    const result = await watchRewardedAd({ raceEntryId: entry.id })
    pending.current = false
    setBusy(false)
    if (result.ok && result.outcome.granted) {
      setMessage({ text: t('result.adBonus.granted', { coins: result.outcome.coins, xp: result.outcome.xp ?? 0 }), done: true })
      return
    }
    setMessage({
      text: result.ok ? t('result.adBonus.gone') : result.error === 'offline' ? t('result.adBonus.offline') : t('result.adBonus.noVideo'),
      done: result.ok,
    })
  }

  const { coinsAwarded, xpAwarded } = entry.result
  return (
    <section className={styles.card} aria-labelledby={`bonus-${entry.id}`}>
      <h2 id={`bonus-${entry.id}`} className={styles.title}>
        {t('result.adBonus.title', { pct: AD_RULES.raceBonusPct })}
      </h2>
      {bonus && !message?.done && (
        <>
          <p className={styles.body}>{t('result.adBonus.body')}</p>
          <dl className={styles.values}>
            <div>
              <dt>{t('result.adBonus.coins')}</dt>
              <dd>
                {coinsAwarded} → <b>{coinsAwarded + bonus.coins}</b>
              </dd>
            </div>
            <div>
              <dt>{t('result.adBonus.xp')}</dt>
              <dd>
                {xpAwarded} → <b>{xpAwarded + bonus.xp}</b>
              </dd>
            </div>
          </dl>
          <button
            type="button"
            className={`${button.button} ${styles.watch}`}
            aria-disabled={busy || undefined}
            aria-describedby={`bonus-note-${entry.id}`}
            onClick={() => void watch()}
          >
            <span aria-hidden="true" className={styles.play}>
              ▶
            </span>
            {busy ? t('result.adBonus.playing') : t('result.adBonus.watch')}
          </button>
          <p id={`bonus-note-${entry.id}`} className={styles.note}>
            {t('result.adBonus.note')}
          </p>
        </>
      )}
      {message && (
        <p role="status" className={message.done ? styles.granted : styles.note}>
          {message.text}
        </p>
      )}
    </section>
  )
}
