import { useRef, useState } from 'react'
import { useGame } from '../../app/game/gameContext'
import button from '../../components/Button.module.css'
import { SUPPORTER_PREMIUM_COINS } from '../../domain/economy/premium'
import { AD_RULES } from '../../game-engine/adReward'
import type { AccountPack } from '../../game-engine/gameState'
import { COIN_PACKS, type CoinPack, type ShopItem } from '../../game-engine/packs'
import { backgroundImage } from '../../components/backdrop/backdrops'
import { Premium, PremiumIcon } from '../../components/Coins'
import { useI18n, type MessageKey } from '../../i18n/i18n'
import styles from './PackShop.module.css'

const PACKS: { pack: AccountPack; name: MessageKey; tag: MessageKey; lines: MessageKey[] }[] = [
  { pack: 'reward-freedom', name: 'status.rewardFreedom', tag: 'packs.once', lines: ['packs.freedom.all'] },
  { pack: 'trail-supporter', name: 'status.supporter', tag: 'packs.special', lines: ['packs.supporter.all', 'packs.supporter.unique', 'packs.supporter.premium', 'packs.supporter.badge'] },
]

/** Premium Coins, bought again and again (owner request, 25 December 2026). */
const COINS: CoinPack[] = ['coins-50', 'coins-100']

/**
 * The packs (owner design, 24 December 2026; renamed 25 December): Ads Freedom and Trail Supporter,
 * then Premium Coins, bought through
 * Google Play in the Android app only (none on the web for now, owner). Prices as Google Play shows
 * them; the server checks each purchase with Google before the pack is given.
 */
export function PackShop() {
  const { phase, packShop, buyPack } = useGame()
  const { t } = useI18n()
  const [busy, setBusy] = useState<ShopItem | null>(null)
  const [message, setMessage] = useState<{ text: string; done: boolean } | null>(null)
  const pending = useRef(false)
  if (!packShop || phase.kind !== 'playing') return null
  const owned = phase.state.account?.packs ?? []
  // A guest signs in first (owner, 24 December 2026): a guest's pack would be lost with the phone.
  const registered = phase.state.account?.registered === true

  async function buy(pack: ShopItem) {
    if (pending.current) return
    pending.current = true
    setBusy(pack)
    setMessage(null)
    const result = await buyPack(pack)
    pending.current = false
    setBusy(null)
    if (result.ok) setMessage({ text: t(pack === 'coins-50' || pack === 'coins-100' ? 'packs.coins.thanks' : 'packs.thanks'), done: true })
    else if (result.error === 'pending') setMessage({ text: t('packs.pending'), done: false })
    else if (result.error === 'needs-account') setMessage({ text: t('packs.signIn'), done: false })
    else if (result.error !== 'cancelled') setMessage({ text: t('packs.error'), done: false })
  }

  const vars = { pct: AD_RULES.raceBonusPct, count: SUPPORTER_PREMIUM_COINS }
  const background = backgroundImage('training')
  const buyButton = (item: ShopItem, price: string | undefined) => (
    <button
      type="button"
      className={`${button.button} ${button.primary} ${styles.buy}`}
      aria-disabled={busy !== null || !price || undefined}
      onClick={() => price && void buy(item)}
    >
      {busy === item ? t('packs.buying') : t('packs.buy', { price: price ?? '…' })}
    </button>
  )
  return (
    <section
      className={styles.shop}
      aria-labelledby="packs-title"
      style={background ? { backgroundImage: `linear-gradient(rgb(8 10 12 / 45%), rgb(8 10 12 / 75%)), url(${background})` } : undefined}
    >
      <h3 id="packs-title" className={styles.title}>
        {t('packs.title')}
      </h3>
      {/* Two columns by two rows, like the equipment shop (owner request, 25 December 2026). */}
      <ul className={styles.grid}>
        {PACKS.map(({ pack, name, tag, lines }) => {
          const has = owned.includes(pack)
          const included = pack === 'reward-freedom' && !has && owned.includes('trail-supporter')
          const price = packShop.prices[pack]
          return (
            <li key={pack}>
              <article className={`${styles.pack} ${styles[pack]}`} aria-label={t(name)}>
                <strong className={styles.name}>{t(name)}</strong>
                <span className={styles.tag}>{t(tag)}</span>
                <ul className={styles.lines}>
                  {lines.map((line) => (
                    // The Premium Coins as the gem and the number (owner request, 25 December 2026).
                    <li key={line}>{line === 'packs.supporter.premium' ? <Premium amount={SUPPORTER_PREMIUM_COINS} className={styles.gem} /> : t(line, vars)}</li>
                  ))}
                </ul>
                {!registered && !has ? null : has || included ? (
                  <p className={styles.owned}>{t(has ? 'packs.owned' : 'packs.included')}</p>
                ) : (
                  buyButton(pack, price)
                )}
              </article>
            </li>
          )
        })}
        {COINS.map((item) => {
          const price = packShop.prices[item]
          const name = t('packs.coins.name', { count: COIN_PACKS[item].premiumCoins })
          return (
            <li key={item}>
              <article className={`${styles.pack} ${styles.coins}`} aria-label={name}>
                <strong className={styles.name}>{t('packs.coins.title')}</strong>
                <span className={styles.tag}>{t('packs.coins.again')}</span>
                <span className={styles.amount} aria-hidden="true">
                  <PremiumIcon className={styles.amountIcon} />
                  {COIN_PACKS[item].premiumCoins}
                </span>
                {registered && buyButton(item, price)}
              </article>
            </li>
          )
        })}
      </ul>
      {!registered && <p className={styles.note}>{t('packs.signIn')}</p>}
      {message && (
        <p role="status" className={message.done ? styles.owned : styles.note}>
          {message.text}
        </p>
      )}
    </section>
  )
}
