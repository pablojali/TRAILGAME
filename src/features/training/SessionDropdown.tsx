import { useEffect, useId, useRef, useState } from 'react'
import type { SessionType } from '../../domain/training/sessions'
import type { DayOutcome } from '../../game-engine/gameState'
import { useI18n } from '../../i18n/i18n'
import { SessionIcon } from './SessionIcon'
import styles from './SessionDropdown.module.css'
import { SessionPicker } from './SessionPicker'

interface SessionDropdownProps {
  /** e.g. "Session for Monday". */
  label: string
  value: SessionType
  disabled?: boolean
  effectsOf(session: SessionType): DayOutcome
  onPick(session: SessionType): void
}

/**
 * The day's session chooser (owner request, 23 December 2026): closed, it shows the chosen session
 * like the old dropdown, with its results below as before; opened, it shows the visual list of
 * sessions (SessionPicker) and closes once one is chosen.
 */
export function SessionDropdown({ label, value, disabled, effectsOf, onPick }: SessionDropdownProps) {
  const [open, setOpen] = useState(false)
  const { t } = useI18n()
  const listId = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return (
    <div ref={root} className={styles.dropdown}>
      <button
        ref={trigger}
        type="button"
        className={`${styles.trigger} ${open ? styles.open : ''}`}
        aria-label={`${label}: ${t(`session.${value}`)}`}
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <SessionIcon session={value} size={26} />
        <span className={styles.name}>{t(`session.${value}`)}</span>
        <svg className={styles.chevron} viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div id={listId} className={styles.list}>
          <SessionPicker
            label={label}
            value={value}
            effectsOf={effectsOf}
            onPick={(session) => {
              onPick(session)
              setOpen(false)
              trigger.current?.focus()
            }}
          />
        </div>
      )}
    </div>
  )
}
