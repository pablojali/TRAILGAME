import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { duration, entrySeeds, raceTime } from './analysis'
import { PlayerDetailView, Report, type AnalysisData, type PlayerDetailData } from './AnalysisPanel'

const DATA: AnalysisData = {
  updatedAt: '2026-12-14T12:00:00Z',
  totals: { players: 4, linked: 1, newToday: 1, new7: 2, visits: 10, visitsToday: 3, visits7: 8, activeToday: 2, active7: 3, playingNow: 1, android: 1 },
  retention: { base_back: 3, back: 2, base_1: 3, d1: 1, base_7: 2, d7: 1, base_30: 0, d30: 0 },
  returnVisits7: 5,
  playTime: { totalS: 7200, sessions: 8, medianS: 600, players: 3, buckets: [2, 3, 2, 1, 0] },
  days: Array.from({ length: 14 }, (_, i) => ({ day: `2026-12-${String(i + 1).padStart(2, '0')}`, visits: i, players: 1, newPlayers: 0, trainings: 2, races: 1 })),
  actions: { train: 30, 'race-start': 5 },
  platforms: { web: 7, android: 3 },
  races: [{ raceId: 'RACE-001', finished: 3, avgPosition: 12.3, avgField: 30, best: 3, wins: 0, avgTimeS: 1400, injured: 1 }],
  entries: { pending: 1, finished: 3 },
  equipment: [{ itemId: 'starter-shoes', players: 4 }],
  majors: [{ id: 'm1', name: 'Sunday Major', status: 'FINISHED', startAt: '2026-12-06T20:00:00Z', registered: 3, ready: 2, withdrawn: 1, finishers: 2, bestPosition: 7 }],
  players: [
    { id: 'u1', name: 'Ana', country: 'ES', xp: 0, coins: 40, email: 'ana@example.com', anonymous: false, excluded: false, created_at: '2026-12-01T10:00:00Z', last_seen: '2026-12-14T11:00:00Z', visits: 6, active_s: 3900, days: 4, trainings: 20, races: 2, platform: 'android' },
    { id: 'u2', name: 'Bo', country: null, xp: 0, coins: 25, email: null, anonymous: true, excluded: true, created_at: '2026-12-13T10:00:00Z', last_seen: null, visits: 0, active_s: 0, days: 1, trainings: 1, races: 0, platform: null },
  ],
}

describe('Analysis page', () => {
  it('shows the totals, retention, play time and players', () => {
    render(<Report data={DATA} reload={async () => {}} />)
    expect(screen.getByText('1 with an account · 3 anonymous')).toBeInTheDocument()
    expect(screen.getByText('67%')).toBeInTheDocument() // came back: 2 of 3
    expect(screen.getByText('2.0 h')).toBeInTheDocument()
    expect(screen.getByText('15 min')).toBeInTheDocument() // per session: 7200 / 8
    const ana = screen.getByText('Ana').closest('tr')!
    expect(within(ana).getByText('ana@example.com')).toBeInTheDocument()
    expect(within(ana).getByText('1 h 05 min')).toBeInTheDocument()
    expect(within(ana).getByRole('button', { name: 'Leave out' })).toBeInTheDocument()
    const bo = screen.getByText('Bo').closest('tr')!
    expect(within(bo).getByText('anonymous')).toBeInTheDocument()
    expect(within(bo).getByRole('button', { name: 'Count again' })).toBeInTheDocument()
  })

  it('shows a career with its races and the engine seeds', () => {
    const detail: PlayerDetailData = {
      athlete: { name: 'Ana', xp: 0, fitness: 24.5, fatigue: 30 },
      coins: 40,
      premiumCoins: 0,
      week: 2,
      equipment: ['starter-shoes'],
      entries: [
        {
          entryId: 'entry-1',
          raceId: 'RACE-001',
          status: 'finished',
          createdAt: '2026-12-10T10:00:00Z',
          entry: { enteredAt: 111, result: { position: 3, fieldSize: 30, timeS: 1381, dayForm: -0.03, startedAt: 222, coinsAwarded: 10, xpAwarded: 30, rankingPoints: 12 } },
        },
      ],
      majors: [],
      actions: [{ kind: 'train', at: '2026-12-10T09:00:00Z' }],
      sessions: [{ startedAt: '2026-12-10T08:00:00Z', seenAt: '2026-12-10T08:30:00Z', activeS: 1500, platform: 'web', build: 'abc1234' }],
    }
    render(<PlayerDetailView detail={detail} />)
    expect(screen.getByText('3 / 30')).toBeInTheDocument()
    expect(screen.getByText('0:23:01')).toBeInTheDocument()
    expect(screen.getByText('RACE-001|entry-1|111')).toBeInTheDocument()
    expect(screen.getByText('RACE-001|entry-1|222')).toBeInTheDocument()
    expect(screen.getByText(/25 min active · web · build abc1234/)).toBeInTheDocument()
  })

  it('formats durations, race times and seeds', () => {
    expect(duration(12)).toBe('12 s')
    expect(duration(3900)).toBe('1 h 05 min')
    expect(raceTime(1381)).toBe('0:23:01')
    expect(entrySeeds('RACE-001', 'entry-1')).toEqual({ form: null, field: null })
  })
})
