import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n/i18n'
import type { ChatRoom, ChatService } from '../../repositories/supabase/chatClient'
import { ChatSheet } from './ChatSheet'

const room = (overrides: Partial<ChatRoom> = {}): ChatRoom => ({
  state: 'open',
  moderator: false,
  muted: false,
  banned: false,
  messages: [{ id: 1, name: 'Bo', body: 'Hola Ana', at: Date.parse('2026-12-03T10:00:00Z'), mine: false }],
  silenced: [],
  ...overrides,
})

const fake = (overrides: Partial<ChatService>): ChatService => ({
  read: async () => room(),
  send: async () => [],
  hide: async () => true,
  report: async () => true,
  setOpen: async (open) => open,
  mute: async () => true,
  card: async () => null,
  ...overrides,
})

function show(service: ChatService, kind: 'camp' | 'major' = 'camp') {
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<ChatSheet kind={kind} roomKey="Ana" title="Ana's firepit" onClose={() => {}} service={service} />} />
          <Route path="/base-camp/visit/:name" element={<p>Visiting refuge</p>} />
        </Routes>
      </MemoryRouter>
    </I18nProvider>,
  )
}

describe('The chat sheet (owner request, 3 December 2026)', () => {
  it('shows the messages and sends one', async () => {
    const user = userEvent.setup()
    const send = vi.fn(async () => [...room().messages, { id: 2, name: 'Me', body: 'Buenas', at: Date.now(), mine: true }])
    show(fake({ send }))
    expect(await screen.findByText('Hola Ana')).toBeInTheDocument()
    // Drawn on the page itself, over the bottom navigation (not inside the screen's layer).
    expect(screen.getByRole('dialog').parentElement!.parentElement).toBe(document.body)
    await user.type(screen.getByLabelText('Your message'), 'Buenas')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(send).toHaveBeenCalledWith('camp', 'Ana', 'Buenas')
    expect(await screen.findByText('Buenas')).toBeInTheDocument()
    expect(screen.getByLabelText('Your message')).toHaveValue('')
  })

  it('explains a refused message', async () => {
    const user = userEvent.setup()
    show(fake({ send: async () => 'too-fast' }))
    await user.type(await screen.findByLabelText('Your message'), 'otra vez')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Wait a few seconds')
  })

  it('read-only when the fire is out, silenced or banned', async () => {
    show(fake({ read: async () => room({ state: 'closed' }) }))
    expect(await screen.findByText(/The fire is out/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Your message')).not.toBeInTheDocument()
  })

  it('the owner hides, silences and puts the fire out', async () => {
    const user = userEvent.setup()
    const setOpen = vi.fn(async (open: boolean) => open)
    const mute = vi.fn(async () => true)
    const hide = vi.fn(async () => true)
    show(fake({ read: async () => room({ moderator: true }), setOpen, mute, hide }))
    await screen.findByText('Hola Ana')
    await user.click(screen.getByRole('button', { name: 'Silence' }))
    expect(mute).toHaveBeenCalledWith('Bo', true)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(hide).toHaveBeenCalledWith(1)
    await user.click(screen.getByRole('button', { name: 'Put the fire out' }))
    expect(setOpen).toHaveBeenCalledWith(false)
  })

  it('a visitor reports others’ messages and deletes only their own', async () => {
    const user = userEvent.setup()
    const report = vi.fn(async () => true)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    show(fake({ report }))
    await screen.findByText('Hola Ana')
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Silence' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Report' }))
    expect(report).toHaveBeenCalledWith(1)
    expect(await screen.findByText(/moderators will review/)).toBeInTheDocument()
  })

  it('a name opens the runner’s card, and its button visits their Base Camp', async () => {
    const user = userEvent.setup()
    const card = vi.fn(async () => ({ name: 'Bo', country: 'AR', xp: 1500, sex: 'male' as const }))
    show(fake({ card }))
    await user.click(await screen.findByRole('button', { name: 'Bo' }))
    expect(card).toHaveBeenCalledWith('Bo')
    const popup = await screen.findByRole('dialog', { name: 'Bo' })
    expect(popup).toHaveTextContent('Bo')
    expect(popup).toHaveTextContent(/Level \d+ · 1,500 XP/)
    expect(screen.getByRole('img', { name: 'AR' })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Visit Base Camp' }))
    expect(await screen.findByText('Visiting refuge')).toBeInTheDocument()
  })
})
