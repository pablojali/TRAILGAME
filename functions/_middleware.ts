import { clearedCookies, cookieDomain, MIN_KEY_LENGTH, newSession, sameSecret, sessionCookie, signedIn } from '../studio-server/auth'

/**
 * The lock on Trail Studio (owner request, 21 December 2026; it replaces Cloudflare Access): every
 * request needs a session, which you get by entering the key (the STUDIO_KEY secret of the
 * trailgame-studio Pages project) at /studio-login. The game's build ships a `_routes.json` that
 * sends only /studio-login and /studio-logout here, so on the public game nothing else runs this. A
 * deployment without STUDIO_KEY (a first deploy, a preview, the game) is shut rather than open.
 */

interface Env {
  STUDIO_KEY?: string
}

interface Context {
  request: Request
  env: Env
  next: () => Promise<Response>
}

/** The hub (studio.deuxdrapeaux.eu) may show the Studio in a frame; nobody else may. */
export const FRAME_ANCESTORS = "frame-ancestors 'self' https://studio.deuxdrapeaux.eu"
/** How long a wrong key waits, to slow down guessing. */
export const WRONG_KEY_DELAY_MS = 1500

const PRIVATE = {
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex, nofollow',
  'content-security-policy': FRAME_ANCESTORS,
}

export async function onRequest({ request, env, next }: Context): Promise<Response> {
  const key = env.STUDIO_KEY
  const url = new URL(request.url)
  if (!key) return text('Studio key not configured (set STUDIO_KEY and redeploy).', 503)
  if (key.length < MIN_KEY_LENGTH) return loginPage('short', 503)

  if (url.pathname === '/studio-login' && request.method === 'POST') {
    const form = await request.formData().catch(() => null)
    const entered = form?.get('key')
    if (typeof entered !== 'string' || !(await sameSecret(entered, key))) {
      await new Promise((resolve) => setTimeout(resolve, WRONG_KEY_DELAY_MS))
      return loginPage('wrong', 401)
    }
    return redirect('/', [sessionCookie(await newSession(key), cookieDomain(url.hostname))])
  }
  if (url.pathname === '/studio-logout') return redirect('/studio-login', clearedCookies(url.hostname))

  if (!(await signedIn(request, key))) return loginPage(null, 401)
  if (url.pathname === '/studio-login') return redirect('/', [])
  const response = await next()
  const out = new Response(response.body, response)
  out.headers.set('x-robots-tag', PRIVATE['x-robots-tag'])
  out.headers.set('content-security-policy', FRAME_ANCESTORS)
  out.headers.delete('x-frame-options')
  return out
}

function redirect(location: string, cookies: string[]): Response {
  const headers = new Headers({ location, ...PRIVATE })
  for (const cookie of cookies) headers.append('set-cookie', cookie)
  return new Response(null, { status: 303, headers })
}

function text(body: string, status: number): Response {
  return new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...PRIVATE } })
}

function loginPage(error: 'wrong' | 'short' | null, status: number): Response {
  const message =
    error === 'wrong'
      ? '<p class="err">Wrong key.</p>'
      : error === 'short'
        ? `<p class="err">STUDIO_KEY is too short: use at least ${String(MIN_KEY_LENGTH)} characters.</p>`
        : ''
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Trail Studio · sign in</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f1012;color:#e4e1da;font:15px system-ui,sans-serif}
  form{display:flex;flex-direction:column;gap:12px;width:min(340px,90vw);padding:28px;background:#16181b;border:1px solid #2a2e33;border-radius:8px}
  h1{margin:0;font-size:18px;letter-spacing:.08em;text-transform:uppercase;color:#d98a2b}
  p{margin:0;color:#a3a6aa;font-size:13px}
  input{padding:10px;font:inherit;color:#e4e1da;background:#0f1012;border:1px solid #3a3f46;border-radius:4px}
  input:focus{outline:none;border-color:#d98a2b}
  button{padding:10px;font:inherit;font-weight:600;color:#0f1012;background:#d98a2b;border:0;border-radius:4px;cursor:pointer}
  .err{color:#c4553f}
</style></head>
<body><form method="post" action="/studio-login">
  <h1>Trail Studio</h1><p>Private. Enter the studio key.</p>${message}
  <input type="password" name="key" autocomplete="current-password" autofocus required aria-label="Studio key">
  <button type="submit">Enter</button>
</form></body></html>`
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...PRIVATE } })
}
