import { LEVEL_THRESHOLDS } from '../domain/athlete/levels'
import type { ProfileId } from '../domain/athlete/athlete'
import { getLevel } from '../domain/athlete/levels'
import type { SessionType } from '../domain/training/sessions'
import { createInitialGameState, type AthleteIdentity, type GameState, type PendingRaceEntry } from '../game-engine/gameState'
import { MOMENT_IDS } from '../features/coach/moments'
import { executeCurrentDay, planSession, type DayRef } from '../game-engine/training'

/** Fixed creation time used by engine tests. */
export const T0 = Date.UTC(2026, 0, 1, 8, 0, 0)

/** Identity used by tests unless a test needs another one. */
export const TEST_IDENTITY: AthleteIdentity = { name: 'Demo Runner', sex: 'female' }

export function newGame(
  profile: ProfileId = 'all-rounder',
  now = T0,
  identity: AthleteIdentity = TEST_IDENTITY,
): GameState {
  // A career past the coach's welcome and moments (Trail Coach), so screens open directly; coach
  // tests use createInitialGameState.
  return { ...createInitialGameState(profile, now, identity), coach: { welcomeStep: 1, welcomeDone: true, seen: [...MOMENT_IDS] } }
}

export function currentRef(state: GameState): DayRef {
  return { week: state.week.number, dayIndex: state.week.currentDayIndex }
}

export function execute(state: GameState, now = T0) {
  const result = executeCurrentDay(state, currentRef(state), now)
  if (!result.ok) throw new Error(result.error)
  return result.value
}

export function withSession(state: GameState, session: SessionType): GameState {
  const result = planSession(state, currentRef(state), session)
  if (!result.ok) throw new Error(result.error)
  return result.value
}

export function withAthlete(state: GameState, overrides: Partial<GameState['athlete']>): GameState {
  return { ...state, athlete: { ...state.athlete, ...overrides } }
}

/**
 * Moves the career to Sunday (race day) of the current week, marking Monday–Saturday as completed
 * with no effect, so athlete values stay as given.
 */
export function onSunday(state: GameState): GameState {
  return {
    ...state,
    week: {
      ...state.week,
      currentDayIndex: 6,
      days: state.week.days.map((day, index) =>
        index < 6 ? { ...day, outcome: day.outcome ?? { xpGained: 0, fitnessChange: 0, fatigueChange: 0 } } : day,
      ),
    },
  }
}

/**
 * A pending race entry made without the entry rules (level), for tests about race day, results
 * and saves rather than about entering. Typed like an entry made before the minimum levels (no
 * fee paid), so race day does not check the level again; tests of that check build a `free`
 * entry instead.
 */
export function withEntry(state: GameState, raceId: string, enteredAt = T0): { state: GameState; entry: PendingRaceEntry } {
  const entry: PendingRaceEntry = {
    id: `entry-${state.raceEntries.length + 1}`,
    raceId,
    entryType: 'standard',
    feePaid: 0,
    levelAtEntry: getLevel(state.athlete.xp),
    enteredAt,
    status: 'pending',
  }
  return { state: { ...state, raceEntries: [...state.raceEntries, entry] }, entry }
}

/**
 * At the top level, so every item in the shop is unlocked (equipment levels, owner request 23
 * December 2026): for tests about buying, not about the lock.
 */
export function unlocked(state: GameState): GameState {
  return withAthlete(state, { xp: LEVEL_THRESHOLDS[LEVEL_THRESHOLDS.length - 1]!.minXp })
}
