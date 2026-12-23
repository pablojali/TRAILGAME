import { MIN_KEY_LENGTH, newSession, sameSecret, sessionCookie, signedIn } from '../studio-server/auth'
import { handleStudioApi, type StudioEnv } from '../studio-server/api'

/**
 * The lock on Trail Studio (owner request, 22 December 2026): every
 * request needs a session, which you get by entering the key (the STUDIO_KEY secret of the
 * trailgame-studio Pages project) at /studio-login, or from the studios hub. A deployment without
 * STUDIO_KEY (a first deploy, a preview, the game) is shut rather than open.
 *
 * The Studio lives at studio.deuxdrapeaux.eu/trail/: the hub sends /trail/<rest> here as /<rest>
 * (with x-forwarded-prefix: /trail) and turns our `Location: /x` into /trail/x. The build's base is
 * /trail/, so on trailgame-studio.pages.dev itself the /trail/ prefix is taken off here.
 *
 * The game's build ships a `_routes.json` that sends only /studio-login and /studio-logout here, so
 * the public game never runs this.
 */

interface Env extends StudioEnv {
  /** The static files (Cloudflare Pages). */
  ASSETS?: { fetch(request: Request): Promise<Response> }
}

interface Context {
  request: Request
  env: Env
  next: () => Promise<Response>
}

/** How long a wrong key waits, to slow down guessing. */
export const WRONG_KEY_DELAY_MS = 1500
/** The Studio's base in the build (vite.studio.config.ts). */
export const BASE = '/trail'

const PRIVATE = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' }

export async function onRequest({ request, env, next }: Context): Promise<Response> {
  const key = env.STUDIO_KEY
  const url = new URL(request.url)
  if (!key) return text('Studio key not configured (set STUDIO_KEY and redeploy).', 503)
  if (key.length < MIN_KEY_LENGTH) return text(`STUDIO_KEY is too short: use at least ${String(MIN_KEY_LENGTH)} characters.`, 503)

  // Straight on pages.dev the browser asks for /trail/...: the files are at /...
  const unprefixed = url.pathname === BASE ? '/' : url.pathname.startsWith(`${BASE}/`) ? url.pathname.slice(BASE.length) : null
  const path = unprefixed ?? url.pathname
  const prefix = forwardedPrefix(request)

  if (path === '/studio-login' && request.method === 'POST') {
    const form = await request.formData().catch(() => null)
    const entered = form?.get('key')
    if (typeof entered !== 'string' || !(await sameSecret(entered, key))) {
      await new Promise((resolve) => setTimeout(resolve, WRONG_KEY_DELAY_MS))
      return loginPage(prefix, 'wrong', 401)
    }
    return redirect('/', sessionCookie(await newSession(key)))
  }
  if (path === '/studio-logout') return redirect('/studio-login', sessionCookie('', 0))

  if (!(await signedIn(request, key))) {
    if (path.startsWith('/api/')) return Response.json({ error: 'Sign in first.' }, { status: 401, headers: PRIVATE })
    return loginPage(prefix, null, 401)
  }
  if (path === '/studio-login') return redirect('/', null)

  // Straight on pages.dev the API is asked for at /trail/api/studio/...: the static files cannot
  // answer it, so it is run from here (through the hub it arrives as /api/studio/... and the
  // function answers).
  if (unprefixed !== null && path.startsWith('/api/studio/')) {
    return handleStudioApi(request, env, path.slice('/api/studio/'.length))
  }

  let response: Response
  if (unprefixed !== null && env.ASSETS) {
    const inner = new URL(url)
    inner.pathname = unprefixed
    response = await env.ASSETS.fetch(new Request(inner, request))
  } else {
    response = await next()
  }
  const out = new Response(response.body, response)
  out.headers.set('x-robots-tag', PRIVATE['x-robots-tag'])
  return out
}

/** The hub's path prefix (e.g. /trail), so the login form posts back through the hub. */
export function forwardedPrefix(request: Request): string {
  const value = request.headers.get('x-forwarded-prefix')?.trim() ?? ''
  return /^(\/[A-Za-z0-9_-]+)+$/.test(value) ? value : ''
}

function redirect(location: string, cookie: string | null): Response {
  const headers = new Headers({ location, ...PRIVATE })
  if (cookie) headers.set('set-cookie', cookie)
  return new Response(null, { status: 303, headers })
}

function text(body: string, status: number): Response {
  return new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...PRIVATE } })
}

function loginPage(prefix: string, error: 'wrong' | null, status: number): Response {
  const message = error === 'wrong' ? '<p class="err">Wrong key.</p>' : ''
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Trail Studio · sign in</title>
<style>
  body{margin:0;min-height:calc(100vh - var(--dd-studio-bar, 0px));display:grid;place-items:center;background:#0f1012;color:#e4e1da;font:15px system-ui,sans-serif}
  form{display:flex;flex-direction:column;gap:12px;width:min(340px,90vw);padding:28px;background:#16181b;border:1px solid #2a2e33;border-radius:8px}
  h1{margin:0;font-size:18px;letter-spacing:.08em;text-transform:uppercase;color:#d98a2b}
  p{margin:0;color:#a3a6aa;font-size:13px}
  input{padding:10px;font:inherit;color:#e4e1da;background:#0f1012;border:1px solid #3a3f46;border-radius:4px}
  input:focus{outline:none;border-color:#d98a2b}
  button{padding:10px;font:inherit;font-weight:600;color:#0f1012;background:#d98a2b;border:0;border-radius:4px;cursor:pointer}
  .err{color:#c4553f}
</style></head>
<body><form method="post" action="${prefix}/studio-login">
  <h1>Trail Studio</h1><p>Private. Enter the studio key.</p>${message}
  <input type="password" name="key" autocomplete="current-password" autofocus required aria-label="Studio key">
  <button type="submit">Enter</button>
</form></body></html>`
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...PRIVATE } })
}
