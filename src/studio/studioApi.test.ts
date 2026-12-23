import { describe, expect, it, vi } from 'vitest'
import { onRequest as apiRoute } from '../../functions/api/studio/[[route]]'
import { onRequest as lock } from '../../functions/_middleware'
import { handleStudioApi, type StudioEnv } from '../../studio-server/api'
import { newSession } from '../../studio-server/auth'
import { readProposal, studioBranch } from '../../studio-server/github'

const KEY = 'correct-horse-battery-staple-42'
const ENV: StudioEnv = {
  STUDIO_KEY: KEY,
  GITHUB_TOKEN: 'github_pat_server_only',
  GITHUB_REPO: 'pablojali/TRAILGAME',
  GITHUB_BRANCH: 'main',
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_SECRET_KEY: 'sb_secret_server_only',
}
const ORIGIN = 'https://trailgame-studio.pages.dev'

async function request(path: string, init: RequestInit & { session?: boolean } = {}) {
  const { session = true, ...rest } = init
  const headers = new Headers(rest.headers)
  if (session) headers.set('cookie', `studio_session=${await newSession(KEY)}`)
  return new Request(`${ORIGIN}/api/studio/${path}`, { ...rest, headers })
}

/** A fake GitHub and Supabase that records what the server sent. */
function fakeServers() {
  const calls: { url: string; method: string; headers: Headers; body: string | null }[] = []
  const fetcher = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    calls.push({ url, method: init.method ?? 'GET', headers: new Headers(init.headers), body: typeof init.body === 'string' ? init.body : null })
    if (url.endsWith('/contents/src/data/races.csv?ref=main')) return new Response('id,name\n')
    if (url.includes('/pulls/7') && (init.method ?? 'GET') === 'GET') {
      return Response.json({ number: 7, title: 't', html_url: 'u', head: { ref: 'studio/20261223-101500', sha: 'a'.repeat(40) }, base: { ref: 'main' }, state: 'open' })
    }
    if (url.includes('/pulls/8') && (init.method ?? 'GET') === 'GET') {
      return Response.json({ number: 8, title: 't', html_url: 'u', head: { ref: 'feature/other', sha: 'b'.repeat(40) }, base: { ref: 'main' }, state: 'open' })
    }
    if (url.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: 'c'.repeat(40) } })
    if (url.includes('/git/commits/')) return Response.json({ tree: { sha: 'd'.repeat(40) } })
    if (url.endsWith('/git/trees') || url.endsWith('/git/commits')) return Response.json({ sha: 'e'.repeat(40) })
    if (url.endsWith('/pulls') && init.method === 'POST') {
      const { head } = JSON.parse(String(init.body)) as { head: string }
      return Response.json({ number: 9, title: 't', html_url: 'u', head: { ref: head, sha: 'e'.repeat(40) }, base: { ref: 'main' }, state: 'open' })
    }
    if (url.endsWith('/pulls/9')) {
      return Response.json({ number: 9, title: 't', html_url: 'u', head: { ref: 'studio/20261223-101500', sha: 'e'.repeat(40) }, base: { ref: 'main' }, state: 'open' })
    }
    if (url.endsWith('/check-runs')) return Response.json({ check_runs: [] })
    if (url.endsWith('/rest/v1/rpc/studio_analytics')) return Response.json({ players: 3 })
    if (url.endsWith('/functions/v1/major-ops')) return Response.json({ ok: true, events: [] })
    return Response.json({})
  })
  return { calls, fetcher: fetcher as unknown as typeof fetch }
}

describe('Trail Studio API (owner request, 23 December 2026)', () => {
  it('without a session: 401, and nothing reaches GitHub or Supabase', async () => {
    const { calls, fetcher } = fakeServers()
    for (const path of ['info', 'github/file?path=src/data/races.csv', 'github/proposals', 'supabase/rpc/studio_analytics']) {
      const method = path.startsWith('supabase') ? 'POST' : 'GET'
      const response = await handleStudioApi(await request(path, { session: false, method }), ENV, path.split('?')[0]!, fetcher)
      expect(response.status).toBe(401)
    }
    // A session made with another key is no session.
    const forged = new Request(`${ORIGIN}/api/studio/info`, { headers: { cookie: `studio_session=${await newSession('another-studio-key-of-24-chars')}` } })
    expect((await handleStudioApi(forged, ENV, 'info', fetcher)).status).toBe(401)
    expect(calls).toEqual([])
  })

  it('without its variables: 503 (shut, never open)', async () => {
    const { calls, fetcher } = fakeServers()
    expect((await handleStudioApi(await request('info'), { ...ENV, STUDIO_KEY: undefined }, 'info', fetcher)).status).toBe(503)
    const noGitHub = { ...ENV, GITHUB_TOKEN: undefined }
    expect((await handleStudioApi(await request('github/file?path=src/data/races.csv'), noGitHub, 'github/file', fetcher)).status).toBe(503)
    expect((await handleStudioApi(await request('github/proposals'), { ...ENV, GITHUB_REPO: '' }, 'github/proposals', fetcher)).status).toBe(503)
    const noSupabase = { ...ENV, SUPABASE_SECRET_KEY: undefined }
    expect((await handleStudioApi(await request('supabase/rpc/studio_analytics', { method: 'POST', body: '{}' }), noSupabase, 'supabase/rpc/studio_analytics', fetcher)).status).toBe(503)
    expect((await handleStudioApi(await request('supabase/major-ops', { method: 'POST', body: '{}' }), { ...ENV, SUPABASE_URL: undefined }, 'supabase/major-ops', fetcher)).status).toBe(503)
    expect(calls).toEqual([])
  })

  it('with a session: reads GitHub with the server token', async () => {
    const { calls, fetcher } = fakeServers()
    const response = await handleStudioApi(await request('github/file?path=src/data/races.csv'), ENV, 'github/file', fetcher)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ text: 'id,name\n' })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('https://api.github.com/repos/pablojali/TRAILGAME/contents/src/data/races.csv?ref=main')
    expect(calls[0]!.headers.get('authorization')).toBe('Bearer github_pat_server_only')
    // Never a path out of the repository.
    expect((await handleStudioApi(await request('github/file?path=../secrets'), ENV, 'github/file', fetcher)).status).toBe(400)
  })

  it('creates a proposal: a studio/ branch from main and a pull request', async () => {
    const { calls, fetcher } = fakeServers()
    const body = JSON.stringify({ title: 'Studio: races', body: 'Edited', files: [{ path: 'src/data/races.csv', text: 'id\n' }], media: [] })
    const response = await handleStudioApi(await request('github/proposals', { method: 'POST', body }), ENV, 'github/proposals', fetcher)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ proposal: { number: 9, state: 'checking' } })
    const posts = calls.filter((c) => c.method === 'POST').map((c) => c.url.replace('https://api.github.com/repos/pablojali/TRAILGAME', ''))
    expect(posts).toEqual(['/git/trees', '/git/commits', '/git/refs', '/pulls'])
    const pull = JSON.parse(calls.find((c) => c.url.endsWith('/pulls') && c.method === 'POST')!.body!) as { head: string; base: string }
    expect(pull.base).toBe('main')
    expect(pull.head).toMatch(/^studio\/\d{8}-\d{6}$/)
    expect(calls.every((c) => c.headers.get('authorization') === 'Bearer github_pat_server_only')).toBe(true)
  })

  it('publishes a Studio proposal, and refuses any other pull request', async () => {
    const { calls, fetcher } = fakeServers()
    const publish = (number: number) =>
      request('github/proposals/publish', { method: 'POST', body: JSON.stringify({ number, headSha: 'a'.repeat(40) }) }).then((r) =>
        handleStudioApi(r, ENV, 'github/proposals/publish', fetcher),
      )
    expect((await publish(7)).status).toBe(200)
    expect(calls.some((c) => c.method === 'PUT' && c.url.endsWith('/pulls/7/merge'))).toBe(true)
    expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/git/refs/heads/studio/20261223-101500'))).toBe(true)
    calls.length = 0
    expect((await publish(8)).status).toBe(403)
    expect(calls.some((c) => c.method !== 'GET')).toBe(false)
  })

  it('with a session: calls the Studio database functions and major-ops with the secret key', async () => {
    const { calls, fetcher } = fakeServers()
    const analytics = await handleStudioApi(await request('supabase/rpc/studio_analytics', { method: 'POST', body: '{}' }), ENV, 'supabase/rpc/studio_analytics', fetcher)
    expect(await analytics.json()).toEqual({ players: 3 })
    expect(calls[0]!.url).toBe('https://project.supabase.co/rest/v1/rpc/studio_analytics')
    expect(calls[0]!.headers.get('apikey')).toBe('sb_secret_server_only')

    const majors = await handleStudioApi(await request('supabase/major-ops', { method: 'POST', body: '{"action":"events-list"}' }), ENV, 'supabase/major-ops', fetcher)
    expect(await majors.json()).toEqual({ ok: true, events: [] })
    expect(calls[1]!.url).toBe('https://project.supabase.co/functions/v1/major-ops')
    expect(calls[1]!.headers.get('x-studio-key')).toBe('sb_secret_server_only')
    expect(calls[1]!.body).toBe('{"action":"events-list"}')

    // Any other database function: not through here.
    const other = await handleStudioApi(await request('supabase/rpc/delete_my_account', { method: 'POST', body: '{}' }), ENV, 'supabase/rpc/delete_my_account', fetcher)
    expect(other.status).toBe(404)
    expect(calls).toHaveLength(2)
  })

  it('the route runs the API, and straight on pages.dev the middleware does', async () => {
    const response = await apiRoute({ request: await request('info', { session: false }), env: ENV, params: { route: ['info'] } })
    expect(response.status).toBe(401)
    const viaPages = await lock({
      request: new Request(`${ORIGIN}/trail/api/studio/info`, { headers: { cookie: `studio_session=${await newSession(KEY)}` } }),
      env: { ...ENV, GITHUB_TOKEN: undefined, SUPABASE_URL: undefined },
      next: async () => new Response('page'),
    })
    expect(viaPages.status).toBe(200)
    expect(await viaPages.json()).toMatchObject({ supabase: false, github: { problem: expect.any(String) } })
  })
})

describe('proposal checks', () => {
  it('refuses paths out of the repository and bad media', () => {
    expect(() => readProposal({ title: 'x', files: [{ path: '../x', text: '' }] })).toThrow('Not a file path')
    expect(() => readProposal({ title: 'x', files: [{ path: '/etc/x', text: '' }] })).toThrow('Not a file path')
    expect(() => readProposal({ title: 'x', media: [{ path: 'assets/a.png', base64: '<script>' }] })).toThrow()
    expect(() => readProposal({ title: '', files: [{ path: 'a.csv', text: '' }] })).toThrow('No title')
    expect(readProposal({ title: 'x', files: [{ path: 'src/data/a.csv', text: 'a' }], media: [{ path: 'assets/a.png', base64: null }] })).toMatchObject({
      files: [{ path: 'src/data/a.csv' }],
      media: [{ path: 'assets/a.png', base64: null }],
    })
  })

  it('names branches studio/YYYYMMDD-HHMMSS in UTC', () => {
    expect(studioBranch(new Date(Date.UTC(2026, 11, 23, 9, 5, 7)))).toBe('studio/20261223-090507')
  })
})
