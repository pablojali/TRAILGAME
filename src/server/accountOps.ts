/**
 * The `account-ops` Edge Function's logic. `delete` (owner request, 19 December 2026; Google Play
 * requires it) deletes the caller's account for good: the Auth user, and with it, by the database's
 * cascades, the profile, career, races, equipment, coins, friends, visits, chat, Major entries and
 * rewards, analytics and the Play Games player. Only the caller's own account, from their session.
 */
export interface AccountOpsDeps {
  /** The caller's user id from their access token; null if not valid. */
  authenticate(token: string | null): Promise<string | null>
  /** Deletes the Auth user (service role). */
  deleteUser(userId: string): Promise<void>
}

export type AccountOpsResponse = { ok: true } | { ok: false; error: 'bad-request' | 'unauthorized' }

export interface AccountOpsResult {
  status: number
  body: AccountOpsResponse
}

export async function handleAccountOp(token: string | null, body: unknown, deps: AccountOpsDeps): Promise<AccountOpsResult> {
  const request = typeof body === 'object' && body !== null ? (body as { op?: unknown; confirm?: unknown }) : {}
  // The player confirmed in the app; a request without it is refused.
  if (request.op !== 'delete' || request.confirm !== true) return { status: 400, body: { ok: false, error: 'bad-request' } }
  const userId = await deps.authenticate(token)
  if (!userId) return { status: 401, body: { ok: false, error: 'unauthorized' } }
  await deps.deleteUser(userId)
  return { status: 200, body: { ok: true } }
}
