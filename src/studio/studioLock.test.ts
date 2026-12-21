import { afterEach, describe, expect, it, vi } from 'vitest'
import { forwardedPrefix, onRequest as lock, WRONG_KEY_DELAY_MS } from '../../functions/_middleware'
import { newSession, readCookies, sessionCookie, signedIn, validSession } from '../../studio-server/auth'
import { HUB_ORIGIN, magicLinkTarget } from './majorClient'

const KEY = 'correct-horse-battery-staple-42'
const OTHER_KEY = 'another-studio-key-of-24-chars'
const PAGES = 'https://trailgame-studio.pages.dev'
/** What the hub sends for studio.deuxdrapeaux.eu/trail/<rest>. */
const HUB_HEADERS = { 'x-forwarded-prefix': '/trail', 'x-forwarded-host': 'studio.deuxdrapeaux.eu' }

const req = (path: string, init: RequestInit & { cookie?: string; hub?: boolean } = {}) => {
  const { cookie, hub = true, ...rest } = init
  const headers: Record<string, string> = hub ? { ...HUB_HEADERS } : {}
  if (cookie) headers.cookie = cookie
  return new Request(`${PAGES}${path}`, { ...rest, headers })
}
const next = vi.fn(async () => new Response('<!doctype html><title>Trail Studio</title>'))
const assets = { fetch: vi.fn(async (request: Request) => new Response(`asset ${new URL(request.url).pathname}`)) }
const run = (request: Request, env: { STUDIO_KEY?: string } = { STUDIO_KEY: KEY }) =>
  lock({ request, env: { ...env, ASSETS: assets }, next })
const login = (key: string, hub = true) => req('/studio-login', { method: 'POST', body: new URLSearchParams({ key }), hub })
const signedInCookie = async () => `studio_session=${await newSession(KEY)}`

afterEach(() => {
  next.mockClear()
  assets.fetch.mockClear()
})

describe('studio session cookie (owner request, 22 December 2026)', () => {
  it('is <exp>.<hex HMAC-SHA256(key, "studio:<exp>")>, valid for 30 days', async () => {
    const now = Date.UTC(2026, 11, 22)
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

  it('has no Domain', () => {
    expect(sessionCookie('v')).toBe('studio_session=v; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict')
  })

  it('reads every cookie with the name', async () => {
    const good = await newSession(KEY)
    const other = await newSession(OTHER_KEY)
    const request = req('/', { cookie: `theme=dark; studio_session=${other}; studio_session=${good}` })
    expect(readCookies(request, 'studio_session')).toEqual([other, good])
    expect(await signedIn(request, KEY)).toBe(true)
    expect(await signedIn(req('/', { cookie: `studio_session=${other}` }), KEY)).toBe(false)
  })
})

describe('Trail Studio lock', () => {
  it('is shut (503) without STUDIO_KEY, or with a key shorter than 24 characters', async () => {
    expect((await run(req('/'), {})).status).toBe(503)
    expect((await run(req('/'), { STUDIO_KEY: 'short-key' })).status).toBe(503)
    expect(next).not.toHaveBeenCalled()
  })

  it('shows the key form to pages without a session, posting back through the hub', async () => {
    const response = await run(req('/races'))
    expect(response.status).toBe(401)
    const html = await response.text()
    expect(html).toContain('action="/trail/studio-login"')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('content-security-policy')).toBeNull()
    expect(response.headers.get('x-frame-options')).toBeNull()
    // Straight on pages.dev, without the hub.
    expect(await (await run(req('/', { hub: false }))).text()).toContain('action="/studio-login"')
    expect(next).not.toHaveBeenCalled()
  })

  it('answers the API with 401 JSON without a session', async () => {
    const response = await run(req('/api/anything'))
    expect(response.status).toBe(401)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(await response.json()).toEqual({ error: 'Sign in first.' })
  })

  it('only trusts a plain path as the hub prefix', () => {
    const withPrefix = (value: string) => new Request(PAGES, { headers: { 'x-forwarded-prefix': value } })
    expect(forwardedPrefix(withPrefix('/trail'))).toBe('/trail')
    expect(forwardedPrefix(withPrefix('"><script>'))).toBe('')
    expect(forwardedPrefix(withPrefix('//evil.com'))).toBe('')
    expect(forwardedPrefix(new Request(PAGES))).toBe('')
  })

  it('waits 1.5 s and refuses a wrong key', async () => {
    expect(WRONG_KEY_DELAY_MS).toBe(1500)
    const started = performance.now()
    const response = await run(login('wrong-key-wrong-key-wrong'))
    expect(performance.now() - started).toBeGreaterThanOrEqual(WRONG_KEY_DELAY_MS - 20)
    expect(response.status).toBe(401)
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(await response.text()).toContain('Wrong key.')
  })

  it('signs in with the key and opens the Studio', async () => {
    const response = await run(login(KEY))
    expect(response.status).toBe(303)
    // The hub turns it into /trail/.
    expect(response.headers.get('location')).toBe('/')
    const cookie = response.headers.get('set-cookie')!
    expect(cookie).toMatch(/^studio_session=\d+\.[0-9a-f]{64}; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict$/)

    const value = /studio_session=([^;]+)/.exec(cookie)![1]!
    const page = await run(req('/', { cookie: `studio_session=${value}` }))
    expect(page.status).toBe(200)
    expect(next).toHaveBeenCalledOnce()
    expect(page.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    expect(page.headers.get('content-security-policy')).toBeNull()
  })

  it('accepts the session the hub makes with the same key', async () => {
    const response = await run(req('/assets/index.js', { cookie: await signedInCookie() }))
    expect(response.status).toBe(200)
    expect(next).toHaveBeenCalledOnce()
  })

  it('serves /trail/... straight on pages.dev from the files at /...', async () => {
    const response = await run(req('/trail/assets/index.js', { cookie: await signedInCookie(), hub: false }))
    expect(await response.text()).toBe('asset /assets/index.js')
    expect(next).not.toHaveBeenCalled()
    const logout = await run(req('/trail/studio-logout', { hub: false }))
    expect(logout.status).toBe(303)
  })

  it('signs out', async () => {
    const response = await run(req('/studio-logout', { cookie: await signedInCookie() }))
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/studio-login')
    expect(response.headers.getSetCookie()).toEqual(['studio_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict'])
  })
})

describe('Majors magic link', () => {
  it('comes back to studio.deuxdrapeaux.eu/trail/ (this computer when developing)', () => {
    expect(magicLinkTarget({ hostname: 'studio.deuxdrapeaux.eu', origin: HUB_ORIGIN }, '/trail/')).toBe(
      'https://studio.deuxdrapeaux.eu/trail/',
    )
    expect(magicLinkTarget({ hostname: 'trailgame-studio.pages.dev', origin: PAGES }, '/trail/')).toBe(
      'https://studio.deuxdrapeaux.eu/trail/',
    )
    expect(magicLinkTarget({ hostname: 'localhost', origin: 'http://localhost:5174' }, '/trail/')).toBe('http://localhost:5174/trail/')
  })
})

describe('the public game', () => {
  it('sends only the Studio sign-in paths to the functions', async () => {
    const { default: routes } = await import('../../public/_routes.json')
    expect(routes).toEqual({ version: 1, include: ['/studio-login', '/studio-logout'], exclude: [] })
  })
})
