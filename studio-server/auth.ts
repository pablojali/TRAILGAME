/**
 * Key login for Trail Studio (owner request, 21 December 2026; it replaces Cloudflare Access). The
 * key is the STUDIO_KEY secret of the trailgame-studio Pages project; entering it sets a signed
 * session cookie. The cookie is the same as the other studios' (studio.deuxdrapeaux.eu and
 * Shelter's): on deuxdrapeaux.eu it is shared by the whole domain, so one key opens all three.
 * Kept outside `functions/` because every file there becomes a route.
 */

export const COOKIE = 'studio_session'
export const SESSION_DAYS = 30
/** Keys shorter than this are refused outright: the site would be too easy to guess into. */
export const MIN_KEY_LENGTH = 24
/** The domain whose studios share one session. */
export const SHARED_DOMAIN = 'deuxdrapeaux.eu'

const encoder = new TextEncoder()

async function hmac(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', encoder.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, encoder.encode(message)))
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Compares without stopping at the first difference, so timing reveals nothing. */
export async function sameSecret(a: string, b: string): Promise<boolean> {
  const salt = crypto.getRandomValues(new Uint8Array(16)).join('.')
  const [x, y] = await Promise.all([hmac(salt, a), hmac(salt, b)])
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i)
  return diff === 0
}

/** A session cookie value: `<exp>.<hex HMAC-SHA256(key, "studio:<exp>")>`, exp in Unix seconds. */
export async function newSession(key: string, now = Date.now()): Promise<string> {
  const exp = Math.floor(now / 1000) + SESSION_DAYS * 86400
  return `${String(exp)}.${await hmac(key, `studio:${String(exp)}`)}`
}

export async function validSession(key: string, value: string | undefined, now = Date.now()): Promise<boolean> {
  if (!value) return false
  const [exp, sig, extra] = value.split('.')
  if (!exp || !sig || extra !== undefined || !/^\d+$/.test(exp) || Number(exp) * 1000 < now) return false
  return sameSecret(sig, await hmac(key, `studio:${exp}`))
}

/** Every value of the cookie `name`: an old one without Domain can sit next to the shared one. */
export function readCookies(request: Request, name: string): string[] {
  const header = request.headers.get('cookie') ?? ''
  const values: string[] = []
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) values.push(v.join('='))
  }
  return values
}

/** deuxdrapeaux.eu for that domain and its subdomains; none elsewhere (pages.dev, localhost). */
export function cookieDomain(hostname: string): string | undefined {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  return host === SHARED_DOMAIN || host.endsWith(`.${SHARED_DOMAIN}`) ? SHARED_DOMAIN : undefined
}

export function sessionCookie(value: string, domain: string | undefined, maxAge = SESSION_DAYS * 86400): string {
  return `${COOKIE}=${value}; Path=/; Max-Age=${String(maxAge)}; HttpOnly; Secure; SameSite=Strict${domain ? `; Domain=${domain}` : ''}`
}

/** Sign-out: removes the shared cookie and any old one without Domain. */
export function clearedCookies(hostname: string): string[] {
  const domain = cookieDomain(hostname)
  return domain ? [sessionCookie('', domain, 0), sessionCookie('', undefined, 0)] : [sessionCookie('', undefined, 0)]
}

/** Whether any of the request's session cookies is valid for this key. */
export async function signedIn(request: Request, key: string, now = Date.now()): Promise<boolean> {
  for (const value of readCookies(request, COOKIE)) {
    if (await validSession(key, value, now)) return true
  }
  return false
}
