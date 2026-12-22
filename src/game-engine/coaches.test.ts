import { describe, expect, it } from 'vitest'
import { COACHES, COACH_PERIOD_WEEKS, DEFAULT_COACH, parseCoaches } from '../domain/coaches/coaches'
import { parseGameState } from '../repositories/gameRepository'
import { execute, newGame, onSunday, T0, withEntry, withSession } from '../test/gameFixtures'
import { activeCoach, coachedAttributes, coachWeeksLeft, hireCoach, renewCoach } from './coaches'
import type { GameState } from './gameState'
import { startRace } from './races'

const rich = (coins = 1000): GameState => ({ ...newGame(), coins })

function hire(state: GameState, id: string): GameState {
  const coach = COACHES.find((c) => c.id === id)!
  const hired = hireCoach(state, id, coach.salary)
  if (!hired.ok) throw new Error(hired.error)
  return hired.state
}

/** Runs the current week to its end with Rest days, so the next week starts. */
function finishWeek(state: GameState): GameState {
  const week = state.week.number
  while (state.week.number === week) state = execute(withSession(state, 'rest')).state
  return state
}

describe('the coaches table (owner decision, 22 December 2026)', () => {
  it('has the six coaches: two free, two mid (75, +1), two elite (125, +2), each with its own attribute', () => {
    expect(COACHES.map((c) => [c.id, c.level, c.salary, c.bonus, c.attribute])).toEqual([
      ['chloe', 0, 0, 0, null],
      ['kaito', 0, 0, 0, null],
      ['anna', 1, 75, 1, 'endurance'],
      ['ethan', 1, 75, 1, 'speed'],
      ['keiko', 2, 125, 2, 'climbing'],
      ['javier', 2, 125, 2, 'technical'],
    ])
    expect(DEFAULT_COACH.id).toBe('chloe')
    expect(COACH_PERIOD_WEEKS).toBe(4)
  })

  it('refuses a broken table', () => {
    const head = 'id,level,salary,bonus,attribute,sex,portrait\n'
    expect(() => parseCoaches(head + 'a,1,75,1,,female,x')).toThrow(/needs an attribute/)
    expect(() => parseCoaches(head + 'a,1,75,1,speed,female,x')).toThrow(/at least one coach must be free/)
    expect(() => parseCoaches(head + 'a,0,0,0,,female,x\na,0,0,0,,male,y')).toThrow(/twice/)
    expect(() => parseCoaches(head + 'a,0,0,0,flying,female,x')).toThrow(/unknown attribute/)
  })
})

describe('hiring a coach', () => {
  it('starts every career with the first free coach, and older careers too', () => {
    expect(activeCoach(newGame()).id).toBe('chloe')
    expect(coachWeeksLeft(newGame())).toBeNull()
  })

  it('switches between free coaches without paying', () => {
    const state = hire(rich(), 'kaito')
    expect(state.coins).toBe(1000)
    expect(state.coachHire).toEqual({ id: 'kaito' })
  })

  it('pays a paid coach for 4 training weeks, counting the current one', () => {
    const state = hire(rich(), 'keiko')
    expect(state.coins).toBe(875)
    expect(state.coachHire).toEqual({ id: 'keiko', paidThroughWeek: 4 })
    expect(coachWeeksLeft(state)).toBe(4)
  })

  it('never charges twice: hiring the coach already there is refused', () => {
    const state = hire(rich(), 'anna')
    expect(hireCoach(state, 'anna', 75)).toEqual({ ok: false, error: 'already-hired' })
  })

  it('refuses an unknown coach, a changed salary and a balance too small, leaving coins as they were', () => {
    expect(hireCoach(rich(), 'nobody', 0)).toEqual({ ok: false, error: 'unknown-coach' })
    expect(hireCoach(rich(), 'anna', 50)).toEqual({ ok: false, error: 'salary-changed' })
    expect(hireCoach(rich(74), 'anna', 75)).toEqual({ ok: false, error: 'insufficient-coins' })
    expect(hireCoach(rich(75), 'anna', 75)).toMatchObject({ ok: true, state: { coins: 0 } })
  })

  it('switching to another paid coach pays the new one from now; nothing is refunded', () => {
    const state = hire(hire(rich(), 'anna'), 'javier')
    expect(state.coins).toBe(1000 - 75 - 125)
    expect(state.coachHire).toEqual({ id: 'javier', paidThroughWeek: 4 })
  })
})

describe('salary every 4 training weeks', () => {
  it('pays again when week 5 starts, once, and not before', () => {
    let withCoach = hire(rich(), 'anna')
    let without = rich(925)
    for (let week = 1; week <= 3; week++) {
      withCoach = finishWeek(withCoach)
      without = finishWeek(without)
      expect(withCoach.coins).toBe(without.coins)
    }
    // Week 4 ends: week 5 starts a new period, paid at once.
    withCoach = finishWeek(withCoach)
    without = finishWeek(without)
    expect(withCoach.week.number).toBe(5)
    expect(withCoach.coins).toBe(without.coins - 75)
    expect(withCoach.coachHire).toEqual({ id: 'anna', paidThroughWeek: 8 })
    expect(coachWeeksLeft(withCoach)).toBe(4)
    // Running the new week's start again changes nothing.
    expect(renewCoach(withCoach)).toBe(withCoach)
  })

  it('without the coins, the player goes back to the first free coach; coins and progress stay', () => {
    const hired = hire(rich(75), 'anna')
    const state = { ...hired, coachHire: { id: 'anna', paidThroughWeek: 1 } }
    const next = finishWeek(state)
    const plain = finishWeek({ ...state, coachHire: { id: 'chloe' } })
    expect(next.coachHire).toEqual({ id: 'chloe', left: { id: 'anna', week: 2 } })
    expect(next.coins).toBe(plain.coins)
    expect(next.coins).toBeGreaterThanOrEqual(0)
    expect(next.athlete).toEqual(plain.athlete)
  })

  it('a coach taken out of the table, or made free, costs nothing', () => {
    const gone = renewCoach({ ...rich(), coachHire: { id: 'retired', paidThroughWeek: 0 } })
    expect(gone.coins).toBe(1000)
    expect(gone.coachHire).toEqual({ id: 'chloe' })
  })

  it('keeps the coach through a save and a load', () => {
    const state = hire(rich(), 'keiko')
    expect(parseGameState(JSON.parse(JSON.stringify(state)), T0)).toEqual(state)
    const left = { ...state, coachHire: { id: 'chloe', left: { id: 'keiko', week: 5 } } }
    expect(parseGameState(JSON.parse(JSON.stringify(left)), T0)).toEqual(left)
    // A broken coach record falls back to the free coach rather than losing the career.
    const broken = parseGameState({ ...JSON.parse(JSON.stringify(state)), coachHire: { id: 7 } }, T0)
    expect(broken && activeCoach(broken).id).toBe('chloe')
  })
})

describe('the coach in races only', () => {
  it('adds the bonus to the race copy of the attribute, never to the runner', () => {
    const state = hire(rich(), 'keiko')
    const attrs = state.athlete.attributes
    expect(coachedAttributes(state, attrs)).toEqual({ ...attrs, climbing: attrs.climbing + 2 })
    expect(coachedAttributes(rich(), attrs)).toEqual(attrs)
  })

  it('a race started with a coach runs with the bonus; the runner keeps their own attributes', () => {
    const base = hire(rich(), 'javier')
    const entered = withEntry(base, 'RACE-007')
    const state = onSunday(entered.state)
    const started = startRace(state, { week: 1, dayIndex: 6 }, entered.entry.id, { intensity: 'target', gel: false, bar: false }, T0)
    if (!started.ok) throw new Error(started.error)
    expect(started.state.activeRace!.attributes.technical).toBe(state.athlete.attributes.technical + 2)
    expect(started.state.athlete.attributes).toEqual(state.athlete.attributes)
  })

  it('never changes training: the same session gives the same result with any coach', () => {
    const plain = execute(withSession(rich(), 'long-run'))
    const coached = execute(withSession(hire(rich(), 'anna'), 'long-run'))
    expect(coached.outcome).toEqual(plain.outcome)
    expect(coached.state.athlete).toEqual(plain.state.athlete)
  })
})
