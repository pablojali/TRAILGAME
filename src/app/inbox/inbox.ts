import { activeAnnouncements, type Announcement } from '../../domain/announcements/announcements'
import { getLevel } from '../../domain/athlete/levels'
import { getRace } from '../../domain/races/races'
import { rankingSeason, seasonBounds } from '../../domain/ranking/ranking'
import { getAchievements } from '../../game-engine/achievements'
import type { GameState } from '../../game-engine/gameState'
import { wearStatus } from '../../domain/equipment/wear'
import { getEquipmentItem } from '../../domain/equipment/items'
import { usedOf } from '../../game-engine/wear'
import { getScheduledEntry, isRaceDayToday } from '../../game-engine/raceSchedule'

/**
 * The Inbox (owner request, 6 November 2026): notifications built from the career itself, so the
 * server needs nothing new. Each has a stable id; the ids already read are kept in the browser.
 */
export type InboxKind = 'gear' | 'race' | 'challenge' | 'level' | 'season' | 'race-day' | 'decay' | 'cloud' | 'ranking' | 'announcement' | 'visit' | 'congrats' | 'friend-request' | 'friend-accepted' | 'message'

export interface InboxItem {
  id: string
  kind: InboxKind
  /** When it happened (epoch ms), when known; otherwise when it was first seen. */
  at?: number
  /** Where tapping it goes. */
  link?: string
  /** Values for its texts. */
  values: Record<string, string | number>
}

export interface Transient {
  decay?: { periods: number; fitnessLost: number } | null
  cloudNotice?: 'restored' | 'updated' | null
  cloudError?: boolean
}

/** Durability left (%) at which an equipped item's wear is notified (A-5): about 40, 20, 10, the 9–1 band and 0. */
const GEAR_THRESHOLDS = [40, 20, 10, 9, 0] as const

/** At most this many notifications are kept, newest first. */
export const INBOX_SIZE = 30

export function buildInbox(state: GameState, now: number, transient: Transient = {}, announcements: readonly Announcement[] = []): InboxItem[] {
  const items: InboxItem[] = []
  // Announcements to every player (owner, Trail Studio), while they are on.
  for (const a of activeAnnouncements(announcements, now)) {
    items.push({ id: `announcement:${a.id}`, kind: 'announcement', at: a.from, ...(a.link ? { link: a.link } : {}), values: { id: a.id } })
  }
  // Race results.
  for (const entry of state.raceEntries) {
    if (entry.status !== 'finished') continue
    const race = getRace(entry.raceId)
    if (!race) continue
    items.push({
      id: `race:${entry.result.startedAt}`,
      kind: 'race',
      at: entry.result.rankingAt ?? entry.result.startedAt,
      link: `/races/results/${entry.id}`,
      values: { race: race.name, position: entry.result.position, field: entry.result.fieldSize, points: entry.result.rankingPoints ?? 0 },
    })
  }
  // Equipment wear (A-5): each equipped item that wears, one notice for the lowest threshold reached,
  // for each pair (a replacement starts the thresholds again). Only the latest: every notice shows
  // the durability left now, so the earlier thresholds would repeat the same message (tester
  // report, 23 December 2026). Crossing the next threshold makes a new notice.
  for (const id of state.equipment) {
    const status = wearStatus(id, usedOf(state, id))
    if (!status) continue
    const pair = state.replacements?.[id] ?? 0
    const risk = status.band ? status.band.raceStart !== 'ok' : false
    const reached = GEAR_THRESHOLDS.filter((threshold) => status.durabilityPct <= threshold && !(threshold === 9 && !risk && status.band))
    const threshold = reached.at(-1)
    if (threshold === undefined) continue
    items.push({
      id: `gear:${id}:${pair}:${threshold}`,
      kind: 'gear',
      link: `/equipment?slot=${getEquipmentItem(id)?.slot ?? 'shoes'}&item=${id}`,
      values: { item: id, pct: status.durabilityPct, threshold },
    })
  }
  // Challenge levels reached.
  for (const progress of getAchievements(state)) {
    for (let level = 1; level <= progress.reached; level++) {
      items.push({ id: `challenge:${progress.definition.id}:${level}`, kind: 'challenge', link: '/career?tab=achievements', values: { id: progress.definition.id, level } })
    }
  }
  // The level reached.
  const level = getLevel(state.athlete.xp)
  if (level > 1) items.push({ id: `level:${level}`, kind: 'level', link: '/attributes', values: { level } })
  // The ranking season under way.
  const season = rankingSeason(now)
  if (season > 0) {
    items.push({
      id: `season:${season}`,
      kind: 'season',
      at: seasonBounds(season).start,
      link: '/career',
      values: { season: season % 100, year: Math.floor(season / 100) },
    })
  }
  // Race day.
  const scheduled = getScheduledEntry(state)
  if (scheduled && isRaceDayToday(state)) {
    const race = getRace(scheduled.raceId)
    if (race) items.push({ id: `race-day:${scheduled.id}:${state.week.number}`, kind: 'race-day', link: `/races/${race.id}`, values: { race: race.name } })
  }
  // Messages of this visit only.
  if (transient.decay && transient.decay.fitnessLost > 0) {
    items.push({ id: `decay:${transient.decay.periods}:${transient.decay.fitnessLost}`, kind: 'decay', at: now, link: '/', values: { lost: transient.decay.fitnessLost, count: transient.decay.periods } })
  }
  if (transient.cloudNotice) items.push({ id: `cloud:${transient.cloudNotice}`, kind: 'cloud', at: now, link: '/settings', values: { notice: transient.cloudNotice } })
  if (transient.cloudError) items.push({ id: 'cloud:error', kind: 'cloud', at: now, link: '/settings', values: { notice: 'error' } })
  return items
}

/**
 * Visits and congratulations to the player's refuge (owner design, 17 November 2026), from the
 * server's mailbox: each opens the visitor's refuge.
 */
export function mailboxItems(entries: readonly { id: number; kind: 'visit' | 'congrats' | 'message'; name: string; at: number; message?: string }[]): InboxItem[] {
  return entries.map((entry) => ({
    id: `camp:${entry.id}`,
    kind: entry.kind,
    at: entry.at,
    // A friend's message is read in the mailbox; a visit opens the visitor's refuge.
    link: entry.kind === 'message' ? '/base-camp?mailbox=1' : `/base-camp/visit/${encodeURIComponent(entry.name)}`,
    values: entry.kind === 'message' ? { name: entry.name, message: entry.message ?? '' } : { name: entry.name },
  }) as InboxItem)
}

/**
 * Friend requests to answer and requests the other runner accepted (owner design, 17 November
 * 2026), from the server's friends list.
 */
export function friendItems(entries: readonly { name: string; relation: 'friend' | 'incoming' | 'outgoing'; since: number; mine: boolean }[]): InboxItem[] {
  const items: InboxItem[] = []
  for (const entry of entries) {
    if (entry.relation === 'incoming') {
      items.push({ id: `friend:request:${entry.name}:${entry.since}`, kind: 'friend-request', at: entry.since, link: '/base-camp?friends=1', values: { name: entry.name } })
    } else if (entry.relation === 'friend' && entry.mine) {
      items.push({
        id: `friend:accepted:${entry.name}:${entry.since}`,
        kind: 'friend-accepted',
        at: entry.since,
        link: `/base-camp/visit/${encodeURIComponent(entry.name)}`,
        values: { name: entry.name },
      })
    }
  }
  return items
}

/**
 * What the browser remembers: when each notification was first seen and whether it was read, the
 * player's last known ranking positions (by `scope:season`) and the ranking notifications made
 * from them, which cannot be rebuilt from the career.
 */
export interface InboxMemory {
  seen: Record<string, number>
  read: string[]
  ranks?: Record<string, number | null>
  events?: InboxItem[]
}

export type RankingScope = 'world' | 'country'

/** Positions that count as the top of a ranking (owner request, 7 November 2026). */
export const TOP_POSITIONS = 10

/**
 * The tops a notification is sent for, widest first (owner request, 23 December 2026): entering or
 * leaving the top 10, the top 3 and first place. Moving inside a top is not notified.
 */
export const TOP_TIERS = [10, 3, 1] as const

/** The narrowest top a position is in; null outside the top 10 (or no position). */
function tierOf(rank: number | null | undefined): number | null {
  if (rank === null || rank === undefined) return null
  return [...TOP_TIERS].reverse().find((top) => rank <= top) ?? null
}

/**
 * The notification for a new ranking position, if any: entering the top 10, the top 3 or first
 * place, or leaving one of them. Entering names the narrowest top reached; leaving names the
 * narrowest top left (out of the top 10 when the position is outside it). `previous` undefined
 * means no position is known yet for this season and scope.
 */
export function rankingEvent(
  scope: RankingScope,
  season: number,
  previous: number | null | undefined,
  current: number | null,
  now: number,
  country?: string,
): InboxItem | null {
  const before = tierOf(previous)
  const after = tierOf(current)
  if (before === after) return null
  // A smaller tier is a better one; none (null) is the worst.
  const better = after !== null && (before === null || after < before)
  const change: 'entered' | 'left' = better ? 'entered' : 'left'
  const top = better ? after : after === null ? TOP_POSITIONS : before!
  return {
    id: `ranking:${scope}:${season}:${now}`,
    kind: 'ranking',
    at: now,
    link: '/career',
    values: { scope, change, top, rank: current ?? 0, previous: previous ?? 0, ...(country ? { country } : {}) },
  }
}

/** The memory after learning the player's position in a ranking, with its notification if any. */
export function rememberRank(
  memory: InboxMemory,
  scope: RankingScope,
  season: number,
  current: number | null,
  now: number,
  country?: string,
): InboxMemory {
  const key = `${scope}:${season}`
  const event = rankingEvent(scope, season, memory.ranks?.[key], current, now, country)
  return {
    ...memory,
    ranks: { ...memory.ranks, [key]: current },
    events: event ? [event, ...(memory.events ?? [])].slice(0, INBOX_SIZE) : memory.events,
  }
}

const KEY = 'trailgame.inbox.v1'

export function loadMemory(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): InboxMemory {
  try {
    const value = JSON.parse(storage?.getItem(KEY) ?? 'null') as Partial<InboxMemory> | null
    if (value && typeof value.seen === 'object' && Array.isArray(value.read)) {
      return {
        seen: value.seen ?? {},
        read: value.read,
        ranks: value.ranks && typeof value.ranks === 'object' ? value.ranks : {},
        events: Array.isArray(value.events) ? value.events : [],
      }
    }
  } catch {
    // Unreadable or blocked storage: start empty.
  }
  return { seen: {}, read: [] }
}

export function saveMemory(memory: InboxMemory, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(KEY, JSON.stringify(memory))
  } catch {
    // The Inbox still works for this visit.
  }
}

/**
 * The notifications to show, newest first (at most INBOX_SIZE), without the kinds turned off, each with its `unread` flag, and
 * the memory updated with the first-seen time of new ones (transient ones are never remembered).
 */
export function arrange(
  built: readonly InboxItem[],
  memory: InboxMemory,
  now: number,
  /** Kinds the owner turned off (src/data/notifications.csv): remembered, not shown. */
  hidden: ReadonlySet<InboxKind> = new Set(),
): { list: (InboxItem & { unread: boolean })[]; memory: InboxMemory } {
  // Ranking notifications are remembered events; the rest is rebuilt from the career.
  const items = [...built, ...(memory.events ?? [])]
  const seen = { ...memory.seen }
  for (const item of items) if (!(item.id in seen) && !isTransient(item)) seen[item.id] = now
  const read = new Set(memory.read)
  const list = items
    .filter((item) => !hidden.has(item.kind))
    .map((item) => ({ ...item, at: item.at ?? seen[item.id] ?? now, unread: !read.has(item.id) }))
    .sort((a, b) => b.at - a.at)
    .slice(0, INBOX_SIZE)
  // Keep the memory small: only what the inbox can still show.
  const keep = new Set(items.map((item) => item.id))
  const trimmed = Object.fromEntries(Object.entries(seen).filter(([id]) => keep.has(id)))
  return { list, memory: { ...memory, seen: trimmed, read: memory.read.filter((id) => keep.has(id)) } }
}

export function markRead(memory: InboxMemory, ids: readonly string[]): InboxMemory {
  return { ...memory, read: [...new Set([...memory.read, ...ids])] }
}

function isTransient(item: InboxItem): boolean {
  return item.kind === 'decay' || item.kind === 'cloud' || item.kind === 'ranking'
}
