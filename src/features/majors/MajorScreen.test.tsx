import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MajorAction } from '../../repositories/supabase/majorClient'
import type { PlayerMajor } from '../../server/majorOps'
import { newGame, withAthlete } from '../../test/gameFixtures'
import { renderApp, seedCareer } from '../../test/renderApp'

const { call, race } = vi.hoisted(() => ({ call: vi.fn(), race: vi.fn() }))
const { runnerCard, chatRead } = vi.hoisted(() => ({ runnerCard: vi.fn(), chatRead: vi.fn() }))
vi.mock('../../repositories/supabase/chatClient', async (original) => ({
  ...(await original<typeof import('../../repositories/supabase/chatClient')>()),
  getChatService: () => ({ card: runnerCard, read: chatRead }),
}))
vi.mock('../../repositories/supabase/majorClient', () => ({
  getMajorService: () => ({ call, race, mediaUrl: (path: string) => `https://media/${path}` }),
}))

const ID = '11111111-1111-4111-8111-111111111111'
const hour = 3_600_000

function major(overrides: Partial<PlayerMajor> = {}): PlayerMajor {
  return {
    id: ID, name: 'Major de Noviembre', description: 'El primero', raceId: 'RACE-002', raceIds: ['RACE-002'],
    scheduledStartAt: new Date(Date.now() + 26 * hour).toISOString(), status: 'REGISTRATION_OPEN',
    registrationOpenAt: new Date(Date.now() - hour).toISOString(), readyOpenAt: new Date(Date.now() + 25 * hour).toISOString(),
    decisionWindowS: 90, runningS: 150, participantLimit: 50, bands: null, publishedAt: '', cancelReason: null,
    bannerPath: null, clips: {},
    categories: [
      { idx: 1, name: 'Banda 1', minLevel: 1, maxLevel: 8, raceId: 'RACE-002' },
      { idx: 2, name: 'Banda 2', minLevel: 9, maxLevel: null, raceId: 'RACE-002' },
    ],
    entrants: { 1: { main: 12, waitlist: 0 } },
    registration: null,
    ...overrides,
  }
}

/** Opens a place of the village: its picture on the whole screen first, then a tap goes in (owner request, 5 December 2026). */
async function enter(user: ReturnType<typeof userEvent.setup>, place: string) {
  await user.click(await screen.findByRole('button', { name: place }))
  const door = screen.queryByRole('button', { name: `Enter ${place}` })
  if (door) await user.click(door)
}

async function openEvent(user: ReturnType<typeof userEvent.setup>) {
  await enter(user, 'Race info')
  expect(screen.getByRole('tab', { name: 'Event' })).toHaveAttribute('aria-selected', 'true')
}

describe('Sunday Major for the player (phase 2)', () => {
  beforeEach(() => {
    call.mockReset()
    race.mockReset()
    // A live race left polling by an earlier test gets an answer.
    race.mockResolvedValue({ ok: false, error: 'offline' })
  })

  it('shows the next Major above the races, registers, saves the plan and confirms READY', async () => {
    const user = userEvent.setup()
    seedCareer(withAthlete({ ...newGame(), consumables: { gel: 1, bar: 0 } }, { xp: 0 }))
    let current = major()
    call.mockImplementation(async (request: MajorAction = { action: "majors" }) => {
      if (request.action === 'register') current = { ...current, registration: { categoryIdx: 1, raceId: 'RACE-002', level: 1, list: 'main', status: 'REGISTERED', registeredAt: '', readyAt: null, plan: null } }
      if (request.action === 'save-plan') current = { ...current, registration: { ...current.registration!, plan: request.plan } }
      if (request.action === 'ready') current = { ...current, registration: { ...current.registration!, status: 'READY', readyAt: 'now' } }
      return { ok: true, majors: [current] }
    })

    await renderApp('/races')
    await user.click(await screen.findByRole('link', { name: /Major de Noviembre/ }))
    // The Major opens on its village (owner request, 4 December 2026); Race info holds the event
    // and the plan (owner feedback, 5 December 2026).
    await openEvent(user)
    expect(await screen.findByRole('heading', { level: 1, name: 'Major de Noviembre' })).toBeInTheDocument()
    expect(screen.getByText('Registration open')).toBeInTheDocument()
    expect(screen.getByText('Riverside Trail · 8 km · +220 m')).toBeInTheDocument()
    // The player's category (level 1) is marked.
    const categories = within(screen.getByRole('list', { name: 'Your category' }))
    expect(categories.getByText('Banda 1 · levels 1–8').closest('li')).toHaveAttribute('aria-current', 'true')
    expect(categories.getByText('12/50 registered · 0 waiting')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Register (free)' }))
    expect(call).toHaveBeenCalledWith({ action: 'register', id: ID })
    expect(await screen.findByText("You're registered")).toBeInTheDocument()
    expect(screen.getByText(/READY opens/)).toBeInTheDocument()

    // The plan: a style fills the segments, a segment's tab shows what each choice gives there,
    // a stop changed by hand, the gel taken; every change is saved at once.
    await user.click(screen.getByRole('tab', { name: 'Plan' }))
    await user.click(screen.getByRole('button', { name: 'Aggressive' }))
    expect(screen.getByRole('tab', { name: 'Segment 1' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Start → Aid station 1')).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Pace on this segment' })).toBeInTheDocument()
    expect(screen.getByText(/^With this plan: finish in/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Quick' }))
    await user.click(screen.getByRole('button', { name: /^Energy gel/ }))
    const saves = call.mock.calls.filter(([r]) => r.action === 'save-plan')
    expect(saves).toHaveLength(3)
    expect(saves.at(-1)![0].plan).toMatchObject({ style: 'aggressive', gel: true, bar: false, segments: [{ stop: 'quick' }, { stop: null }] })
    expect(await screen.findByText('Saved: READY and the race use this plan.')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Segment 2' }))
    expect(screen.getByText('Aid station 1 → Finish')).toBeInTheDocument()

    // Withdrawing is offered until the start, below the Event.
    await user.click(screen.getByRole('tab', { name: 'Event' }))
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeInTheDocument()
  })

  it('offers the event\'s distances: registers for the one chosen and moves to another (owner request, 2 December 2026)', async () => {
    const user = userEvent.setup()
    seedCareer()
    const categories = [
      { idx: 1, name: 'Banda 1', minLevel: 1, maxLevel: 8, raceId: 'RACE-006' },
      { idx: 2, name: 'Banda 2', minLevel: 9, maxLevel: null, raceId: 'RACE-006' },
      { idx: 3, name: 'Banda 1', minLevel: 1, maxLevel: 8, raceId: 'RACE-002' },
      { idx: 4, name: 'Banda 2', minLevel: 9, maxLevel: null, raceId: 'RACE-002' },
    ]
    let current = major({ raceId: 'RACE-006', raceIds: ['RACE-006', 'RACE-002'], categories, entrants: { 1: { main: 3, waitlist: 0 }, 3: { main: 7, waitlist: 0 } } })
    const registration = (raceId: string, categoryIdx: number) => ({ categoryIdx, raceId, level: 1, list: 'main' as const, status: 'REGISTERED' as const, registeredAt: '', readyAt: null, plan: null })
    call.mockImplementation(async (request: MajorAction = { action: 'majors' }) => {
      if (request.action === 'register') current = { ...current, registration: registration(request.raceId!, request.raceId === 'RACE-002' ? 3 : 1) }
      if (request.action === 'change-distance') current = { ...current, registration: registration(request.raceId, request.raceId === 'RACE-002' ? 3 : 1) }
      return { ok: true, majors: [current] }
    })
    await renderApp(`/majors/${ID}`)
    await openEvent(user)
    // The distances, shortest first; the first one is looked at.
    const distances = within(await screen.findByRole('radiogroup', { name: 'Distances' }))
    expect(distances.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Riverside Trail8 km · +220 m', 'Wildwood Ascent18 km · +950 m'])
    expect(distances.getByRole('radio', { name: /Wildwood Ascent/ })).toHaveAttribute('aria-checked', 'true')
    expect(within(screen.getByRole('list', { name: 'Your category' })).getByText('3/50 registered · 0 waiting')).toBeInTheDocument()

    // The short one: its own categories, and registering is for it.
    await user.click(distances.getByRole('radio', { name: /Riverside Trail/ }))
    expect(screen.getByText('Riverside Trail · 8 km · +220 m')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Your category' })).getByText('7/50 registered · 0 waiting')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Register for Riverside Trail (free)' }))
    expect(call).toHaveBeenCalledWith({ action: 'register', id: ID, raceId: 'RACE-002' })
    expect(await screen.findByText('Your distance')).toBeInTheDocument()

    // Looking at the long one again: moving to it is offered.
    await user.click(distances.getByRole('radio', { name: /Wildwood Ascent/ }))
    await user.click(screen.getByRole('button', { name: 'Switch to Wildwood Ascent' }))
    expect(call).toHaveBeenCalledWith({ action: 'change-distance', id: ID, raceId: 'RACE-006' })
    expect(await screen.findByText('Distance changed. Your plan starts again for this course.')).toBeInTheDocument()
    expect(distances.getByRole('radio', { name: /Wildwood Ascent/ })).toHaveTextContent('Your distance')
  })

  it('offers READY in its window and shows a locked grid and an absence', async () => {
    const user = userEvent.setup()
    seedCareer()
    let current = major({
      readyOpenAt: new Date(Date.now() - 60_000).toISOString(),
      registration: { categoryIdx: 1, raceId: 'RACE-002', level: 1, list: 'main', status: 'REGISTERED', registeredAt: '', readyAt: null, plan: null },
    })
    call.mockImplementation(async (request: MajorAction = { action: "majors" }) => {
      if (request.action === 'ready') current = { ...current, registration: { ...current.registration!, status: 'READY', readyAt: 'now' } }
      return { ok: true, majors: [current] }
    })
    const first = await renderApp(`/majors/${ID}`)
    await openEvent(user)
    expect(await screen.findByText('READY window open')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: "I'm READY" }))
    expect(call).toHaveBeenCalledWith({ action: 'ready', id: ID })
    expect(await screen.findByRole('button', { name: 'Update READY' })).toBeInTheDocument()
    first.unmount()

    current = { ...major({ status: 'LOCKED' }), registration: { ...current.registration!, status: 'ABSENT' } }
    await renderApp(`/majors/${ID}`)
    await openEvent(user)
    expect(await screen.findByText('Grid locked')).toBeInTheDocument()
    expect(screen.getByText("Absent: you weren't READY at the start")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: "I'm READY" })).not.toBeInTheDocument()
  })

  it('opens the start room in the last 5 minutes: the clock to the start, READY or not, and the plan', async () => {
    const user = userEvent.setup()
    seedCareer()
    const current = major({
      readyOpenAt: new Date(Date.now() - 60_000).toISOString(),
      scheduledStartAt: new Date(Date.now() + 3 * 60_000 + 30_000).toISOString(),
      registration: { categoryIdx: 1, raceId: 'RACE-002', level: 1, list: 'main', status: 'READY', registeredAt: '', readyAt: 'x', plan: null },
    })
    call.mockImplementation(async () => ({ ok: true, majors: [current] }))
    await renderApp(`/majors/${ID}`)
    const room = await screen.findByRole('region', { name: 'Start room' })
    expect(within(room).getByRole('timer')).toHaveTextContent(/^00:03:(2|3)\d$/)
    expect(within(room).getByText("You're READY: the race opens here by itself at the start.")).toBeInTheDocument()
    // The clock at the top right too.
    expect(screen.getByRole('timer', { name: 'Time to the start' })).toHaveTextContent(/^00:03:/)
    await user.click(within(room).getByRole('button', { name: 'Review my plan' }))
    expect(screen.getByRole('tab', { name: 'Segment 1' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '← Back to the start room' }))
    expect(screen.getByRole('region', { name: 'Start room' })).toBeInTheDocument()
  })

  it('shows the server’s refusal', async () => {
    const user = userEvent.setup()
    seedCareer()
    call.mockImplementation(async (request: MajorAction = { action: "majors" }) => (request.action === 'register' ? { ok: false, error: 'closed' } : { ok: true, majors: [major()] }))
    await renderApp(`/majors/${ID}`)
    await openEvent(user)
    await user.click(screen.getByRole('button', { name: 'Register (free)' }))
    expect(await screen.findByText('Registration is closed.')).toBeInTheDocument()
  })

  it('shows the live race on the grid: the aid-station decision with its countdown, the plan if none, and the standings', async () => {
    const user = userEvent.setup()
    seedCareer()
    const racing = major({ status: 'RUNNING', registration: { categoryIdx: 1, raceId: 'RACE-002', level: 1, list: 'main', status: 'RACING', registeredAt: '', readyAt: 'x', plan: null } })
    call.mockImplementation(async () => ({ ok: true, majors: [racing] }))
    let myDecision: { stop: string; intensity: string; source: string } | null = null
    const row = (slot: number, position: number, timeS: number, extra = {}) => ({ slot, position, timeS, gapS: timeS - 1300, name: `Rival ${slot}.`, country: 'FR', me: false, intensity: 'target', auto: false, ...extra })
    race.mockImplementation(async (request: { action: string; stop?: string; intensity?: string }) => {
      if (request.action === 'decide') myDecision = { stop: request.stop!, intensity: request.intensity!, source: 'PLAYER' }
      return {
        ok: true,
        now: new Date().toISOString(),
        race: {
          category: { idx: 1, name: 'Banda 1', phase: 'PA', segment: 0, segments: 2, phaseEndsAt: new Date(Date.now() + 60_000).toISOString() },
          standings: [row(2, 1, 1300), row(1, 2, 1310, { name: 'Demo Runner', me: true }), row(3, 3, 1330, { name: 'Bea' })],
          me: {
            slot: 1, elapsedS: 1310, energy: 72, fatigue: 28, next: 'target',
            // 5th after the first segment, 2nd now: three places gained.
            splits: [
              { intensity: 'target', segmentS: 600, arrivalS: 600, fatigue: 20, position: 5, stop: 'normal', stopS: 60, fatigueAfterStop: 18 },
              { intensity: 'target', segmentS: 650, arrivalS: 1310, fatigue: 28, position: 2 },
            ],
          },
          myDecision,
          planned: { stop: 'normal', intensity: 'target' },
          runningS: 150,
          windowS: 90,
        },
      }
    })
    await renderApp(`/majors/${ID}`)
    expect(await screen.findByText('Aid station 1 · your decision')).toBeInTheDocument()
    expect(screen.getByText(/left$/)).toBeInTheDocument()
    expect(screen.getByText('Ahead · Rival 2.')).toBeInTheDocument()
    expect(screen.getByLabelText('Positions gained on this segment: 3')).toHaveTextContent('+3')
    expect(screen.getByText('+0:10')).toBeInTheDocument()
    expect(screen.getByText("If you don't decide: Normal stop · Target pace (your plan).")).toBeInTheDocument()
    // Immersive: no app bars while racing, one way out (owner request, 15 November 2026).
    expect(screen.queryByRole('navigation', { name: /main/i })).toBeNull()
    expect(screen.getByRole('link', { name: 'Leave the race screen' })).toHaveAttribute('href', '/races')
    // What comes next at the aid station: the next segment and Fatigue / energy.
    const next = screen.getByRole('region', { name: 'Next: segment 2' })
    expect(next).toHaveTextContent(/km · \+\d+ m · −\d+ m/)
    expect(next).toHaveTextContent('Fatigue28')
    expect(next).toHaveTextContent('Energy72')
    await user.click(screen.getByRole('button', { name: 'Slow' }))
    await user.click(screen.getByRole('button', { name: 'Easy' }))
    await user.click(screen.getByRole('button', { name: 'Confirm decision' }))
    expect(race).toHaveBeenCalledWith({ action: 'decide', id: ID, segment: 0, stop: 'slow', intensity: 'easy' })
    expect(await screen.findByText('Sent: Slow stop · Easy. You can change it until the window closes.')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Standings' }))
    const table = within(screen.getByRole('list', { name: 'Standings' }))
    expect(table.getAllByRole('listitem')).toHaveLength(3)
    expect(table.getByText('Demo Runner').closest('li')).toHaveAttribute('aria-current', 'true')
    // NPCs are not identifiable: no tag on anyone else's row.
    expect(table.queryByText('NPC')).toBeNull()
    expect(within(table.getByText('Bea').closest('li')!).queryByText('auto')).toBeNull()
    // A runner's name opens their card (owner request, 4 December 2026).
    runnerCard.mockResolvedValue({ name: 'Bea', country: 'ES', xp: 900, sex: 'female' })
    await user.click(table.getByRole('button', { name: 'Bea' }))
    const card = await screen.findByRole('dialog', { name: 'Bea' })
    expect(runnerCard).toHaveBeenCalledWith('Bea')
    expect(within(card).getByRole('link', { name: 'Visit Base Camp' })).toHaveAttribute('href', '/base-camp/visit/Bea')
    expect(table.queryByRole('button', { name: 'Demo Runner' })).toBeNull()
  })

  it('ends with the awards: the category podium with the player\'s face, their place and prize, once', async () => {
    const user = userEvent.setup()
    seedCareer()
    window.localStorage.removeItem(`major-awards-seen:${ID}`)
    const finished = major({ status: 'RUNNING', registration: { categoryIdx: 1, raceId: 'RACE-002', level: 1, list: 'main', status: 'RACING', registeredAt: '', readyAt: 'x', plan: null } })
    call.mockImplementation(async () => ({ ok: true, majors: [finished] }))
    const row = (slot: number, position: number, timeS: number, extra = {}) => ({ slot, position, timeS, gapS: timeS - 1300, name: `Rival ${slot}.`, country: 'FR', me: false, intensity: 'target', auto: false, ...extra })
    race.mockImplementation(async () => ({
      ok: true,
      now: new Date().toISOString(),
      race: {
        category: { idx: 1, name: 'Banda 1', phase: 'FINISHED', segment: 1, segments: 2, phaseEndsAt: null },
        // The winner has a face (owner request, 30 November 2026); a runner without one, their initial.
        standings: [
          row(2, 1, 1300, { face: { sex: 'female', appearance: { hair: 'natural', skin: 'tone-3', outfit: 'none' } } }),
          row(1, 2, 1310, { name: 'Demo Runner', me: true }),
          row(3, 3, 1330, { name: 'Bea' }),
          row(4, 4, 1400),
        ],
        me: { slot: 1, elapsedS: 1310, energy: 60, fatigue: 40, next: 'target', splits: [] },
        myDecision: null,
        planned: null,
        prize: { coins: 120, xp: 300, points: 45 },
        runningS: 150,
        windowS: 90,
      },
    }))
    await renderApp(`/majors/${ID}`)
    expect(await screen.findByRole('heading', { name: 'Awards · Banda 1' })).toBeInTheDocument()
    const podium = within(screen.getByRole('list', { name: 'Podium' }))
    expect(podium.getAllByRole('listitem').map((li) => li.textContent?.slice(-1))).toEqual(['2', '1', '3'])
    expect(podium.getByText(/You$/).closest('li')).toContainElement(podium.getByText('2'))
    const winner = podium.getByText(/Rival 2\./).closest('li')!
    expect(winner.querySelector('svg, img')).not.toBeNull()
    expect(within(winner).queryByText('R')).toBeNull()
    expect(within(podium.getByText(/Bea/).closest('li')!).getByText('B')).toBeInTheDocument()
    const mine = screen.getByRole('region', { name: 'Your result' })
    expect(mine).toHaveTextContent('2nd of 4')
    expect(mine).toHaveTextContent('+120 coins · +300 XP · +45 ranking points')
    await user.click(screen.getByRole('button', { name: 'See the standings' }))
    expect(screen.queryByRole('heading', { name: 'Awards · Banda 1' })).toBeNull()
    expect(window.localStorage.getItem(`major-awards-seen:${ID}`)).toBe('1')
  })

  it('follows a running segment live: checkpoints on the profile, the top 5 and the player\'s place', async () => {
    seedCareer()
    const racing = major({ status: 'RUNNING', registration: { categoryIdx: 1, raceId: 'RACE-002', level: 1, list: 'main', status: 'RACING', registeredAt: '', readyAt: 'x', plan: null } })
    call.mockImplementation(async () => ({ ok: true, majors: [racing] }))
    const live = (slot: number, name: string, departS: number, arriveS: number, me = false) => ({ slot, name, country: 'FR', me, departS, arriveS })
    race.mockImplementation(async () => ({
      ok: true,
      now: new Date().toISOString(),
      race: {
        // The running phase is over: the last checkpoint, the official order (by arrival).
        category: { idx: 1, name: 'Banda 1', phase: 'RUNNING', segment: 0, segments: 2, phaseEndsAt: new Date(Date.now() - 500).toISOString() },
        standings: [],
        me: { slot: 1, elapsedS: 0, energy: 80, fatigue: 20, next: 'target', splits: [] },
        myDecision: null,
        planned: null,
        prize: null,
        runningS: 60,
        windowS: 60,
        live: [live(1, 'Demo Runner', 0, 1900, true), live(2, 'Rival 2.', 0, 1800), live(3, 'Bea', 0, 2000), live(4, 'Cris', 0, 2100), live(5, 'Dani', 0, 2200), live(6, 'Eli', 0, 2300)],
      },
    }))
    await renderApp(`/majors/${ID}`)
    const tracker = await screen.findByRole('region', { name: 'Live · checkpoint 8 of 8' })
    const top = within(tracker).getAllByRole('listitem')
    expect(top.map((li) => li.textContent)).toEqual(['1Rival 2.Leader', '2Demo Runner+1:40', '3Bea+3:20', '4Cris+5:00', '5Dani+6:40'])
    expect(top[1]).toHaveAttribute('aria-current', 'true')
    expect(within(tracker).getByText('2º')).toBeInTheDocument()
    // Live gaps to the runners just ahead and just behind (at the last checkpoint passed).
    expect(within(tracker).getByText('Ahead · Rival 2.')).toBeInTheDocument()
    expect(within(tracker).getAllByText('+1:40')).toHaveLength(2)
    expect(within(tracker).getByText('Behind · Bea')).toBeInTheDocument()
  })

  it('opens on the Major Village: four places, each opening over it (owner request, 4 December 2026)', async () => {
    const user = userEvent.setup()
    seedCareer({ ...newGame(), coins: 100 })
    chatRead.mockResolvedValue({ state: 'open', moderator: false, muted: false, banned: false, messages: [], silenced: [] })
    call.mockImplementation(async () => ({ ok: true, majors: [major()] }))
    await renderApp(`/majors/${ID}`)
    // The whole screen, no tabs and no app bars: the village, the Major's name; Register is in Race info.
    const village = await screen.findByRole('group', { name: 'Major de Noviembre village: swipe and tap a place' })
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Major de Noviembre' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Register (free)' })).not.toBeInTheDocument()
    for (const place of ['Expo', 'Social', 'Podium', 'Race info']) expect(within(village).getByRole('button', { name: place })).toBeInTheDocument()

    // Race info: the course's figures and its aid stations, then back to the village.
    await enter(user, 'Race info')
    const info = screen.getByRole('region', { name: 'Race info' })
    // It opens on the Event, then the Plan, then the course.
    expect(within(info).getByRole('tab', { name: 'Event' })).toHaveAttribute('aria-selected', 'true')
    expect(within(info).getByText('Registration open')).toBeInTheDocument()
    await user.click(within(info).getByRole('tab', { name: 'Course' }))
    expect(within(info).getByText('Riverside Trail')).toBeInTheDocument()
    expect(within(info).getByText('8 km')).toBeInTheDocument()
    expect(within(info).getByText('+220 m')).toBeInTheDocument()
    expect(within(info).getByText('Aid station 1')).toBeInTheDocument()
    expect(within(info).getByText('Finish')).toBeInTheDocument()
    expect(within(info).getByText('Sponsor stands coming soon.')).toBeInTheDocument()
    await user.click(within(info).getByRole('button', { name: '← Village' }))

    // The expo's shop: the items the owner put on sale, bought as in the shop (owner request, 4 December 2026).
    await enter(user, 'Expo')
    const shop = within(screen.getByRole('list', { name: 'Shop' }))
    await user.click(shop.getByRole('button', { name: /^Gels & bars/ }))
    expect(screen.getByRole('heading', { name: 'Gels & bars' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Buy pack of 3/ }))
    expect(await screen.findByText(/bought for 10 coins\./)).toBeInTheDocument()
    await user.click(within(screen.getByRole('region', { name: 'Expo' })).getByRole('button', { name: /Expo/ }))
    expect(screen.getByRole('list', { name: 'Shop' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '← Village' }))
    // The podium waits for the race; the social area opens the chat.
    await enter(user, 'Podium')
    expect(screen.getByText(/The podium is set once the race is run/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '← Village' }))
    await enter(user, 'Social')
    await user.click(screen.getByRole('button', { name: 'Join the chat' }))
    expect(await screen.findByRole('dialog', { name: 'Major de Noviembre · chat' })).toBeInTheDocument()
    expect(chatRead).toHaveBeenCalledWith('major', ID)
  })

  it("shows a finished Major's podium in the village to its runners", async () => {
    const user = userEvent.setup()
    seedCareer()
    const done = major({ status: 'FINISHED', scheduledStartAt: new Date(Date.now() - 2 * hour).toISOString(), registration: { categoryIdx: 1, raceId: 'RACE-002', level: 1, list: 'main', status: 'RACING', registeredAt: '', readyAt: 'x', plan: null } })
    call.mockImplementation(async () => ({ ok: true, majors: [done] }))
    const row = (slot: number, position: number, timeS: number, name: string, me = false) => ({ slot, position, timeS, gapS: timeS - 1300, name, country: 'FR', me, face: null, intensity: 'target', auto: false })
    race.mockResolvedValue({
      ok: true,
      now: new Date().toISOString(),
      race: {
        category: { idx: 1, name: 'Banda 1', phase: 'FINISHED', segment: 1, segments: 2, phaseEndsAt: null },
        standings: [row(2, 1, 1300, 'Bea'), row(1, 2, 1310, 'Demo Runner', true), row(3, 3, 1330, 'Rival 3.'), row(4, 4, 1400, 'Rival 4.')],
        me: null,
        myDecision: null,
        planned: null,
        runningS: 150,
        windowS: 90,
      },
    })
    try {
      window.localStorage.setItem(`major-awards-seen:${ID}`, '1')
    } catch {
      // No storage: the awards show over the race, closed below.
    }
    await renderApp(`/majors/${ID}`)
    await user.click(await screen.findByRole('button', { name: 'Go to the Major Village →' }))
    await enter(user, 'Podium')
    expect(await screen.findByText('Podium · Banda 1')).toBeInTheDocument()
    const podium = within(screen.getByRole('list', { name: 'Podium' }))
    expect(podium.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1Bea0:21:40', '2Demo Runner0:21:50', '3Rival 3.0:22:10'])
    expect(within(screen.getByRole('list', { name: 'Standings' })).getAllByRole('listitem')).toHaveLength(4)
  })
})
