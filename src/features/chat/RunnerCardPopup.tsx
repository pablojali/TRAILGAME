import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { Avatar } from '../../components/avatar/Avatar'
import { defaultAppearance } from '../../domain/athlete/appearance'
import { countryFlag } from '../../domain/athlete/countries'
import { getLevel } from '../../domain/athlete/levels'
import { useI18n } from '../../i18n/i18n'
import { getChatService, type ChatService, type RunnerCard } from '../../repositories/supabase/chatClient'
import { visitPath } from '../basecamp/visits'
import { accountStatuses } from '../account/accountStatus'
import { StatusBadges } from '../account/StatusBadges'
import styles from './Chat.module.css'

/**
 * A runner's card (owner request, 4 December 2026): their avatar's face, country flag, name, level
 * and XP, and a button to visit their Base Camp. Opened from a name in a chat or in the rankings;
 * drawn on the page itself, over everything.
 */
export function RunnerCardPopup({
  name,
  onClose,
  onVisit,
  service = getChatService(),
}: {
  name: string
  onClose(): void
  /** Also called when the visit opens (e.g. to close the chat under the card). */
  onVisit?(): void
  service?: ChatService | null
}) {
  const { t, locale } = useI18n()
  const [card, setCard] = useState<RunnerCard | null | 'offline' | 'loading'>(service ? 'loading' : 'offline')
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  useEffect(() => {
    if (!service) return
    let live = true
    setCard('loading')
    void service.card(name).then((answer) => live && setCard(answer))
    return () => {
      live = false
    }
  }, [service, name])
  return createPortal(
    <div className={styles.cardBack} role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className={styles.card} role="dialog" aria-modal="true" aria-label={t('chat.card.title', { name })}>
        {card === 'loading' ? (
          <p role="status">{t('chat.loading')}</p>
        ) : card === 'offline' ? (
          <p role="alert">{t('chat.error.offline')}</p>
        ) : card === null ? (
          <p role="status">{t('chat.card.missing', { name })}</p>
        ) : (
          <>
            <div className={styles.face}>{card.sex && <Avatar sex={card.sex} appearance={card.appearance ?? defaultAppearance()} crop="head" label={card.name} />}</div>
            <p className={styles.cardName}>
              {card.country && (
                <span className={styles.flag} role="img" aria-label={card.country}>
                  {countryFlag(card.country)}
                </span>
              )}{' '}
              <strong>{card.name}</strong>
            </p>
            <p className={styles.cardStats}>
              {t('chat.card.level', { level: getLevel(card.xp) })} · {t('chat.card.xp', { xp: card.xp.toLocaleString(locale) })}
            </p>
            <StatusBadges statuses={accountStatuses(card)} hideRegular />
            <Link
              className={styles.send}
              to={visitPath(card.name)}
              onClick={() => {
                onVisit?.()
                onClose()
              }}
            >
              {t('chat.card.visit')}
            </Link>
          </>
        )}
        <button type="button" className={styles.small} onClick={onClose}>
          {t('chat.close')}
        </button>
      </section>
    </div>,
    document.body,
  )
}
