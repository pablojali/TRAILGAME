import { useEffect, useId, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import button from '../../components/Button.module.css'
import { adDay } from '../../game-engine/adReward'
import { DAILY_RULES, dailyAdDue, dailyRewardDue } from '../../game-engine/dailyReward'
import { useI18n } from '../../i18n/i18n'
import { useGame } from './gameContext'
import { inRace } from './inRace'
import styles from './LevelUpDialog.module.css'

/**
 * The daily reward (owner request, 23 December 2026): on the first visit of a real (UTC) day the
 * player collects XP and coins (economy.csv daily_xp, daily_coins), then may watch a rewarded ad
 * for daily_ad_coins and daily_ad_xp more. The server decides both. Never during a race or over another
 * celebration; closed, it does not come back until the next day.
 */
export function DailyRewardDialog() {
  const { phase, levelUp, challengeDone, claimDaily, watchRewardedAd, realAds } = useGame()
  const { t, locale } = useI18n()
  const titleId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const racing = inRace(useLocation().pathname)
  const [stage, setStage] = useState<'offer' | 'collected'>('offer')
  const [closedDay, setClosedDay] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; done: boolean } | null>(null)
  const pending = useRef(false)

  const state = phase.kind === 'playing' ? phase.state : null
  const now = Date.now()
  const today = adDay(now)
  const due = state !== null && dailyRewardDue(state, now)
  const adDue = state !== null && dailyAdDue(state, now) && (realAds || import.meta.env.DEV)
  const open = state !== null && closedDay !== today && !racing && !levelUp && challengeDone === null && (due || stage === 'collected')

  useEffect(() => {
    if (open) heading.current?.focus()
  }, [open, stage])

  if (!open) return null
  const number = (n: number) => n.toLocaleString(locale)

  function close() {
    setClosedDay(today)
    setStage('offer')
    setMessage(null)
  }

  async function run(action: () => Promise<void>) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    await action()
    pending.current = false
    setBusy(false)
  }

  const collect = () =>
    run(async () => {
      const result = await claimDaily()
      if (result.ok) {
        setStage('collected')
        setMessage(null)
      } else if (result.error === 'already-claimed') setStage('collected')
      else setMessage({ text: t('daily.error'), done: false })
    })

  const watch = () =>
    run(async () => {
      const result = await watchRewardedAd({ daily: true })
      if (result.ok && result.outcome.granted) setMessage({ text: t('daily.adGranted', { coins: result.outcome.coins, xp: result.outcome.xp ?? 0 }), done: true })
      else setMessage({ text: result.ok ? t('daily.adGone') : result.error === 'offline' ? t('daily.adOffline') : t('daily.adNoVideo'), done: result.ok })
    })

  return (
    <div className={styles.backdrop}>
      <section role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.dialog}>
        <span className={styles.trophy} aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-4-6-4-6-1s4 1 6 1c2 0 6 2 6-1s-4-3-6 1" />
          </svg>
        </span>
        <h2 id={titleId} ref={heading} tabIndex={-1} className={`${styles.title} ${styles.challengeTitle}`}>
          {t('daily.title')}
        </h2>
        <p className={styles.challengeText}>{stage === 'offer' ? t('daily.body') : t('daily.collected')}</p>
        <ul className={styles.challengeRewards}>
          {DAILY_RULES.coins > 0 && (
            <li>
              <span className={styles.rewardIconCoin} aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <circle cx="9" cy="9" r="6" />
                  <path d="M15.5 9.5a6 6 0 1 1-6 6M9 6.5v5" />
                </svg>
              </span>
              <span className={styles.rewardValue}>+{number(DAILY_RULES.coins)}</span>
              <span className={styles.rewardLabel}>{t('challenge.coins')}</span>
            </li>
          )}
          {DAILY_RULES.xp > 0 && (
            <li>
              <span className={styles.rewardIconCoin} aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M13 2L4 14h7l-1 8 9-12h-7z" />
                </svg>
              </span>
              <span className={styles.rewardValue}>+{number(DAILY_RULES.xp)}</span>
              <span className={styles.rewardLabel}>XP</span>
            </li>
          )}
        </ul>
        {message && (
          <p role="status" className={message.done ? styles.claimed : styles.challengeText}>
            {message.text}
          </p>
        )}
        <div className={styles.actions}>
          {stage === 'offer' ? (
            <button type="button" className={`${button.button} ${button.primary}`} aria-disabled={busy || undefined} onClick={() => void collect()}>
              {busy ? t('daily.collecting') : t('daily.collect')}
            </button>
          ) : (
            <>
              {adDue && !message?.done && (
                <button type="button" className={`${button.button} ${button.primary}`} aria-disabled={busy || undefined} onClick={() => void watch()}>
                  <span aria-hidden="true">▶ </span>
                  {busy ? t('daily.adPlaying') : t('daily.adWatch', { coins: number(DAILY_RULES.adCoins), xp: number(DAILY_RULES.adXp) })}
                </button>
              )}
              <button type="button" className={`${button.button} ${button.secondary}`} onClick={close}>
                {t('common.continue')}
              </button>
            </>
          )}
        </div>
        {stage === 'offer' && message && !message.done && (
          <button type="button" className={`${button.button} ${button.secondary}`} onClick={close}>
            {t('daily.later')}
          </button>
        )}
      </section>
    </div>
  )
}
