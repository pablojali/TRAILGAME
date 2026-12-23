import { describe, expect, it } from 'vitest'
import type { FinishedRaceEntry } from '../../game-engine/gameState'
import { newGame, onSunday, withAthlete, withEntry } from '../../test/gameFixtures'
import { arrange, buildInbox, markRead } from './inbox'

const NOV = Date.UTC(2026, 10, 8, 12)

function finished(id: number, startedAt: number, position: number, points: number): FinishedRaceEntry {
  return {
    id: `entry-${id}`,
    raceId: 'RACE-001',
    entryType: 'free',
    feePaid: 0,
    levelAtEntry: 1,
    enteredAt: 0,
    status: 'finished',
    result: { startedAt, week: id, day: 7, position, fieldSize: 30, timeS: 1200, rankingPoints: points, rankingAt: startedAt + 1000 } as FinishedRaceEntry['result'],
  }
}

describe('Inbox (owner request, 6 November 2026)', () => {
  it('lists race results, the level, the season and race day, newest first', () => {
    const base = withAthlete(newGame(), { xp: 1000 }) // level 6
    const state = { ...base, raceEntries: [finished(1, NOV - 3 * 86400000, 5, 65), finished(2, NOV - 86400000, 1, 100)] }
    const items = buildInbox(state, NOV)
    expect(items.filter((i) => i.kind === 'race').map((i) => [i.link, i.values.position, i.values.points])).toEqual([
      ['/races/results/entry-1', 5, 65],
      ['/races/results/entry-2', 1, 100],
    ])
    expect(items.find((i) => i.kind === 'level')).toMatchObject({ id: 'level:6', values: { level: 6 } })
    expect(items.find((i) => i.kind === 'season')).toMatchObject({ id: 'season:202611', values: { season: 11, year: 2026 } })
    const { list } = arrange(items, { seen: {}, read: [] }, NOV)
    // Dated items newest first: the last race, then the earlier one, then the season (1 November).
    const dated = list.filter((i) => i.kind === 'race' || i.kind === 'season')
    expect(dated.map((i) => i.id)).toEqual([`race:${NOV - 86400000}`, `race:${NOV - 3 * 86400000}`, 'season:202611'])
    expect(list.every((i) => i.unread)).toBe(true)

    const { state: entered } = withEntry(newGame(), 'RACE-001')
    expect(buildInbox(onSunday(entered), NOV).some((i) => i.kind === 'race-day')).toBe(true)
    expect(buildInbox(entered, NOV).some((i) => i.kind === 'race-day')).toBe(false)
  })

  it('remembers what was read, and shows one-visit messages without remembering them', () => {
    const items = buildInbox(newGame(), NOV, { decay: { periods: 3, fitnessLost: 3 }, cloudError: true })
    expect(items.map((i) => i.kind)).toEqual(['season', 'decay', 'cloud'])
    const first = arrange(items, { seen: {}, read: [] }, NOV)
    expect(first.list.filter((i) => i.unread)).toHaveLength(3)
    expect(Object.keys(first.memory.seen)).toEqual(['season:202611'])
    const read = markRead(first.memory, first.list.map((i) => i.id))
    expect(arrange(items, read, NOV + 1000).list.filter((i) => i.unread)).toHaveLength(0)
    // Nothing for a race before rankings, no level item at level 1.
    expect(buildInbox(newGame(), Date.UTC(2026, 9, 1)).length).toBe(0)
  })
})

describe('ranking notifications (owner request, 7 November 2026)', () => {
  const S = 202611
  it('notifies entering and leaving the top 10, the top 3 and first place, never a move inside one (23 December 2026)', async () => {
    const { rankingEvent, rememberRank } = await import('./inbox')
    const ev = (before: number | null | undefined, after: number | null) => rankingEvent('world', S, before, after, NOV)?.values ?? null
    expect(ev(undefined, 12)).toBeNull()
    expect(ev(undefined, 7)).toMatchObject({ scope: 'world', change: 'entered', top: 10, rank: 7 })
    expect(ev(12, 10)).toMatchObject({ change: 'entered', top: 10 })
    // Moves inside a top: nothing (the owner removed "down", and "up" with it).
    expect(ev(7, 4)).toBeNull()
    expect(ev(4, 6)).toBeNull()
    expect(ev(3, 2)).toBeNull()
    expect(ev(6, 6)).toBeNull()
    // The top 3 and first place.
    expect(ev(5, 3)).toMatchObject({ change: 'entered', top: 3, rank: 3, previous: 5 })
    expect(ev(2, 1)).toMatchObject({ change: 'entered', top: 1 })
    expect(ev(15, 1)).toMatchObject({ change: 'entered', top: 1 })
    expect(ev(1, 2)).toMatchObject({ change: 'left', top: 1, rank: 2, previous: 1 })
    expect(ev(3, 5)).toMatchObject({ change: 'left', top: 3 })
    // Out of the top 10 altogether: that is the notice, whatever top it was in.
    expect(ev(9, 15)).toMatchObject({ change: 'left', top: 10, previous: 9 })
    expect(ev(1, null)).toMatchObject({ change: 'left', top: 10 })
    expect(ev(30, 40)).toBeNull()

    // Remembered per scope and season; each event shows in the Inbox, unread.
    let memory = rememberRank({ seen: {}, read: [] }, 'country', S, 3, NOV, 'AR')
    memory = rememberRank(memory, 'country', S, 3, NOV + 1, 'AR')
    memory = rememberRank(memory, 'country', S, 2, NOV + 2, 'AR')
    memory = rememberRank(memory, 'country', S, 1, NOV + 3, 'AR')
    expect(memory.ranks).toEqual({ 'country:202611': 1 })
    expect(memory.events!.map((e) => [e.values.change, e.values.top])).toEqual([
      ['entered', 1],
      ['entered', 3],
    ])
    const { list } = arrange([], memory, NOV + 4)
    expect(list.map((i) => [i.kind, i.values.change, i.unread])).toEqual([
      ['ranking', 'entered', true],
      ['ranking', 'entered', true],
    ])
  })
})
