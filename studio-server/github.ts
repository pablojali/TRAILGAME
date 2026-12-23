/**
 * Trail Studio's link to the game's repository, on the server (owner request, 23 December 2026):
 * the GitHub token is the GITHUB_TOKEN secret of the trailgame-studio Pages project and never
 * reaches a browser. Same work as the Studio did in the browser before (since 9 November 2026):
 * read files from the base branch, save as one commit on a new `studio/…` branch with a pull
 * request, follow its checks, publish (merge) or discard it.
 */

export interface GitHubConfig {
  token: string
  /** owner/name, e.g. pablojali/TRAILGAME. */
  repo: string
  /** The branch the Studio reads and proposes to, e.g. main. */
  branch: string
}

export class GitHubError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export interface Proposal {
  number: number
  title: string
  url: string
  branch: string
  headSha: string
  /** GitHub's view of the checks: clean (all passed), unstable (failed or running), dirty (conflict)… */
  state: 'ready' | 'checking' | 'failed' | 'conflict'
  /** The game with these changes, as Cloudflare previews the branch. */
  previewUrl: string
}

export interface RepoEntry {
  name: string
  path: string
}

/** A file in the repository: letters, digits, `._-` and `/`, no `..`, no leading `/`. */
const REPO_PATH = /^(?!\/)(?!.*\.\.)[A-Za-z0-9._\-/]{1,300}$/
/** Branches the Studio makes, publishes and drops: never another one. */
const STUDIO_BRANCH = /^studio\/[0-9]{8}-[0-9]{6}$/
const MAX_FILES = 200
const MAX_TEXT = 5_000_000
const MAX_MEDIA = 40_000_000

export function validPath(path: unknown): path is string {
  return typeof path === 'string' && REPO_PATH.test(path)
}

/** Values pasted into the dashboard often carry stray spaces, quotes or a full URL. */
export function cleanRepo(value: string | undefined): string {
  return clean(value)
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/, '')
    .replace(/\/+$/, '')
}

export function clean(value: string | undefined): string {
  return (value ?? '').trim().replace(/^["']|["']$/g, '').trim()
}

/** Cloudflare Pages' address for a branch of the game (its branch alias). */
export function previewUrl(branch: string): string {
  const alias = branch.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28).replace(/-+$/, '')
  return `https://${alias}.trailgame-f01.pages.dev`
}

interface PullJson {
  number: number
  title: string
  html_url: string
  head: { ref: string; sha: string }
  base?: { ref: string }
  mergeable_state?: string
  state?: string
  merged?: boolean
}

interface CheckRunsJson {
  check_runs: { status: string; conclusion: string | null }[]
}

export function gitHub(config: GitHubConfig, fetcher: typeof fetch = fetch) {
  const api = `https://api.github.com/repos/${config.repo}`
  const ref = encodeURIComponent(config.branch)

  async function raw(path: string, init: RequestInit = {}, accept = 'application/vnd.github+json'): Promise<Response> {
    return fetcher(`${api}${path}`, {
      ...init,
      headers: {
        accept,
        authorization: `Bearer ${config.token}`,
        'x-github-api-version': '2022-11-28',
        'user-agent': 'trail-studio',
        ...(init.body ? { 'content-type': 'application/json' } : {}),
      },
    })
  }

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await raw(path, init)
    if (!response.ok) throw new GitHubError(response.status, await describe(response))
    return (response.status === 204 ? undefined : await response.json()) as T
  }

  async function proposalOf(pull: PullJson): Promise<Proposal | null> {
    const full = await call<PullJson>(`/pulls/${String(pull.number)}`)
    // GitHub's list of open pull requests lags a few seconds behind a merge: the pull request itself
    // is up to date (owner report, 9 November 2026: a published proposal came back with "Publicar").
    if (full.merged || (full.state !== undefined && full.state !== 'open')) return null
    let state: Proposal['state'] = full.mergeable_state === 'dirty' ? 'conflict' : 'checking'
    if (state !== 'conflict') {
      try {
        const checks = await call<CheckRunsJson>(`/commits/${full.head.sha}/check-runs`)
        const runs = checks.check_runs.filter((run) => run.conclusion !== 'skipped')
        if (runs.some((run) => run.conclusion === 'failure' || run.conclusion === 'cancelled' || run.conclusion === 'timed_out')) state = 'failed'
        else if (runs.length > 0 && runs.every((run) => run.status === 'completed')) state = 'ready'
      } catch {
        // A token without the Checks permission: GitHub's merge state tells enough.
        state = full.mergeable_state === 'clean' ? 'ready' : 'checking'
      }
    }
    return {
      number: full.number,
      title: full.title,
      url: full.html_url,
      branch: full.head.ref,
      headSha: full.head.sha,
      state,
      previewUrl: previewUrl(full.head.ref),
    }
  }

  /** A Studio pull request into the base branch, open or not; anything else is refused. */
  async function studioPull(number: number): Promise<PullJson> {
    const pull = await call<PullJson>(`/pulls/${String(number)}`)
    if (!STUDIO_BRANCH.test(pull.head.ref) || (pull.base && pull.base.ref !== config.branch)) throw new GitHubError(403, 'not a Studio proposal')
    return pull
  }

  return {
    /** Checks the token against the repository now, so a setup problem shows before any edit. */
    async info(): Promise<{ repo: string; branch: string; problem?: string }> {
      const response = await raw('')
      const body = (await response.json().catch(() => ({}))) as { message?: string; permissions?: { push?: boolean } }
      const problem = !response.ok
        ? `GitHub answered ${String(response.status)} for ${config.repo}${body.message ? `: ${body.message}` : ''}`
        : body.permissions && !body.permissions.push
          ? `The token cannot write to ${config.repo} (needs Contents: Read and write)`
          : undefined
      return { repo: config.repo, branch: config.branch, ...(problem ? { problem } : {}) }
    },

    /** A file's text on the base branch. */
    async readText(path: string): Promise<string> {
      const response = await raw(`/contents/${path}?ref=${ref}`, {}, 'application/vnd.github.raw')
      if (!response.ok) throw new GitHubError(response.status, await describe(response))
      return response.text()
    },

    /** A file's bytes on the base branch, for the Studio's previews. */
    async readRaw(path: string): Promise<Response> {
      const response = await raw(`/contents/${path}?ref=${ref}`, {}, 'application/vnd.github.raw')
      if (!response.ok) throw new GitHubError(response.status, await describe(response))
      return response
    },

    /** The files of a folder on the base branch (none when it does not exist). */
    async listFolder(path: string): Promise<RepoEntry[]> {
      const response = await raw(`/contents/${path}?ref=${ref}`)
      if (response.status === 404) return []
      if (!response.ok) throw new GitHubError(response.status, await describe(response))
      const entries = (await response.json()) as { name: string; path: string; type: string }[] | { type: string }
      if (!Array.isArray(entries)) return []
      return entries.filter((e) => e.type === 'file').map((e) => ({ name: e.name, path: e.path }))
    },

    /** Open proposals made by the Studio. */
    async listProposals(): Promise<Proposal[]> {
      const pulls = await call<PullJson[]>(`/pulls?state=open&per_page=50&base=${ref}`)
      const proposals = await Promise.all(pulls.filter((pull) => STUDIO_BRANCH.test(pull.head.ref)).map((pull) => proposalOf(pull)))
      return proposals.filter((p): p is Proposal => p !== null)
    },

    /** One commit with every file on a new branch from the base, and its pull request. */
    async createProposal(input: ProposalInput, now = new Date()): Promise<Proposal> {
      const base = await call<{ object: { sha: string } }>(`/git/ref/heads/${config.branch}`)
      const baseCommit = await call<{ tree: { sha: string } }>(`/git/commits/${base.object.sha}`)
      // Pictures and videos go up as blobs first (base64); a null deletes the file.
      const mediaEntries = await Promise.all(
        input.media.map(async (file) => {
          if (file.base64 === null) return { path: file.path, mode: '100644', type: 'blob', sha: null }
          const blob = await call<{ sha: string }>('/git/blobs', { method: 'POST', body: JSON.stringify({ content: file.base64, encoding: 'base64' }) })
          return { path: file.path, mode: '100644', type: 'blob', sha: blob.sha }
        }),
      )
      const tree = await call<{ sha: string }>('/git/trees', {
        method: 'POST',
        body: JSON.stringify({
          base_tree: baseCommit.tree.sha,
          tree: [...input.files.map((file) => ({ path: file.path, mode: '100644', type: 'blob', content: file.text })), ...mediaEntries],
        }),
      })
      const commit = await call<{ sha: string }>('/git/commits', {
        method: 'POST',
        body: JSON.stringify({ message: `${input.title}\n\n${input.body}`, tree: tree.sha, parents: [base.object.sha] }),
      })
      const branch = studioBranch(now)
      await call('/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }) })
      const pull = await call<PullJson>('/pulls', {
        method: 'POST',
        body: JSON.stringify({ title: input.title, body: input.body, head: branch, base: config.branch }),
      })
      const proposal = await proposalOf(pull)
      if (!proposal) throw new GitHubError(409, 'the proposal was closed when created')
      return proposal
    },

    /** Publishes a proposal: merges it into the base branch (the game then deploys it). */
    async publish(number: number, headSha: string): Promise<void> {
      const pull = await studioPull(number)
      try {
        await call(`/pulls/${String(number)}/merge`, { method: 'PUT', body: JSON.stringify({ merge_method: 'merge', sha: headSha }) })
      } catch (error) {
        // Already published (e.g. a second tap): that is what was asked for.
        const again = await call<PullJson>(`/pulls/${String(number)}`).catch(() => null)
        if (!again?.merged) throw error
      }
      await call(`/git/refs/heads/${pull.head.ref}`, { method: 'DELETE' }).catch(() => undefined)
    },

    /** Drops a proposal: closes it and deletes its branch. */
    async discard(number: number): Promise<void> {
      const pull = await studioPull(number)
      await call(`/pulls/${String(number)}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) })
      await call(`/git/refs/heads/${pull.head.ref}`, { method: 'DELETE' }).catch(() => undefined)
    },
  }
}

export interface ProposalInput {
  title: string
  body: string
  files: { path: string; text: string }[]
  media: { path: string; base64: string | null }[]
}

/** `studio/YYYYMMDD-HHMMSS` in UTC. */
export function studioBranch(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `studio/${String(now.getUTCFullYear())}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}-${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}`
}

/** Checks a proposal from the browser: paths, sizes and types; throws with the reason. */
export function readProposal(body: unknown): ProposalInput {
  const b = (body ?? {}) as Record<string, unknown>
  const title = typeof b.title === 'string' ? b.title.trim().slice(0, 200) : ''
  const text = typeof b.body === 'string' ? b.body.slice(0, 20_000) : ''
  if (!title) throw new Error('No title')
  const files = Array.isArray(b.files) ? (b.files as unknown[]) : []
  const media = Array.isArray(b.media) ? (b.media as unknown[]) : []
  if (files.length + media.length === 0 || files.length + media.length > MAX_FILES) throw new Error('No files, or too many')
  const seen = new Set<string>()
  const once = (path: string) => {
    if (seen.has(path)) throw new Error(`${path} is listed twice`)
    seen.add(path)
  }
  return {
    title,
    body: text,
    files: files.map((f) => {
      const { path, text: content } = (f ?? {}) as { path?: unknown; text?: unknown }
      if (!validPath(path)) throw new Error('Not a file path')
      if (typeof content !== 'string' || content.length > MAX_TEXT) throw new Error(`${path}: no text, or too large`)
      once(path)
      return { path, text: content }
    }),
    media: media.map((f) => {
      const { path, base64 } = (f ?? {}) as { path?: unknown; base64?: unknown }
      if (!validPath(path)) throw new Error('Not a file path')
      if (base64 !== null && (typeof base64 !== 'string' || base64.length > MAX_MEDIA || !/^[A-Za-z0-9+/=\s]*$/.test(base64))) {
        throw new Error(`${path}: not a file, or too large`)
      }
      once(path)
      return { path, base64: base64 as string | null }
    }),
  }
}

async function describe(response: Response): Promise<string> {
  try {
    return ((await response.json()) as { message?: string }).message ?? response.statusText
  } catch {
    return response.statusText || `status ${String(response.status)}`
  }
}
