import { afterEach, describe, expect, it, vi } from 'vitest'
import { FRAME_ANCESTORS, onRequest as lock, WRONG_KEY_DELAY_MS } from '../../functions/_middleware'
import { clearedCookies, cookieDomain, newSession, readCookies, sessionCookie, signedIn, validSession } from '../../studio-server/auth'
import { magicLinkTarget, STUDIO_URL } from './majorClient'

const KEY = 'correct-horse-battery-staple-42'
const OTHER_KEY = 'another-studio-key-of-24-chars'
const HOST = 'https://studio-trail.deuxdrapeaux.eu'

const req = (url: string, init: RequestInit & { cookie?: string } = {}) => {
  const { cookie, ...rest } = init
  return new Request(url.startsWith('http') ? url : `${HOST}${url}`, { ...rest, headers: cookie ? { cookie } : {} })
}
const next = vi.fn(async () => new Response('<!doctype html><title>Trail Studio</title>', { headers: { 'x-frame-options': 'DENY' } }))
const run = (request: Request, env: { STUDIO_KEY?: string } = { STUDIO_KEY: KEY }) => lock({ request, env, next })
const login = (key: string, url = '/studio-login') => req(url, { method: 'POST', body: new URLSearchParams({ key }) })

afterEach(() => {
  next.mockClear()
})

describe('studio session cookie (owner request, 21 December 2026)', () => {
  it('is <exp>.<hex HMAC-SHA256(key, "studio:<exp>")>, valid for 30 days', async () => {
    const now = Date.UTC(2026, 11, 21)
    const value = await newSession(KEY, now)
    const [exp, sig] = value.split('.')
    expect(Number(exp)).toBe(now / 1000 + 30 * 86400)
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const expected = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`studio:${exp}`)))
    expect(sig).toBe(Array.from(expected, (b) => b.toString(16).padStart(2, '0')).join(''))
    expect(await validSession(KEY, value, now)).toBe(true)
    expect(await validSession(KEY, value, now + 31 * 86400 * 1000)).toBe(false)
    expect(await validSession(OTHER_KEY, value, now)).toBe(false)
    expect(await validSession(KEY, `${exp}.${'0'.repeat(64)}`, now)).toBe(false)
    expect(await validSession(KEY, 'garbage', now)).toBe(false)
  })

  it('is shared by deuxdrapeaux.eu and its subdomains only', () => {
    expect(cookieDomain('deuxdrapeaux.eu')).toBe('deuxdrapeaux.eu')
    expect(cookieDomain('studio-trail.deuxdrapeaux.eu')).toBe('deuxdrapeaux.eu')
    expect(cookieDomain('Studio.DeuxDrapeaux.eu')).toBe('deuxdrapeaux.eu')
    expect(cookieDomain('trailgame-studio.pages.dev')).toBeUndefined()
    expect(cookieDomain('notdeuxdrapeaux.eu')).toBeUndefined()
    expect(cookieDomain('deuxdrapeaux.eu.evil.com')).toBeUndefined()
    expect(sessionCookie('v', 'deuxdrapeaux.eu')).toBe(
      'studio_session=v; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict; Domain=deuxdrapeaux.eu',
    )
    expect(sessionCookie('v', undefined)).toBe('studio_session=v; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict')
  })

  it('reads every cookie with the name: an old one without Domain may come first', async () => {
    const good = await newSession(KEY)
    const old = await newSession(OTHER_KEY)
    const request = req('/', { cookie: `theme=dark; studio_session=${old}; studio_session=${good}` })
    expect(readCookies(request, 'studio_session')).toEqual([old, good])
    expect(await signedIn(request, KEY)).toBe(true)
    expect(await signedIn(req('/', { cookie: `studio_session=${old}` }), KEY)).toBe(false)
  })
})

describe('Trail Studio lock (replaces Cloudflare Access)', () => {
  it('is shut (503) without STUDIO_KEY, or with a key shorter than 24 characters', async () => {
    const none = await run(req('/'), {})
    expect(none.status).toBe(503)
    expect(await run(req('/'), { STUDIO_KEY: 'short-key' }).then((r) => r.status)).toBe(503)
    expect(next).not.toHaveBeenCalled()
  })

  it('shows the key form without a session, with the hub allowed to frame it', async () => {
    const response = await run(req('/'))
    expect(response.status).toBe(401)
    expect(await response.text()).toContain('action="/studio-login"')
    expect(response.headers.get('content-security-policy')).toBe("frame-ancestors 'self' https://studio.deuxdrapeaux.eu")
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(next).not.toHaveBeenCalled()
  })

  it('waits 1.5 s and refuses a wrong key', async () => {
    const started = performance.now()
    const response = await run(login('wrong-key-wrong-key-wrong'))
    expect(WRONG_KEY_DELAY_MS).toBe(1500)
    expect(performance.now() - started).toBeGreaterThanOrEqual(WRONG_KEY_DELAY_MS - 20)
    expect(response.status).toBe(401)
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(await response.text()).toContain('Wrong key.')
    expect(next).not.toHaveBeenCalled()
  })

  it('signs in with the key: the cookie is shared on deuxdrapeaux.eu, host-only elsewhere', async () => {
    const response = await run(login(KEY))
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/')
    const cookie = response.headers.get('set-cookie')!
    expect(cookie).toMatch(
      /^studio_session=\d+\.[0-9a-f]{64}; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict; Domain=deuxdrapeaux\.eu$/,
    )

    const pagesDev = await run(login(KEY, 'https://trailgame-studio.pages.dev/studio-login'))
    expect(pagesDev.headers.get('set-cookie')).not.toContain('Domain=')

    const value = /studio_session=([^;]+)/.exec(cookie)![1]!
    const page = await run(req('/', { cookie: `studio_session=${value}` }))
    expect(page.status).toBe(200)
    expect(next).toHaveBeenCalledOnce()
    expect(page.headers.get('content-security-policy')).toBe(FRAME_ANCESTORS)
    expect(page.headers.get('x-frame-options')).toBeNull()
    expect(page.headers.get('x-robots-tag')).toBe('noindex, nofollow')
  })

  it('accepts the session made by the other studios with the same key', async () => {
    // studio.deuxdrapeaux.eu and Shelter's studio write the same value for the same key.
    const theirs = await newSession(KEY)
    expect((await run(req('/races', { cookie: `studio_session=${theirs}` }))).status).toBe(200)
  })

  it('signs out by removing the cookie with and without Domain', async () => {
    const response = await run(req('/studio-logout', { cookie: `studio_session=${await newSession(KEY)}` }))
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/studio-login')
    const cookies = response.headers.getSetCookie()
    expect(cookies).toEqual(clearedCookies('studio-trail.deuxdrapeaux.eu'))
    expect(cookies).toEqual([
      'studio_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict; Domain=deuxdrapeaux.eu',
      'studio_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict',
    ])
    expect(clearedCookies('trailgame-studio.pages.dev')).toEqual(['studio_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict'])
  })
})

describe('Majors magic link', () => {
  it('comes back to studio-trail.deuxdrapeaux.eu (this computer when developing)', () => {
    expect(STUDIO_URL).toBe('https://studio-trail.deuxdrapeaux.eu/')
    expect(magicLinkTarget({ hostname: 'trailgame-studio.pages.dev', origin: 'https://trailgame-studio.pages.dev', pathname: '/' })).toBe(
      STUDIO_URL,
    )
    expect(magicLinkTarget({ hostname: 'localhost', origin: 'http://localhost:5174', pathname: '/' })).toBe('http://localhost:5174/')
  })
})

describe('the public game', () => {
  it('sends only the Studio sign-in paths to the functions', async () => {
    const { default: routes } = await import('../../public/_routes.json')
    expect(routes).toEqual({ version: 1, include: ['/studio-login', '/studio-logout'], exclude: [] })
  })
})
