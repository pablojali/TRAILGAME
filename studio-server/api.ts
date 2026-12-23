import { signedIn } from './auth'
import { clean, cleanRepo, gitHub, GitHubError, readProposal, validPath } from './github'
import { cleanUrl, STUDIO_RPCS, supabase } from './supabase'

/**
 * Trail Studio's API, `/api/studio/*` (owner request, 23 December 2026), as in Shelter's studio
 * (pablojali/sh_game, functions/api/studio/[[route]].ts). Behind the same lock as the pages: the
 * site's middleware checks the session, and this checks it again, so a mistake there fails closed.
 * A missing secret shuts the part that needs it (503), never opens it.
 *
 * Environment (trailgame-studio Pages project only):
 *   STUDIO_KEY           the key to enter the Studio (secret, 24+ characters)
 *   GITHUB_TOKEN         fine-grained token, this repository only (secret)
 *   GITHUB_REPO          owner/name: pablojali/TRAILGAME
 *   GITHUB_BRANCH        the branch read and proposed to: main
 *   SUPABASE_URL         https://<project>.supabase.co
 *   SUPABASE_SECRET_KEY  the project's secret key (secret)
 *
 * Routes:
 *   GET  info                       what is set up (and whether the GitHub token works)
 *   GET  github/file?path=          a file's text on the branch
 *   GET  github/raw?path=           a file's bytes (the Studio's previews)
 *   GET  github/folder?path=        a folder's files
 *   GET  github/proposals           the open Studio proposals with their checks
 *   POST github/proposals           { title, body, files, media }: a branch, a commit, a pull request
 *   POST github/proposals/publish   { number, headSha }: merge it
 *   POST github/proposals/discard   { number }: close it
 *   POST supabase/rpc/<name>        one of the Studio's database functions
 *   POST supabase/major-ops         the Majors' administration
 */

export interface StudioEnv {
  STUDIO_KEY?: string
  GITHUB_TOKEN?: string
  GITHUB_REPO?: string
  GITHUB_BRANCH?: string
  SUPABASE_URL?: string
  SUPABASE_SECRET_KEY?: string
}

const NO_STORE = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' }

const json = (status: number, body: unknown) => Response.json(body, { status, headers: NO_STORE })

const closed = (what: string) => json(503, { error: `${what} is not configured on the server.` })

export async function handleStudioApi(request: Request, env: StudioEnv, route: string, fetcher: typeof fetch = fetch): Promise<Response> {
  const key = env.STUDIO_KEY
  if (!key) return closed('STUDIO_KEY')
  if (!(await signedIn(request, key))) return json(401, { error: 'Sign in first.' })

  const github = githubConfig(env)
  const db = supabaseConfig(env)
  const method = request.method
  const params = new URL(request.url).searchParams

  if (route === 'info' && method === 'GET') {
    const git = github ? await gitHub(github, fetcher).info() : null
    return json(200, { github: git ?? { problem: 'GITHUB_TOKEN, GITHUB_REPO and GITHUB_BRANCH are not all set' }, supabase: db !== null })
  }

  if (route.startsWith('github/')) {
    if (!github) return closed('GitHub')
    const gh = gitHub(github, fetcher)
    try {
      if (method === 'GET' && (route === 'github/file' || route === 'github/raw' || route === 'github/folder')) {
        const path = params.get('path')
        if (!validPath(path)) return json(400, { error: 'Not a file path' })
        if (route === 'github/file') return json(200, { text: await gh.readText(path) })
        if (route === 'github/folder') return json(200, { files: await gh.listFolder(path) })
        const file = await gh.readRaw(path)
        return new Response(file.body, {
          headers: {
            'content-type': contentType(path),
            'cache-control': 'private, max-age=300',
            // A file shown, never run (an SVG opened on its own could carry a script).
            'content-security-policy': 'sandbox',
            'x-content-type-options': 'nosniff',
          },
        })
      }
      if (route === 'github/proposals' && method === 'GET') return json(200, { proposals: await gh.listProposals() })
      if (route === 'github/proposals' && method === 'POST') {
        let input
        try {
          input = readProposal(await request.json())
        } catch (error) {
          return json(400, { error: error instanceof Error ? error.message : 'Bad request' })
        }
        return json(200, { proposal: await gh.createProposal(input) })
      }
      if ((route === 'github/proposals/publish' || route === 'github/proposals/discard') && method === 'POST') {
        const body = (await request.json().catch(() => null)) as { number?: unknown; headSha?: unknown } | null
        const number = body?.number
        if (typeof number !== 'number' || !Number.isInteger(number) || number < 1) return json(400, { error: 'No proposal number' })
        if (route === 'github/proposals/discard') await gh.discard(number)
        else {
          if (typeof body?.headSha !== 'string' || !/^[0-9a-f]{40}$/.test(body.headSha)) return json(400, { error: 'No commit' })
          await gh.publish(number, body.headSha)
        }
        return json(200, { ok: true })
      }
    } catch (error) {
      if (error instanceof GitHubError) return json(error.status === 404 ? 404 : error.status === 403 ? 403 : 502, { error: `GitHub: ${error.message}` })
      throw error
    }
    return json(404, { error: 'Not found' })
  }

  if (route.startsWith('supabase/')) {
    if (!db) return closed('Supabase')
    const sb = supabase(db, fetcher)
    if (method !== 'POST') return json(404, { error: 'Not found' })
    const body: unknown = await request.json().catch(() => ({}))
    if (route === 'supabase/major-ops') {
      const answer = await sb.majorOps(body)
      return json(answer.status, answer.body)
    }
    const name = route.slice('supabase/rpc/'.length)
    if (!route.startsWith('supabase/rpc/') || !STUDIO_RPCS.has(name)) return json(404, { error: 'Not found' })
    const answer = await sb.rpc(name, body)
    return json(answer.status, answer.body)
  }

  return json(404, { error: 'Not found' })
}

function githubConfig(env: StudioEnv) {
  const token = clean(env.GITHUB_TOKEN)
  const repo = cleanRepo(env.GITHUB_REPO)
  const branch = clean(env.GITHUB_BRANCH)
  return token && /^[\w.-]+\/[\w.-]+$/.test(repo) && branch ? { token, repo, branch } : null
}

function supabaseConfig(env: StudioEnv) {
  const url = cleanUrl(env.SUPABASE_URL)
  const secretKey = clean(env.SUPABASE_SECRET_KEY)
  return /^https:\/\/[^/]+$/.test(url) && secretKey ? { url, secretKey } : null
}

const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  json: 'application/json',
  csv: 'text/csv; charset=utf-8',
  gpx: 'application/gpx+xml',
}

function contentType(path: string): string {
  return TYPES[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream'
}
