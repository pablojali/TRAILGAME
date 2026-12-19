import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { I18nProvider, MESSAGES } from '../i18n/i18n'
import html from '../../index.html?raw'
import { LaunchScreen } from './LaunchScreen'

describe('launch screen (owner design, 14 December 2026)', () => {
  it('shows the logo, the loading bar and the version, in the player’s language', () => {
    render(
      <I18nProvider initial="es">
        <LaunchScreen />
      </I18nProvider>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Cargando tu carrera…')
    expect(screen.getByText('Construye tu carrera. Conquista cada sendero')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Cargando tu carrera…' })).toHaveAttribute('aria-valuenow')
    expect(screen.getByText(`Versión ${__APP_VERSION__} · build ${__APP_BUILD__}`)).toBeInTheDocument()
  })

  it('index.html shows the same words before the code arrives, in every language', () => {
    const json = /\/\* launch-texts \*\/ (\{.*\}) \/\* end \*\//.exec(html)?.[1]
    const texts = JSON.parse(json!) as Record<string, { tagline: string; updating: string; version: string }>
    expect(Object.keys(texts).sort()).toEqual(Object.keys(MESSAGES).sort())
    for (const [locale, words] of Object.entries(texts)) {
      const messages = MESSAGES[locale as keyof typeof MESSAGES]
      expect(words).toEqual({ tagline: messages['launch.tagline'], updating: messages['launch.updating'], version: messages['launch.version'] })
    }
  })
})
