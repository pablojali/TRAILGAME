import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { apiUrl } from './github'

/**
 * Trail Studio's administration (Sunday Majors, Analysis, Chat) since 23 December 2026 (owner
 * request): no sign-in of its own. The Studio's server calls Supabase with the project's secret key
 * (studio-server/supabase.ts); this browser only reaches the Studio's API, behind the studio key.
 * The public URL and publishable key below serve the Majors' pictures and the one-time uploads
 * `major-ops` signs: public by design (the game ships them too).
 */
const URL_FALLBACK = 'https://zalyfrjfmsirvsrkdroy.supabase.co'
const KEY_FALLBACK = 'sb_publishable_8F35wEJwbrsdHfZWVud-Ew_L7Lvk-NL'

let client: SupabaseClient | null = null

/** Storage only: no session, nothing kept in this browser. */
function storageClient(): SupabaseClient {
  client ??= createClient(import.meta.env.VITE_SUPABASE_URL || URL_FALLBACK, import.meta.env.VITE_SUPABASE_ANON_KEY || KEY_FALLBACK, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return client
}

export type MajorCall = { ok: true; [key: string]: unknown } | { ok: false; error: string }

/** One request to `major-ops`, through the Studio's server (which adds the secret key). */
export async function majorOps(body: Record<string, unknown>): Promise<MajorCall> {
  try {
    const response = await fetch(apiUrl('supabase/major-ops'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const answer = (await response.json().catch(() => null)) as MajorCall | { error?: string } | null
    if (answer && 'ok' in answer) return answer
    return { ok: false, error: response.status === 401 ? 'not-signed-in' : response.status === 503 ? 'not-configured' : 'network' }
  } catch {
    return { ok: false, error: 'network' }
  }
}

/** One of the Studio's database functions (studio_analytics*, chat_admin_*), through the server. */
export async function studioRpc<T>(name: string, args?: Record<string, unknown>): Promise<{ data: T | null; error: string }> {
  try {
    const response = await fetch(apiUrl(`supabase/rpc/${name}`), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(args ?? {}),
    })
    const body: unknown = await response.json().catch(() => null)
    if (response.ok) return { data: body as T, error: '' }
    const message = (body as { message?: string; error?: string } | null)?.message ?? (body as { error?: string } | null)?.error
    return { data: null, error: message ?? `status ${String(response.status)}` }
  } catch {
    return { data: null, error: 'network' }
  }
}

/** "Sun, 15 Nov 2026, 18:00 UTC · Sun 15:00 local time". */
export function bothTimes(iso: string): string {
  const date = new Date(iso)
  const utc = date.toLocaleString('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
  const local = date.toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', weekday: 'short' })
  return `${utc} UTC · ${local} local time`
}

const MEDIA_BUCKET = 'major-media'

/** The public address of a Major's banner or clip. */
export function mediaUrl(path: string): string {
  return storageClient().storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl
}

/** Uploads a file with a one-time token from `major-ops` (the admin check happened there). */
export async function uploadMedia(path: string, token: string, file: Blob, contentType: string): Promise<string | null> {
  const { error } = await storageClient().storage.from(MEDIA_BUCKET).uploadToSignedUrl(path, token, file, { contentType })
  return error ? error.message : null
}
