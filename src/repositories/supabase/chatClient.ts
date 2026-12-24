import type { Sex } from '../../domain/athlete/athlete'
import { parseAppearance, type Appearance } from '../../domain/athlete/appearance'
import { getPlayerIdentity } from './playerIdentity'
import { supabaseConfigFromEnv } from './supabaseEnv'
import { loadSupabaseClient } from './supabaseLoader'

/**
 * The chat (owner request, 3 December 2026): a refuge's firepit, run by its owner, and each Sunday
 * Major's room. Database functions chat_read, chat_send, chat_hide, chat_report, chat_camp_set_open
 * and chat_camp_mute (docs/CHAT.md); online only.
 */
export type ChatKind = 'camp' | 'major'

export interface ChatMessage {
  id: number
  /** The author's runner name. */
  name: string
  body: string
  /** Epoch ms. */
  at: number
  mine: boolean
}

export interface ChatRoom {
  /** open: anyone may write; closed: read-only (the fire is out, or the Major's chat is over); none: no such room. */
  state: 'open' | 'closed' | 'none'
  /** The player owns this refuge: hides messages, silences runners, puts the fire out. */
  moderator: boolean
  /** The refuge's owner silenced the player here. */
  muted: boolean
  /** Banned from every chat (Trail Studio). */
  banned: boolean
  /** Oldest first, the last 50. */
  messages: ChatMessage[]
  /** The runners the owner silenced (the owner's own refuge only). */
  silenced: string[]
}

export type ChatSendError = 'offline' | 'no-career' | 'no-room' | 'closed' | 'banned' | 'muted' | 'bad-message' | 'no-links' | 'too-fast'
export const CHAT_SEND_ERRORS: readonly ChatSendError[] = ['no-career', 'no-room', 'closed', 'banned', 'muted', 'bad-message', 'no-links', 'too-fast']

/**
 * A runner's card (owner request, 4 December 2026): tapping a name in the chat. A player has their
 * avatar; an NPC of the rankings its sex only (drawn with the default looks).
 */
export interface RunnerCard {
  name: string
  country: string | null
  xp: number
  sex?: Sex
  appearance?: Appearance
  /** A player's status (owner request, 24 December 2026): Trail Founder, Trail Supporter. */
  founder?: true
  supporter?: true
}

/** Most characters of a message (the database's limit). */
export const CHAT_MAX = 200

export interface ChatService {
  read(kind: ChatKind, key: string): Promise<ChatRoom | 'offline'>
  /** Answers the room's messages after sending. */
  send(kind: ChatKind, key: string, text: string): Promise<ChatMessage[] | ChatSendError>
  /** The player's own message, or any at their own firepit. */
  hide(id: number): Promise<boolean | 'offline'>
  report(id: number): Promise<boolean | 'offline'>
  /** The player's firepit: lit (open) or out. */
  setOpen(open: boolean): Promise<boolean | 'offline'>
  /** Silences (or hears again) a runner at the player's firepit. */
  mute(name: string, mute: boolean): Promise<boolean | 'offline'>
  /** Who a runner is, by name: null if nobody has it. */
  card(name: string): Promise<RunnerCard | null | 'offline'>
}

interface RpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>
}

function toMessage(value: unknown): ChatMessage | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  const at = typeof v.at === 'string' ? Date.parse(v.at) : NaN
  if (typeof v.id !== 'number' || typeof v.name !== 'string' || typeof v.body !== 'string' || !Number.isFinite(at)) return null
  return { id: v.id, name: v.name, body: v.body, at, mine: v.mine === true }
}

function toMessages(value: unknown): ChatMessage[] {
  return Array.isArray(value) ? value.map(toMessage).filter((m): m is ChatMessage => m !== null) : []
}

export function toRoom(value: unknown): ChatRoom | 'offline' {
  if (typeof value !== 'object' || value === null) return 'offline'
  const v = value as Record<string, unknown>
  if (v.state !== 'open' && v.state !== 'closed' && v.state !== 'none') return 'offline'
  return {
    state: v.state,
    moderator: v.moderator === true,
    muted: v.muted === true,
    banned: v.banned === true,
    messages: toMessages(v.messages),
    silenced: Array.isArray(v.silenced) ? v.silenced.filter((n): n is string => typeof n === 'string') : [],
  }
}

export function toCard(value: unknown): RunnerCard | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  if (typeof v.name !== 'string') return null
  const card: RunnerCard = { name: v.name, country: typeof v.country === 'string' ? v.country : null, xp: typeof v.xp === 'number' ? v.xp : 0 }
  if (v.sex === 'male' || v.sex === 'female') {
    card.sex = v.sex
    card.appearance = parseAppearance(v.appearance, v.sex)
  }
  if (v.founder === true) card.founder = true
  if (v.supporter === true) card.supporter = true
  return card
}

export function createChatService(client: () => Promise<RpcClient>, ensureSession: () => Promise<unknown>): ChatService {
  async function rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: unknown }> {
    try {
      await ensureSession()
      return await (await client()).rpc(name, args)
    } catch (error) {
      return { data: null, error }
    }
  }
  async function flag(name: string, args: Record<string, unknown>): Promise<boolean | 'offline'> {
    const { data, error } = await rpc(name, args)
    return error ? 'offline' : data === true
  }
  return {
    async read(kind, key) {
      const { data, error } = await rpc('chat_read', { p_kind: kind, p_key: key })
      return error ? 'offline' : toRoom(data)
    },
    async send(kind, key, text) {
      const { data, error } = await rpc('chat_send', { p_kind: kind, p_key: key, p_text: text })
      if (!error) return toMessages(data)
      const message = typeof error === 'object' && error !== null ? String((error as { message?: unknown }).message ?? '') : ''
      return CHAT_SEND_ERRORS.find((code) => message.includes(code)) ?? 'offline'
    },
    hide: (id) => flag('chat_hide', { p_id: id }),
    report: (id) => flag('chat_report', { p_id: id }),
    async setOpen(open) {
      const { error } = await rpc('chat_camp_set_open', { p_open: open })
      return error ? 'offline' : open
    },
    mute: (name, mute) => flag('chat_camp_mute', { p_name: name, p_mute: mute }),
    async card(name) {
      const { data, error } = await rpc('runner_card', { p_name: name })
      return error ? 'offline' : toCard(data)
    },
  }
}

let shared: ChatService | null | undefined

/** The app's chat service, or null without Supabase. */
export function getChatService(): ChatService | null {
  if (shared === undefined) {
    shared =
      supabaseConfigFromEnv().status === 'configured'
        ? createChatService(
            async () => (await loadSupabaseClient()) as unknown as RpcClient,
            () => getPlayerIdentity()?.start() ?? Promise.resolve(null),
          )
        : null
  }
  return shared
}
