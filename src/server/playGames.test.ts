// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { handlePlayGames, type PlayGamesDeps } from './playGames'

const CODE = '4/0AbCdEfGhIjKlMnOp'
const SESSION = { access_token: 'a', refresh_token: 'r' }

function deps(over: Partial<PlayGamesDeps> = {}): PlayGamesDeps {
  return {
    authenticate: vi.fn(async (token) => (token === 'guest' ? 'user-1' : null)),
    player: vi.fn(async (code) => (code === CODE ? { playerId: 'g1', displayName: 'Ana' } : null)),
    claim: vi.fn(async () => ({ owner: 'user-1', created: true })),
    markLinked: vi.fn(async () => {}),
    session: vi.fn(async () => SESSION),
    ...over,
  }
}

describe('handlePlayGames', () => {
  it('ties a new player to the caller and marks the account', async () => {
    const d = deps()
    const result = await handlePlayGames('guest', { code: CODE }, d)
    expect(result).toEqual({ status: 200, body: { ok: true, result: 'linked', playerName: 'Ana' } })
    expect(d.claim).toHaveBeenCalledWith('g1', 'user-1')
    expect(d.markLinked).toHaveBeenCalledWith('user-1', 'g1')
    expect(d.session).not.toHaveBeenCalled()
  })

  it('changes nothing when the player is already the caller', async () => {
    const d = deps({ claim: vi.fn(async () => ({ owner: 'user-1', created: false })) })
    expect((await handlePlayGames('guest', { code: CODE }, d)).body).toEqual({ ok: true, result: 'same', playerName: 'Ana' })
    expect(d.markLinked).not.toHaveBeenCalled()
  })

  it('switches this device to the account that holds the player', async () => {
    const d = deps({ claim: vi.fn(async () => ({ owner: 'user-2', created: false })) })
    expect((await handlePlayGames('guest', { code: CODE }, d)).body).toEqual({
      ok: true,
      result: 'switch',
      playerName: 'Ana',
      session: SESSION,
    })
    expect(d.session).toHaveBeenCalledWith('user-2')
    expect(d.markLinked).not.toHaveBeenCalled()
  })

  it('refuses an account that already holds another player', async () => {
    const d = deps({ claim: vi.fn(async () => ({ owner: null, created: false })) })
    expect(await handlePlayGames('guest', { code: CODE }, d)).toEqual({ status: 409, body: { ok: false, error: 'other-player' } })
  })

  it('needs a session, a well-formed code and Google to accept it', async () => {
    const d = deps()
    expect((await handlePlayGames(null, { code: CODE }, d)).status).toBe(401)
    expect((await handlePlayGames('guest', { code: 'x' }, d)).body).toEqual({ ok: false, error: 'bad-request' })
    expect((await handlePlayGames('guest', { playerId: 'g1' }, d)).status).toBe(400)
    expect((await handlePlayGames('guest', { code: '4/0SomeoneElsesCode' }, d)).body).toEqual({ ok: false, error: 'invalid-code' })
    expect(d.claim).not.toHaveBeenCalled()
  })
})
