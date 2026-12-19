import type { ServerConfig } from './supabaseRest'
import type { PlayGamesDeps, PlayGamesPlayer, PlayGamesSession } from './playGames'

/**
 * Google and Supabase access for the `play-games` Edge Function, over plain HTTP. The OAuth client
 * secret and the service role key exist only in the function's environment.
 */
export interface PlayGamesConfig {
  /** The Play Games project id (Play Console > Play Games Services > Configuration). */
  appId: string
  /** The OAuth client of type "Web application" the app asks server codes for. */
  clientId: string
  clientSecret: string
}

/**
 * The address given to a Play Games account that has no email: it makes the account permanent (no
 * longer a guest), and Supabase signs another device in to it through an email link made by the
 * server (never sent). Not a real mailbox; the game never shows it.
 */
export const PLAY_GAMES_EMAIL_DOMAIN = 'players.trailmanager.invalid'

export function playGamesEmail(userId: string): string {
  return `${userId}@${PLAY_GAMES_EMAIL_DOMAIN}`
}

export function createPlayGamesDeps(supabase: ServerConfig, google: PlayGamesConfig): Omit<PlayGamesDeps, 'authenticate'> {
  const admin = {
    apikey: supabase.serviceRoleKey,
    Authorization: `Bearer ${supabase.serviceRoleKey}`,
    'Content-Type': 'application/json',
  }

  async function auth<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${supabase.url}/auth/v1/${path}`, { ...init, headers: { ...admin, ...(init.headers ?? {}) } })
    if (!response.ok) throw new Error(`Auth ${path.split('/')[0]} failed (${response.status}): ${await response.text()}`)
    return (await response.json()) as T
  }

  return {
    async player(code): Promise<PlayGamesPlayer | null> {
      // A Play Games server code is exchanged with an empty redirect address.
      const exchange = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: google.clientId,
          client_secret: google.clientSecret,
          grant_type: 'authorization_code',
          redirect_uri: '',
        }).toString(),
      })
      if (!exchange.ok) return null
      const { access_token: accessToken } = (await exchange.json()) as { access_token?: string }
      if (!accessToken) return null
      const bearer = { Authorization: `Bearer ${accessToken}` }
      // Google confirms the token is for this game and names its player.
      const verify = await fetch(`https://www.googleapis.com/games/v1/applications/${encodeURIComponent(google.appId)}/verify/`, {
        headers: bearer,
      })
      if (!verify.ok) return null
      const { player_id: playerId } = (await verify.json()) as { player_id?: string }
      if (typeof playerId !== 'string' || !playerId) return null
      let displayName: string | null = null
      try {
        const me = await fetch('https://www.googleapis.com/games/v1/players/me', { headers: bearer })
        if (me.ok) displayName = ((await me.json()) as { displayName?: string }).displayName ?? null
      } catch {
        // The name is only shown to the player.
      }
      return { playerId, displayName }
    },

    async claim(playerId, userId) {
      const response = await fetch(`${supabase.url}/rest/v1/rpc/play_games_claim`, {
        method: 'POST',
        headers: admin,
        body: JSON.stringify({ p_player: playerId, p_user: userId }),
      })
      if (!response.ok) throw new Error(`play_games_claim failed (${response.status}): ${await response.text()}`)
      const rows = (await response.json()) as { owner: string | null; created: boolean }[]
      const row = rows[0]
      return { owner: row?.owner ?? null, created: Boolean(row?.created) }
    },

    async markLinked(userId, playerId) {
      const user = await auth<{ email?: string | null; app_metadata?: Record<string, unknown> }>(`admin/users/${userId}`)
      await auth(`admin/users/${userId}`, {
        method: 'PUT',
        body: JSON.stringify({
          app_metadata: { ...(user.app_metadata ?? {}), play_games: playerId },
          ...(user.email ? {} : { email: playGamesEmail(userId), email_confirm: true }),
        }),
      })
    },

    async session(userId): Promise<PlayGamesSession> {
      const user = await auth<{ email?: string | null }>(`admin/users/${userId}`)
      let email = user.email || null
      if (!email) {
        // Linked before this address existed, or its email was removed: give it one now.
        email = playGamesEmail(userId)
        await auth(`admin/users/${userId}`, { method: 'PUT', body: JSON.stringify({ email, email_confirm: true }) })
      }
      // A sign-in link made here (Supabase does not send it), used at once to open a session.
      const link = await auth<{ hashed_token?: string; properties?: { hashed_token?: string } }>('admin/generate_link', {
        method: 'POST',
        body: JSON.stringify({ type: 'magiclink', email }),
      })
      const tokenHash = link.properties?.hashed_token ?? link.hashed_token
      if (!tokenHash) throw new Error('generate_link returned no token')
      const session = await auth<PlayGamesSession>('verify', {
        method: 'POST',
        headers: { apikey: supabase.anonKey, Authorization: `Bearer ${supabase.anonKey}` },
        body: JSON.stringify({ type: 'magiclink', token_hash: tokenHash }),
      })
      if (!session.access_token || !session.refresh_token) throw new Error('verify returned no session')
      return session
    },
  }
}
