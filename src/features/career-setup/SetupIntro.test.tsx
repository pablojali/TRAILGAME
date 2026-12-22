import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n/i18n'
import type { AccountService, AccountStatus, LinkResult } from '../../repositories/supabase/accountLinking'
import { SetupIntro } from './SetupIntro'

const ANONYMOUS: AccountStatus = { kind: 'anonymous', userId: 'anon-1' }

function fakeService(): AccountService {
  const ok = async (): Promise<LinkResult> => ({ ok: true, status: ANONYMOUS })
  return {
    status: vi.fn(async () => ANONYMOUS),
    linkEmail: vi.fn(ok),
    setPassword: vi.fn(ok),
    startOAuthLink: vi.fn(ok),
    startOAuthSignIn: vi.fn(ok),
    signInWithPassword: vi.fn(ok),
    completeRedirect: vi.fn(async () => null),
    signOut: vi.fn(async () => {}),
    playGamesAvailable: vi.fn(async () => false),
    deleteAccount: vi.fn(async () => ({ ok: true })),
    signInWithPlayGames: vi.fn(ok),
  }
}

function show(service: AccountService | null) {
  const onDone = vi.fn()
  render(
    <I18nProvider>
      <SetupIntro service={service} onDone={onDone} />
    </I18nProvider>,
  )
  return onDone
}

describe('SetupIntro', () => {
  it('asks to sign in or play as a guest, then the coach leads to the creation', async () => {
    const user = userEvent.setup()
    const onDone = show(fakeService())
    expect(screen.getByRole('dialog', { name: 'Welcome' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Play as guest' }))
    expect(screen.getByRole('heading', { level: 1, name: "Let's create your runner" })).toHaveFocus()
    // The coach every career starts with (coaches.csv, 22 December 2026).
    expect(screen.getByText('Chloé · Coach')).toBeInTheDocument()
    expect(onDone).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(onDone).toHaveBeenCalledOnce()
  })

  it('changes the language from the flag on the first screen', async () => {
    const user = userEvent.setup()
    show(fakeService())
    await user.click(screen.getByRole('button', { name: 'Language: English' }))
    await user.click(screen.getByRole('button', { name: /Español/ }))
    expect(screen.getByRole('dialog', { name: 'Bienvenido' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Idioma: Español' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('opens the sign-in form, and Back returns to the choice', async () => {
    const user = userEvent.setup()
    show(fakeService())
    await user.click(screen.getByRole('button', { name: 'Sign in / Sign up' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toHaveFocus()
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('dialog', { name: 'Welcome' })).toBeInTheDocument()
  })

  it('goes on to the coach when Play Games is tied to this new account', async () => {
    const user = userEvent.setup()
    const service = fakeService()
    service.playGamesAvailable = vi.fn(async () => true)
    show(service)
    await user.click(screen.getByRole('button', { name: 'Sign in / Sign up' }))
    await user.click(await screen.findByRole('button', { name: 'Play with Play Games' }))
    expect(service.signInWithPlayGames).toHaveBeenCalledWith(true)
    expect(await screen.findByRole('heading', { level: 1, name: "Let's create your runner" })).toBeInTheDocument()
  })

  it('starts with the coach when there is no account to sign in to', () => {
    show(null)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: "Let's create your runner" })).toBeInTheDocument()
  })
})
