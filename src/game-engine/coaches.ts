import type { Attributes } from '../domain/athlete/athlete'
import { COACH_PERIOD_WEEKS, DEFAULT_COACH, getCoach, type Coach } from '../domain/coaches/coaches'
import type { CoachHire, GameState } from './gameState'

/**
 * Coaches (owner decision, 22 December 2026). One coach at a time. A paid coach is paid when hired,
 * for COACH_PERIOD_WEEKS training weeks counting the current one; each new period is paid when its
 * first week starts (the training calendar, never real time). Without the coins, the player goes
 * back to the first free coach: nothing else is lost and the balance never goes below 0.
 *
 * The bonus only exists inside races (coachedAttributes, used for the race's own copy of the
 * runner): training, XP, Fitness, Fatigue and the runner's attributes never change because of a coach.
 * Server-authoritative like the rest of the economy (career-ops `coach-hire`).
 */
export type HireCoachError =
  | 'unknown-coach'
  /** The coach is already the player's: nothing is charged again (a repeated request). */
  | 'already-hired'
  /** The salary the player confirmed is not the current one. */
  | 'salary-changed'
  | 'insufficient-coins'

/** The player's coach now: the one hired, else (missing or no longer in the table) the first free one. */
export function activeCoach(state: Pick<GameState, 'coachHire'>): Coach {
  return getCoach(state.coachHire?.id) ?? DEFAULT_COACH
}

export function hireCoach(
  state: GameState,
  coachId: string,
  confirmedSalary: number,
): { ok: true; state: GameState } | { ok: false; error: HireCoachError } {
  const coach = getCoach(coachId)
  if (!coach) return { ok: false, error: 'unknown-coach' }
  if (activeCoach(state).id === coach.id) return { ok: false, error: 'already-hired' }
  if (confirmedSalary !== coach.salary) return { ok: false, error: 'salary-changed' }
  if (coach.salary === 0) return { ok: true, state: { ...state, coachHire: { id: coach.id } } }
  if (state.coins < coach.salary) return { ok: false, error: 'insufficient-coins' }
  const hire: CoachHire = { id: coach.id, paidThroughWeek: state.week.number + COACH_PERIOD_WEEKS - 1 }
  return { ok: true, state: { ...state, coins: state.coins - coach.salary, coachHire: hire } }
}

/**
 * At the start of a training week (after the rollover): a paid coach whose period is over is paid
 * for the next one, or leaves for the first free coach. Runs once per week, so it never charges twice.
 */
export function renewCoach(state: GameState): GameState {
  const hire = state.coachHire
  if (!hire) return state
  const coach = getCoach(hire.id)
  // A coach taken out of the table, or made free: the player keeps a free coach, nothing is charged.
  if (!coach) return { ...state, coachHire: { id: DEFAULT_COACH.id } }
  if (coach.salary === 0) return hire.paidThroughWeek === undefined ? state : { ...state, coachHire: { id: coach.id } }
  const week = state.week.number
  if (hire.paidThroughWeek !== undefined && week <= hire.paidThroughWeek) return state
  if (state.coins >= coach.salary) {
    return { ...state, coins: state.coins - coach.salary, coachHire: { id: coach.id, paidThroughWeek: week + COACH_PERIOD_WEEKS - 1 } }
  }
  return { ...state, coachHire: { id: DEFAULT_COACH.id, left: { id: coach.id, week } } }
}

/**
 * Training weeks left in the period already paid, counting the current one (1 = the next salary is
 * due when the next week starts). Null for a free coach.
 */
export function coachWeeksLeft(state: Pick<GameState, 'coachHire' | 'week'>): number | null {
  const coach = activeCoach(state)
  const paid = state.coachHire?.paidThroughWeek
  if (coach.salary === 0 || paid === undefined) return null
  return Math.max(0, paid - state.week.number + 1)
}

/** The runner's attributes as a race uses them: the coach's bonus added to its attribute. */
export function coachedAttributes(state: Pick<GameState, 'coachHire'>, attributes: Attributes): Attributes {
  const coach = activeCoach(state)
  if (!coach.attribute || coach.bonus <= 0) return { ...attributes }
  return { ...attributes, [coach.attribute]: attributes[coach.attribute] + coach.bonus }
}
