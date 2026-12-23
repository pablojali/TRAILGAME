/**
 * Trail Studio's link to the game's repository (owner request, 9 November 2026), through the
 * Studio's own API since 23 December 2026: the GitHub token is a secret of the trailgame-studio
 * Pages project and never reaches this browser (studio-server/github.ts). The tables are read from
 * `main`; a save is one commit on a new `studio/…` branch and a pull request, which the game's checks
 * validate and Cloudflare previews; publishing merges it.
 */
import type { Proposal } from '../../studio-server/github'

export type { Proposal }

/** The browser token of the Studio before 23 December 2026: removed wherever it is left. */
const OLD_TOKEN_KEY = 'trailgame.studio.token'
/** The Studio's old email-login session (Supabase), also removed. */
const OLD_SESSION_KEY = 'trailgame.studio.supabase'

export function forgetOldSecrets() {
  try {
    localStorage.removeItem(OLD_TOKEN_KEY)
    localStorage.removeItem(OLD_SESSION_KEY)
  } catch {
    // Private mode: nothing kept.
  }
}

export class GitHubError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** A Studio API address, under the Studio's base (/trail/). */
export function apiUrl(route: string): string {
  return `${import.meta.env.BASE_URL}api/studio/${route}`
}

/** One request to the Studio's API; its error message when it refuses. */
export async function studioApi<T>(route: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(apiUrl(route), {
    ...init,
    credentials: 'same-origin',
    headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}) },
  })
  if (!response.ok) {
    let message = response.statusText
    try {
      message = ((await response.json()) as { error?: string }).error ?? message
    } catch {
      // Not JSON.
    }
    throw new GitHubError(response.status, message)
  }
  return (await response.json()) as T
}

const q = (path: string) => `path=${encodeURIComponent(path)}`

/** A file's text on `main`. */
export async function readFile(path: string): Promise<string> {
  return (await studioApi<{ text: string }>(`github/file?${q(path)}`)).text
}

/** Cloudflare Pages' address for a branch of the game (its branch alias). */
export { previewUrl } from '../../studio-server/github'

/** Open proposals made by the Studio. */
export async function listProposals(): Promise<Proposal[]> {
  return (await studioApi<{ proposals: Proposal[] }>('github/proposals')).proposals
}

/** One commit with every file on a new branch from main, and its pull request. */
export async function createProposal(
  files: { path: string; text: string }[],
  title: string,
  body: string,
  media: { path: string; base64: string | null }[] = [],
): Promise<Proposal> {
  const answer = await studioApi<{ proposal: Proposal }>('github/proposals', { method: 'POST', body: JSON.stringify({ title, body, files, media }) })
  return answer.proposal
}

export interface RepoFile {
  name: string
  path: string
  /** An address to show it, through the Studio's API (the repository is private). */
  url: string
}

/** The files of a folder on main (none when it does not exist). */
export async function listFolder(path: string): Promise<RepoFile[]> {
  const { files } = await studioApi<{ files: { name: string; path: string }[] }>(`github/folder?${q(path)}`)
  return files.map((file) => ({ ...file, url: apiUrl(`github/raw?${q(file.path)}`) }))
}

/** Publishes a proposal: merges it into main (the game then deploys it). */
export async function publishProposal(proposal: Proposal): Promise<void> {
  await studioApi('github/proposals/publish', { method: 'POST', body: JSON.stringify({ number: proposal.number, headSha: proposal.headSha }) })
}

/** Drops a proposal: closes it and deletes its branch. */
export async function discardProposal(proposal: Proposal): Promise<void> {
  await studioApi('github/proposals/discard', { method: 'POST', body: JSON.stringify({ number: proposal.number }) })
}
