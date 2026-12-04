import { describe, expect, it, vi } from 'vitest'
import { createChatService, toCard, toRoom } from './chatClient'

const AT = '2026-12-03T10:00:00Z'

function service(answer: { data: unknown; error: unknown }) {
  const rpc = vi.fn(async () => answer)
  return { rpc, chat: createChatService(async () => ({ rpc }), async () => null) }
}

describe('Chat client (owner request, 3 December 2026)', () => {
  it('reads a room, dropping malformed messages', async () => {
    const { rpc, chat } = service({
      data: {
        state: 'open',
        moderator: true,
        muted: false,
        banned: false,
        messages: [{ id: 1, name: 'Bo', body: 'Hola', at: AT, mine: false }, { id: 'x' }],
        silenced: ['Cy', 3],
      },
      error: null,
    })
    expect(await chat.read('camp', 'Ana')).toEqual({
      state: 'open',
      moderator: true,
      muted: false,
      banned: false,
      messages: [{ id: 1, name: 'Bo', body: 'Hola', at: Date.parse(AT), mine: false }],
      silenced: ['Cy'],
    })
    expect(rpc).toHaveBeenCalledWith('chat_read', { p_kind: 'camp', p_key: 'Ana' })
  })

  it('is offline on an error or an unknown answer', async () => {
    expect(await service({ data: null, error: { message: 'boom' } }).chat.read('major', 'x')).toBe('offline')
    expect(toRoom({ state: 'weird' })).toBe('offline')
  })

  it('explains why a message was refused', async () => {
    expect(await service({ data: null, error: { message: 'too-fast' } }).chat.send('camp', 'Ana', 'hey')).toBe('too-fast')
    expect(await service({ data: null, error: { message: 'no-links' } }).chat.send('camp', 'Ana', 'x.com')).toBe('no-links')
    expect(await service({ data: null, error: { message: 'network down' } }).chat.send('camp', 'Ana', 'hey')).toBe('offline')
    expect(await service({ data: [{ id: 2, name: 'Me', body: 'hey', at: AT, mine: true }], error: null }).chat.send('camp', 'Ana', 'hey')).toHaveLength(1)
  })

  it('moderation answers', async () => {
    const { rpc, chat } = service({ data: true, error: null })
    expect(await chat.hide(4)).toBe(true)
    expect(await chat.mute('Bo', true)).toBe(true)
    expect(await chat.setOpen(false)).toBe(false)
    expect(rpc).toHaveBeenCalledWith('chat_camp_mute', { p_name: 'Bo', p_mute: true })
    expect(rpc).toHaveBeenCalledWith('chat_camp_set_open', { p_open: false })
  })

  it('reads a runner’s card', async () => {
    const player = toCard({ name: 'Ana', country: 'AR', xp: 1200, sex: 'female', appearance: {} })
    expect(player).toMatchObject({ name: 'Ana', country: 'AR', xp: 1200, sex: 'female' })
    expect(player?.appearance).toBeDefined()
    expect(toCard({ name: 'Npc', country: null, xp: 5 })).toEqual({ name: 'Npc', country: null, xp: 5 })
    expect(toCard(null)).toBeNull()
    expect(await service({ data: null, error: { message: 'x' } }).chat.card('Ana')).toBe('offline')
  })
})
