/**
 * Trail Studio's administration on the server (owner request, 23 December 2026): Analysis, the
 * chat moderation and the Sunday Majors are reached with the project's secret key (the
 * SUPABASE_SECRET_KEY secret of the trailgame-studio Pages project), which never reaches a browser.
 * There is no email login any more: the studio key is the only way in.
 *
 * - The database's Studio functions (`studio_analytics*`, `chat_admin_*`) run only for the
 *   service role (migration 20261223090000_studio_service_role.sql).
 * - The Majors' administration goes through the Edge Function `major-ops`, which accepts a request
 *   carrying this key in `x-studio-key` (checked against the database) as the Studio.
 */

export interface SupabaseConfig {
  url: string
  secretKey: string
}

/** The database functions the Studio may call, and nothing else. */
export const STUDIO_RPCS = new Set([
  'studio_analytics',
  'studio_analytics_player',
  'studio_analytics_exclude',
  'chat_admin_reports',
  'chat_admin_resolve',
  'chat_admin_bans',
  'chat_admin_unban',
  'chat_admin_words',
  'chat_admin_set_words',
  'studio_founder_window',
  'studio_set_founder_window',
])

export function cleanUrl(value: string | undefined): string {
  return (value ?? '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\/+$/, '')
}

export function supabase(config: SupabaseConfig, fetcher: typeof fetch = fetch) {
  return {
    /** One allowed database function; its answer as PostgREST gives it. */
    async rpc(name: string, args: unknown): Promise<{ status: number; body: unknown }> {
      const response = await fetcher(`${config.url}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { apikey: config.secretKey, 'content-type': 'application/json' },
        body: JSON.stringify(args ?? {}),
      })
      const body: unknown = await response.json().catch(() => null)
      return { status: response.status, body }
    },

    /** One request to `major-ops` as the Studio. */
    async majorOps(body: unknown): Promise<{ status: number; body: unknown }> {
      const response = await fetcher(`${config.url}/functions/v1/major-ops`, {
        method: 'POST',
        headers: { apikey: config.secretKey, 'x-studio-key': config.secretKey, 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      })
      const answer: unknown = await response.json().catch(() => ({ ok: false, error: 'server-error' }))
      return { status: response.status, body: answer }
    },
  }
}
