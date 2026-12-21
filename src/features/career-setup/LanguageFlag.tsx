import { useEffect, useRef, useState } from 'react'
import { LOCALES, useI18n, type Locale } from '../../i18n/i18n'
import styles from './LanguageFlag.module.css'

/** Each language's flag (owner request, 21 December 2026). */
const FLAGS: Record<Locale, string> = { en: '🇬🇧', es: '🇪🇸', fr: '🇫🇷', it: '🇮🇹', de: '🇩🇪', 'zh-Hant': '🇹🇼', ja: '🇯🇵' }

/**
 * The language on the first screen (owner request, 21 December 2026): the current language's flag;
 * a tap opens the game's languages. The choice is the same one as in Settings.
 */
export function LanguageFlag() {
  const { locale, setLocale, t } = useI18n()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  const current = LOCALES.find((option) => option.id === locale)!
  return (
    <div ref={root} className={styles.root}>
      <button
        type="button"
        className={styles.flag}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`${t('settings.language')}: ${current.label}`}
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">{FLAGS[locale]}</span>
      </button>
      {open && (
        <ul className={styles.menu} aria-label={t('settings.language')}>
          {LOCALES.map((option) => (
            <li key={option.id}>
              <button
                type="button"
                aria-pressed={option.id === locale}
                onClick={() => {
                  setLocale(option.id)
                  setOpen(false)
                }}
              >
                <span aria-hidden="true">{FLAGS[option.id]}</span> {option.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
