// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { handleAccountOp } from './accountOps'

function deps() {
  return { authenticate: vi.fn(async (token: string | null) => (token === 'ana' ? 'user-ana' : null)), deleteUser: vi.fn(async () => {}) }
}

describe('handleAccountOp', () => {
  it("deletes the caller's own account", async () => {
    const d = deps()
    expect(await handleAccountOp('ana', { op: 'delete', confirm: true }, d)).toEqual({ status: 200, body: { ok: true } })
    expect(d.deleteUser).toHaveBeenCalledWith('user-ana')
  })

  it('needs a session and the confirmation, and takes no user id from the app', async () => {
    const d = deps()
    expect((await handleAccountOp(null, { op: 'delete', confirm: true }, d)).status).toBe(401)
    expect((await handleAccountOp('ana', { op: 'delete' }, d)).status).toBe(400)
    expect((await handleAccountOp('ana', { op: 'other', confirm: true }, d)).status).toBe(400)
    await handleAccountOp('ana', { op: 'delete', confirm: true, userId: 'someone-else' }, d)
    expect(d.deleteUser).toHaveBeenCalledTimes(1)
    expect(d.deleteUser).toHaveBeenCalledWith('user-ana')
  })
})
