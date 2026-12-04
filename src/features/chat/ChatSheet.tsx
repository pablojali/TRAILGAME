import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { Avatar } from '../../components/avatar/Avatar'
import { defaultAppearance } from '../../domain/athlete/appearance'
import { countryFlag } from '../../domain/athlete/countries'
import { getLevel } from '../../domain/athlete/levels'
import { useI18n, type MessageKey } from '../../i18n/i18n'
import { CHAT_MAX, getChatService, type ChatKind, type ChatRoom, type ChatSendError, type ChatService, type RunnerCard } from '../../repositories/supabase/chatClient'
import { visitPath } from '../basecamp/visits'
import styles from './Chat.module.css'

/** How often an open chat asks for new messages. */
export const CHAT_POLL_MS = 4000

/**
 * A chat room in a sheet over the screen (owner request, 3 December 2026): a refuge's firepit or a
 * Sunday Major's room. Its last 50 messages, read again every few seconds while it is open. Anyone
 * hides their own messages and reports others'; at their own firepit the owner also hides any
 * message, silences a runner and puts the fire out (docs/CHAT.md).
 */
export function ChatSheet({
  kind,
  roomKey,
  title,
  onClose,
  service = getChatService(),
}: {
  kind: ChatKind
  roomKey: string
  title: string
  onClose(): void
  service?: ChatService | null
}) {
  const { t, locale } = useI18n()
  const [room, setRoom] = useState<ChatRoom | 'offline' | null>(service ? null : 'offline')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<ChatSendError | null>(null)
  const [note, setNote] = useState('')
  const list = useRef<HTMLOListElement>(null)
  // The runner whose name was tapped (owner request, 4 December 2026).
  const [who, setWho] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!service) return
    const answer = await service.read(kind, roomKey)
    // A failed read keeps what is shown, unless nothing is.
    setRoom((shown) => (answer === 'offline' && shown && shown !== 'offline' ? shown : answer))
  }, [service, kind, roomKey])

  useEffect(() => {
    if (!service) return
    let live = true
    const tick = () => {
      if (live && (typeof document === 'undefined' || document.visibilityState === 'visible')) void load()
    }
    tick()
    const timer = window.setInterval(tick, CHAT_POLL_MS)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [service, load])

  const count = room && room !== 'offline' ? room.messages.length : 0
  const last = room && room !== 'offline' ? room.messages.at(-1)?.id : undefined
  useEffect(() => {
    const el = list.current
    if (el) el.scrollTop = el.scrollHeight
  }, [count, last])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function send() {
    const clean = text.trim()
    if (!service || busy || !clean || !room || room === 'offline') return
    setBusy(true)
    setProblem(null)
    const answer = await service.send(kind, roomKey, clean)
    setBusy(false)
    if (typeof answer === 'string') return setProblem(answer)
    setText('')
    setRoom({ ...room, messages: answer })
  }

  async function act(run: () => Promise<boolean | 'offline'>, done: MessageKey) {
    setNote('')
    const answer = await run()
    setNote(answer === 'offline' ? t('chat.error.offline') : t(done))
    await load()
  }

  const shown = room && room !== 'offline' ? room : null
  const canWrite = !!shown && shown.state === 'open' && !shown.muted && !shown.banned
  const why: MessageKey | null = !shown
    ? null
    : shown.banned
      ? 'chat.banned'
      : shown.muted
        ? 'chat.muted'
        : shown.state === 'closed'
          ? kind === 'camp'
            ? 'chat.fireOut'
            : 'chat.over'
          : null
  const time = (at: number) => new Date(at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })

  // Over the whole app, the bottom navigation included: the screen's content is its own layer
  // (z-index 1), so a sheet inside it would sit under the navigation and hide the writing box.
  return createPortal(
    <div className={styles.back} role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby="chat-title">
        <header className={styles.head}>
          <h2 id="chat-title">{title}</h2>
          {shown?.moderator && (
            <button
              type="button"
              className={styles.small}
              onClick={() =>
                void act(() => service!.setOpen(shown.state !== 'open'), shown.state === 'open' ? 'chat.owner.putOut' : 'chat.owner.lit')
              }
            >
              {t(shown.state === 'open' ? 'chat.owner.putOutButton' : 'chat.owner.lightButton')}
            </button>
          )}
          <button type="button" className={styles.small} onClick={onClose}>
            {t('chat.close')}
          </button>
        </header>
        {shown?.moderator && <p className={styles.hint}>{t('chat.owner.hint')}</p>}
        {room === null ? (
          <p role="status" className={styles.state}>
            {t('chat.loading')}
          </p>
        ) : room === 'offline' ? (
          <p role="alert" className={styles.state}>
            {t('chat.error.offline')}
          </p>
        ) : room.state === 'none' ? (
          <p role="status" className={styles.state}>
            {t('chat.none')}
          </p>
        ) : (
          <ol ref={list} className={styles.list} aria-live="polite" aria-label={t('chat.messages')}>
            {room.messages.length === 0 && <li className={styles.empty}>{t(kind === 'camp' ? 'chat.emptyCamp' : 'chat.emptyMajor')}</li>}
            {room.messages.map((m) => (
              <li key={m.id} className={m.mine ? `${styles.message} ${styles.mine}` : styles.message}>
                <span className={styles.meta}>
                  <button type="button" className={styles.who} onClick={() => setWho(m.name)}>
                    {m.name}
                  </button>{' '}
                  <time dateTime={new Date(m.at).toISOString()}>{time(m.at)}</time>
                </span>
                <span className={styles.body}>{m.body}</span>
                <span className={styles.tools}>
                  {(m.mine || room.moderator) && (
                    <button type="button" className={styles.tool} onClick={() => void act(() => service!.hide(m.id), 'chat.hidden')}>
                      {t('chat.hide')}
                    </button>
                  )}
                  {!m.mine && (
                    <button
                      type="button"
                      className={styles.tool}
                      onClick={() => window.confirm(t('chat.reportConfirm', { name: m.name })) && void act(() => service!.report(m.id), 'chat.reported')}
                    >
                      {t('chat.report')}
                    </button>
                  )}
                  {room.moderator && !m.mine && !room.silenced.includes(m.name) && (
                    <button type="button" className={styles.tool} onClick={() => void act(() => service!.mute(m.name, true), 'chat.owner.silencedDone')}>
                      {t('chat.owner.silence')}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ol>
        )}
        {shown?.moderator && shown.silenced.length > 0 && (
          <div className={styles.silenced}>
            <span>{t('chat.owner.silencedList')}</span>
            {shown.silenced.map((name) => (
              <button key={name} type="button" className={styles.tool} onClick={() => void act(() => service!.mute(name, false), 'chat.owner.heardDone')}>
                {t('chat.owner.hear', { name })}
              </button>
            ))}
          </div>
        )}
        {note && (
          <p role="status" className={styles.note}>
            {note}
          </p>
        )}
        {why && <p className={styles.note}>{t(why)}</p>}
        {problem && (
          <p role="alert" className={styles.error}>
            {t(`chat.error.${problem}` as MessageKey)}
          </p>
        )}
        {canWrite && (
          <form
            className={styles.compose}
            onSubmit={(e) => {
              e.preventDefault()
              void send()
            }}
          >
            <label className={styles.srOnly} htmlFor="chat-text">
              {t('chat.label')}
            </label>
            <input
              id="chat-text"
              className={styles.input}
              maxLength={CHAT_MAX}
              value={text}
              autoComplete="off"
              placeholder={t('chat.placeholder')}
              onChange={(e) => setText(e.target.value)}
            />
            <button type="submit" className={styles.send} disabled={busy || !text.trim()}>
              {t('chat.send')}
            </button>
          </form>
        )}
        {who && service && <CardPopup name={who} service={service} onClose={() => setWho(null)} onVisit={onClose} />}
      </section>
    </div>,
    document.body,
  )
}

/**
 * A runner's card over the chat (owner request, 4 December 2026): their avatar's face, country flag,
 * name, level and XP, and a button to visit their Base Camp.
 */
function CardPopup({ name, service, onClose, onVisit }: { name: string; service: ChatService; onClose(): void; onVisit(): void }) {
  const { t, locale } = useI18n()
  const [card, setCard] = useState<RunnerCard | null | 'offline' | 'loading'>('loading')
  useEffect(() => {
    let live = true
    setCard('loading')
    void service.card(name).then((answer) => live && setCard(answer))
    return () => {
      live = false
    }
  }, [service, name])
  return (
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
            <Link className={styles.send} to={visitPath(card.name)} onClick={onVisit}>
              {t('chat.card.visit')}
            </Link>
          </>
        )}
        <button type="button" className={styles.small} onClick={onClose}>
          {t('chat.close')}
        </button>
      </section>
    </div>
  )
}
