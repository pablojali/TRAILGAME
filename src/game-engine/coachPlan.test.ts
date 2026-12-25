import { describe, expect, it } from 'vitest'
import { COACHES } from '../domain/coaches/coaches'
import type { SessionType } from '../domain/training/sessions'
import { parseGameState } from '../repositories/gameRepository'
import { execute, newGame, T0, withAthlete, withEntry, withSession } from '../test/gameFixtures'
import { applyCoachPlan, coachOption, coachWeekOptions, COACH_FATIGUE_HIGH, projectWeekEnd } from './coachPlan'
import { hireCoach } from './coaches'
import type { FinishedRaceEntry, GameState, RaceResult } from './gameState'
import { planSession, previewSession } from './training'

// The coach's weekly plan (owner brief, 25 December 2026).

function hire(state: GameState, id: string): GameState {
  const coach = COACHES.find((c) => c.id === id)!
  const hired = hireCoach({ ...state, coins: 1000 }, id, coach.salary)
  if (!hired.ok) throw new Error(hired.error)
  return hired.state
}

/** Plays `days` Rest days, so the week moves on. */
function advance(state: GameState, days: number): GameState {
  for (let i = 0; i < days; i++) state = execute(withSession(state, 'rest')).state
  return state
}

/** A race run last Sunday (only what the coach reads of it). */
function ranLastWeek(state: GameState, raceId: string): GameState {
  const entry: FinishedRaceEntry = {
    id: `entry-${state.raceEntries.length + 1}`,
    raceId,
    entryType: 'standard',
    feePaid: 0,
    levelAtEntry: 1,
    enteredAt: T0,
    status: 'finished',
    result: { week: state.week.number - 1, day: 7 } as RaceResult,
  }
  return { ...state, raceEntries: [...state.raceEntries, entry] }
}

const recommended = (state: GameState) => coachWeekOptions(state).find((o) => o.recommended)!.strategy
const HARD: SessionType[] = ['intervals', 'hills', 'long-run', 'trail-technique']

describe('the coach weekly plan', () => {
  it('offers three plans at the start of a week, one advised, with a reason each (1)', () => {
    const options = coachWeekOptions(newGame())
    expect(options.map((o) => o.strategy)).toEqual(['load', 'pre-race', 'recovery'])
    expect(options.filter((o) => o.recommended)).toHaveLength(1)
    for (const option of options) {
      expect(option.sessions).toHaveLength(7)
      expect(option.reasons.length).toBeGreaterThan(0)
    }
  })

  it('a fresh runner with no race: the training load week, never two hard days in a row (2)', () => {
    const state = newGame()
    expect(recommended(state)).toBe('load')
    const load = coachOption(state, 'load').sessions
    expect(load.filter((s) => s !== 'rest').length).toBe(5)
    for (let i = 1; i < 7; i++) expect(HARD.includes(load[i]!) && HARD.includes(load[i - 1]!)).toBe(false)
    expect(coachOption(state, 'load').reasons[0]).toEqual({ id: 'fatigue-low', fatigue: Math.round(state.athlete.fatigue) })
  })

  it('a race on Sunday: recovery and activation, Saturday Rest, the race day left alone (3)', () => {
    const state = withEntry(newGame(), 'RACE-001').state
    expect(recommended(state)).toBe('pre-race')
    const plan = coachOption(state, 'pre-race')
    expect(plan.sessions[5]).toBe('rest')
    expect(plan.sessions[6]).toBeNull()
    expect(plan.sessions[4]).toBe('easy-run')
    expect(plan.reasons[0]).toEqual({ id: 'race-entered', race: 'Forest First Steps' })
  })

  it('after a hard race, or with high Fatigue: the strong recovery week (4)', () => {
    const afterRace = withAthlete(ranLastWeek(advance(newGame(), 7), 'RACE-009'), { fatigue: 40 })
    expect(recommended(afterRace)).toBe('recovery')
    expect(coachOption(afterRace, 'recovery').reasons[0]).toEqual({ id: 'hard-race', race: 'Sky Ridge Ultra' })
    const tired = withAthlete(newGame(), { fatigue: COACH_FATIGUE_HIGH })
    expect(recommended(tired)).toBe('recovery')
    const recovery = coachOption(tired, 'recovery').sessions
    expect(recovery.filter((s) => s === 'rest').length).toBeGreaterThanOrEqual(4)
    // A plan chosen anyway starts with Rest when Fatigue is high.
    expect(coachOption(tired, 'load').sessions[0]).toBe('rest')
  })

  it('entering on Monday: the whole week is planned for the race (5)', () => {
    const state = withEntry(newGame(), 'RACE-001').state
    expect(coachOption(state).sessions.slice(0, 6)).toEqual(['easy-run', 'intervals', 'rest', 'rest', 'easy-run', 'rest'])
  })

  it('entering on Thursday: no catching up, recovery and activation for the days left (6)', () => {
    const thursday = withEntry(hire(advance(newGame(), 3), 'keiko'), 'RACE-001').state
    const plan = coachOption(thursday)
    expect(plan.strategy).toBe('pre-race')
    expect(plan.sessions).toEqual([null, null, null, 'rest', 'easy-run', 'rest', null])
    expect(plan.reasons).toContainEqual({ id: 'late-entry' })
  })

  it('entering on Saturday: Rest, nothing more (7)', () => {
    const saturday = withEntry(advance(newGame(), 5), 'RACE-001').state
    expect(coachOption(saturday).sessions).toEqual([null, null, null, null, null, 'rest', null])
  })

  it('a load week chosen, then a race entered: the coach plans the days left again (8)', () => {
    let state = applyCoachPlan(newGame(), coachOption(newGame(), 'load'))
    expect(state.week.coachPlan).toBe('load')
    state = advance(state, 2)
    state = withEntry(state, 'RACE-001').state
    const revised = coachOption(state)
    expect(revised.strategy).toBe('pre-race')
    state = applyCoachPlan(state, revised)
    expect(state.week.coachPlan).toBe('pre-race')
    expect(state.week.days.slice(2).map((d) => d.session)).toEqual(['rest', 'rest', 'easy-run', 'rest', 'rest'])
  })

  it('the player changes any planned day, and the plan travels with the career (9)', () => {
    let state = applyCoachPlan(newGame(), coachOption(newGame(), 'load'))
    const changed = planSession(state, { week: 1, dayIndex: 2 }, 'trail-technique')
    if (!changed.ok) throw new Error(changed.error)
    state = changed.value
    expect(state.week.days[2]!.session).toBe('trail-technique')
    const saved = parseGameState(JSON.parse(JSON.stringify(state)), T0)!
    expect(saved.week.coachPlan).toBe('load')
    expect(saved.week.days[2]!.session).toBe('trail-technique')
  })

  it('never touches a day already done (10)', () => {
    const done = execute(withSession(newGame(), 'strength')).state
    const before = done.week.days[0]!
    const after = applyCoachPlan(done, { strategy: 'load', sessions: ['hills', 'rest', 'rest', 'rest', 'rest', 'rest', 'rest'] })
    expect(after.week.days[0]).toEqual(before)
    expect(coachOption(done, 'load').sessions[0]).toBeNull()
  })

  it('a better coach gives better advice: specialty, race profile, Fatigue planned to Sunday (11)', () => {
    const free = coachOption(newGame(), 'load')
    const anna = coachOption(hire(newGame(), 'anna'), 'load') // level 1, endurance
    expect(free.sessions[3]).toBe('hills')
    expect(anna.sessions[3]).toBe('long-run')
    expect(anna.reasons).toContainEqual({ id: 'specialty', attribute: 'endurance' })
    expect(free.reasons).toHaveLength(1)

    // Level 2, climbing, a steep race: hills on the quality day, and the Fatigue on race morning.
    const keiko = coachOption(withEntry(hire(newGame(), 'keiko'), 'RACE-006').state, 'pre-race')
    expect(keiko.sessions[1]).toBe('hills')
    expect(keiko.reasons).toContainEqual({ id: 'race-profile', profile: 'climb' })
    expect(keiko.reasons.some((r) => r.id === 'sunday-fatigue')).toBe(true)
    expect(keiko.reasons.length).toBeLessThanOrEqual(3)
  })

  it('calls the runner fresh only under 30 Fatigue', () => {
    expect(coachOption(withAthlete(newGame(), { fatigue: 49 }), 'load').reasons[0]).toEqual({ id: 'fatigue', fatigue: 49 })
    expect(coachOption(withAthlete(newGame(), { fatigue: 29 }), 'load').reasons[0]).toEqual({ id: 'fatigue-low', fatigue: 29 })
  })

  it('a planning coach keeps Fatigue under its cap where a free coach does not', () => {
    const tired = withAthlete(newGame(), { fatigue: 55 })
    const free = coachOption(tired, 'load').sessions
    const elite = coachOption(hire(tired, 'javier'), 'load').sessions
    const hardDays = (s: (SessionType | null)[]) => s.filter((x) => x && HARD.includes(x)).length
    expect(hardDays(elite)).toBeLessThan(hardDays(free))
  })

  it('no coach changes progression: the same session gives the same XP, Fitness, Fatigue and attribute (12)', () => {
    const base = newGame()
    for (const id of ['kaito', 'anna', 'keiko', 'javier']) {
      const coached = hire(base, id)
      for (const session of ['intervals', 'long-run', 'hills', 'rest'] as SessionType[]) {
        expect(previewSession(coached, session)).toEqual(previewSession(base, session))
      }
    }
  })
})

describe('the week end a plan leads to', () => {
  it('projects Fitness and Fatigue as the sessions would leave them, stopping before a race', () => {
    const state = newGame()
    const option = coachOption(state, 'load')
    let played = applyCoachPlan(state, option)
    for (let i = 0; i < 7; i++) played = execute(played).state
    const end = projectWeekEnd(state, option)
    expect(end).toEqual({ fitness: played.athlete.fitness, fatigue: played.athlete.fatigue })
    const recovery = projectWeekEnd(state, coachOption(state, 'recovery'))
    expect(recovery.fatigue).toBeLessThan(end.fatigue)
    const raced = withEntry(state, 'RACE-001').state
    const beforeRace = projectWeekEnd(raced, coachOption(raced))
    expect(beforeRace.fatigue).toBeGreaterThanOrEqual(0)
  })
})
