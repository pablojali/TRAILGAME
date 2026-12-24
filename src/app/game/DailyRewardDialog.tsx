import { useEffect, useId, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { adDay } from '../../game-engine/adReward'
import { DAILY_RULES, dailyAdDue, dailyRewardDue } from '../../game-engine/dailyReward'
import { useI18n } from '../../i18n/i18n'
import { useGame } from './gameContext'
import { inRace } from './inRace'
import styles from './DailyRewardDialog.module.css'
import sceneUrl from '../../../assets/ui/daily/daily-reward-scene.jpg'
import coinsUrl from '../../../assets/ui/daily/coins.png'
import xpUrl from '../../../assets/ui/daily/xp.png'
import { rankingSeason } from '../../domain/ranking/ranking'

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
        const freedom = result.reward.freedom
        setMessage(freedom ? { text: t('daily.freedom', { coins: freedom.coins, xp: freedom.xp }), done: true } : null)
      } else if (result.error === 'already-claimed') setStage('collected')
      else setMessage({ text: t('daily.error'), done: false })
    })

  const watch = () =>
    run(async () => {
      const result = await watchRewardedAd({ daily: true })
      if (result.ok && result.outcome.granted) setMessage({ text: t('daily.adGranted', { coins: result.outcome.coins, xp: result.outcome.xp ?? 0 }), done: true })
      else setMessage({ text: result.ok ? t('daily.adGone') : result.error === 'offline' ? t('daily.adOffline') : t('daily.adNoVideo'), done: result.ok })
    })

  // Top right of the card (owner request): today's date and the ranking season.
  const season = rankingSeason(now)
  const date = new Date(now).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const when = season > 0 ? t('daily.when', { date, season: season % 100 }) : date

  return (
    <div className={styles.backdrop}>
      <section role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.card}>
        <button type="button" className={styles.close} aria-label={t('daily.close')} onClick={close}>
          ✕
        </button>
        <div className={styles.scene} style={{ backgroundImage: `url(${sceneUrl})` }}>
          <div className={styles.bar}>
            <span className={styles.brand}>
              <svg viewBox="0 0 30 20" aria-hidden="true">
                <path d="M1 19 11 4l4 6 3-4 11 13z" fill="#fff" />
                <path d="M11 4 8.5 8.5 11 7.5l2 2z" fill="#1d3a2c" />
              </svg>
              {t('nav.basecamp')}
            </span>
            <span className={styles.when}>{when}</span>
          </div>
        </div>
        <div className={styles.body}>
          <h2 id={titleId} ref={heading} tabIndex={-1} className={styles.title}>
            {t('daily.welcome')}
          </h2>
          <p className={styles.tagline}>{t('daily.tagline')}</p>
          <div className={styles.ribbon}>
            <span>{t('daily.title')}</span>
          </div>
          <ul className={styles.tiles}>
            {DAILY_RULES.coins > 0 && (
              <li className={styles.tile}>
                <img src={coinsUrl} alt="" />
                <span className={styles.amount}>+{number(DAILY_RULES.coins)}</span>
                <span className={styles.label}>{t('challenge.coins')}</span>
              </li>
            )}
            {DAILY_RULES.xp > 0 && (
              <li className={styles.tile}>
                <img src={xpUrl} alt="" />
                <span className={styles.amount}>+{number(DAILY_RULES.xp)}</span>
                <span className={styles.label}>XP</span>
              </li>
            )}
          </ul>
          {stage === 'collected' && !message && <p className={styles.collected}>{t('daily.collected')}</p>}
          {message && (
            <p role="status" className={message.done ? styles.collected : styles.note}>
              {message.text}
            </p>
          )}
          <div className={styles.actions}>
            {stage === 'offer' ? (
              <button type="button" className={styles.primary} aria-disabled={busy || undefined} onClick={() => void collect()}>
                {busy ? t('daily.collecting') : t('daily.collect')}
              </button>
            ) : (
              <>
                {adDue && !message?.done && (
                  <button type="button" className={styles.primary} aria-disabled={busy || undefined} onClick={() => void watch()}>
                    <span aria-hidden="true">▶ </span>
                    {busy ? t('daily.adPlaying') : t('daily.adWatch', { coins: number(DAILY_RULES.adCoins), xp: number(DAILY_RULES.adXp) })}
                  </button>
                )}
                <button type="button" className={styles.secondary} onClick={close}>
                  {t('common.continue')}
                </button>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
