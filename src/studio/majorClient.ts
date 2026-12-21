import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Trail Studio's own Supabase session (Sunday Major administration, owner decisions of 10
 * November 2026). The owner signs in with the game account's email (a magic link back to the
 * Studio). The admin rights are checked by the Edge Function `major-ops`, never here. Only the
 * public URL and publishable key are used: a secret key never reaches a browser.
 */
const URL_FALLBACK = 'https://zalyfrjfmsirvsrkdroy.supabase.co'
// The project's publishable key: public by design (the game ships it too).
const KEY_FALLBACK = 'sb_publishable_8F35wEJwbrsdHfZWVud-Ew_L7Lvk-NL'

let client: SupabaseClient | null = null

export function majorClient(): SupabaseClient {
  client ??= createClient(import.meta.env.VITE_SUPABASE_URL || URL_FALLBACK, import.meta.env.VITE_SUPABASE_ANON_KEY || KEY_FALLBACK, {
    auth: { storageKey: 'trailgame.studio.supabase', persistSession: true, detectSessionInUrl: true },
  })
  return client
}

export async function currentSession(): Promise<Session | null> {
  return (await majorClient().auth.getSession()).data.session
}

/** The studios hub's address (22 December 2026): Trail Studio is opened there, under its base. */
export const HUB_ORIGIN = 'https://studio.deuxdrapeaux.eu'

/**
 * Where a magic link returns: the hub's host with the Studio's base (/trail/), whatever address
 * the Studio was opened at (trailgame-studio.pages.dev is not in Supabase's Redirect URLs). On this
 * computer while developing, this local server with the base.
 */
export function magicLinkTarget(
  location: Pick<Location, 'hostname' | 'origin'> = window.location,
  base = import.meta.env.BASE_URL,
): string {
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1'
  return `${local ? location.origin : HUB_ORIGIN}${base}`
}

export async function sendMagicLink(email: string): Promise<string | null> {
  const { error } = await majorClient().auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: magicLinkTarget() },
  })
  return error ? error.message : null
}

export async function signOut(): Promise<void> {
  await majorClient().auth.signOut()
}

export type MajorCall = { ok: true; [key: string]: unknown } | { ok: false; error: string }

/** One request to `major-ops`; the session's token goes with it. */
export async function majorOps(body: Record<string, unknown>): Promise<MajorCall> {
  const { data, error } = await majorClient().functions.invoke('major-ops', { body })
  if (!error) return data as MajorCall
  // An error status still carries the server's answer.
  const response = (error as { context?: Response }).context
  if (response && typeof response.json === 'function') {
    try {
      return (await response.json()) as MajorCall
    } catch {
      // Not JSON.
    }
  }
  return { ok: false, error: 'network' }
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
  return majorClient().storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl
}

/** Uploads a file with a one-time token from `major-ops` (the admin check happened there). */
export async function uploadMedia(path: string, token: string, file: Blob, contentType: string): Promise<string | null> {
  const { error } = await majorClient().storage.from(MEDIA_BUCKET).uploadToSignedUrl(path, token, file, { contentType })
  return error ? error.message : null
}
