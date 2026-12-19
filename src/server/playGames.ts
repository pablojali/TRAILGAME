/**
 * Signing in with Google Play Games (owner decision, 19 December 2026), the logic of the
 * `play-games` Edge Function. The Android app sends a one-time server code from Play Games; the
 * server exchanges it with Google (with the game's own OAuth client, whose secret only the function
 * has) and learns the Play Games player. Then:
 *
 * - a player seen for the first time is tied to the caller's account (usually the anonymous guest
 *   the app started with), which keeps its user id, profile and career: `linked`;
 * - a player already tied to the caller's account: `same`;
 * - a player tied to another account (a new phone, a reinstall): the server signs this device in to
 *   that account and returns its session: `switch`. The app then reloads as that account and, if
 *   this device holds a different career, asks which one to keep (ConflictDialog).
 *
 * The player id never comes from the app, only from Google. One account holds at most one player.
 */

export interface PlayGamesPlayer {
  playerId: string
  displayName: string | null
}

export interface PlayGamesSession {
  access_token: string
  refresh_token: string
  expires_in?: number
  token_type?: string
}

export interface PlayGamesDeps {
  /** The caller's user id from their access token; null if not valid. */
  authenticate(token: string | null): Promise<string | null>
  /** Exchanges the server code with Google; null when Google refuses it (used, expired, forged). */
  player(code: string): Promise<PlayGamesPlayer | null>
  /**
   * Ties the player to the user unless it already belongs to someone. `owner`: the account the
   * player belongs to now, or null when this user already holds another player; `created`: tied now.
   */
  claim(playerId: string, userId: string): Promise<{ owner: string | null; created: boolean }>
  /** Marks the account as signed in with Play Games (its app metadata), after a new link. */
  markLinked(userId: string, playerId: string): Promise<void>
  /** A fresh session for an account (the device switches to it). */
  session(userId: string): Promise<PlayGamesSession>
}

export type PlayGamesResponse =
  | { ok: true; result: 'linked' | 'same'; playerName: string | null }
  | { ok: true; result: 'switch'; playerName: string | null; session: PlayGamesSession }
  | { ok: false; error: 'bad-request' | 'unauthorized' | 'invalid-code' | 'other-player' }

/** Play Games server codes are short; anything else is refused before Google is asked. */
const CODE = /^[\w./~+-]{10,512}$/

export interface PlayGamesResult {
  status: number
  body: PlayGamesResponse
}

export async function handlePlayGames(token: string | null, body: unknown, deps: PlayGamesDeps): Promise<PlayGamesResult> {
  const reply = (status: number, response: PlayGamesResponse): PlayGamesResult => ({ status, body: response })
  const code = typeof body === 'object' && body !== null ? (body as { code?: unknown }).code : undefined
  if (typeof code !== 'string' || !CODE.test(code)) return reply(400, { ok: false, error: 'bad-request' })
  const userId = await deps.authenticate(token)
  if (!userId) return reply(401, { ok: false, error: 'unauthorized' })
  const player = await deps.player(code)
  if (!player) return reply(400, { ok: false, error: 'invalid-code' })
  const { owner, created } = await deps.claim(player.playerId, userId)
  if (!owner) return reply(409, { ok: false, error: 'other-player' })
  if (owner !== userId) {
    return reply(200, { ok: true, result: 'switch', playerName: player.displayName, session: await deps.session(owner) })
  }
  if (created) await deps.markLinked(userId, player.playerId)
  return reply(200, { ok: true, result: created ? 'linked' : 'same', playerName: player.displayName })
}
