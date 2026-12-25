import type { AttributeId } from '../domain/athlete/athlete'
import { getRace, type Race } from '../domain/races/races'
import { getSessionFatigueDelta } from '../domain/training/recovery'
import type { SessionType } from '../domain/training/sessions'
import { activeCoach } from './coaches'
import { DAYS_PER_WEEK, type FinishedRaceEntry, type GameState } from './gameState'
import { getRaceWeek, getScheduledEntry, isRaceDayToday, RACE_DAY_INDEX } from './raceSchedule'
import { getRaceFatigue } from './races'
import { completeCurrentDay, planSession, previewSession } from './training'

/**
 * The coach's weekly plan (owner brief, 25 December 2026). At the start of a week the coach offers
 * three plans for the days left; after entering Sunday's race the coach plans the days left again.
 * The coach only advises: a plan is the existing sessions put on the existing days (planSession),
 * the player accepts it, changes any day or ignores it. Days already done, forced Rest days and a
 * race Sunday are never touched. Deterministic: the same career always gets the same advice.
 *
 * A better coach gives better advice, never more progress: training rewards, XP, Fitness and the
 * runner's attributes are the sessions' own (sessions.ts), whoever plans them.
 *
 * - load: a training week, for a week without a race.
 * - pre-race: lighter, with an activation before Sunday's race.
 * - recovery: mostly Rest, after a hard race or with high Fatigue.
 */
export type WeekStrategy = 'load' | 'pre-race' | 'recovery'
export const WEEK_STRATEGIES: readonly WeekStrategy[] = ['load', 'pre-race', 'recovery']

/** Why the coach advises a plan: shown as short sentences (coachPlan.reason.<id>). */
export type CoachReason =
  | { id: 'fatigue-high'; fatigue: number }
  | { id: 'fatigue-low'; fatigue: number }
  /** Between fresh and high: only the value. */
  | { id: 'fatigue'; fatigue: number }
  | { id: 'hard-race'; race: string }
  | { id: 'race-entered'; race: string }
  | { id: 'no-race' }
  | { id: 'late-entry' }
  | { id: 'specialty'; attribute: AttributeId }
  | { id: 'race-profile'; profile: 'climb' | 'technical' }
  | { id: 'sunday-fatigue'; fatigue: number }

export interface WeekOption {
  strategy: WeekStrategy
  /** One per day (Monday first); null for a day the coach does not plan (done, forced Rest, race). */
  sessions: (SessionType | null)[]
  recommended: boolean
  /** The most important first; a better coach explains more (1 + its level). */
  reasons: CoachReason[]
}

/** Fatigue from which the coach advises a recovery week. */
export const COACH_FATIGUE_HIGH = 60
/** Fatigue under which the coach calls the runner fresh. */
export const COACH_FATIGUE_LOW = 30
/** A race that added at least this Fatigue (getRaceFatigue) was hard. */
export const COACH_HARD_RACE_FATIGUE = 30
/** Fatigue a planning coach (level 2+) keeps the runner under, by plan. */
const FATIGUE_CAP: Record<WeekStrategy, number> = { load: 75, 'pre-race': 60, recovery: 50 }
/** Fatigue a planning coach (level 2+) wants on race morning. */
export const COACH_RACE_FATIGUE = 30

const TEMPLATES: Record<WeekStrategy, readonly SessionType[]> = {
  // 5 sessions, never two hard days in a row, the long run before Sunday's Rest.
  load: ['easy-run', 'intervals', 'strength', 'hills', 'rest', 'long-run', 'rest'],
  // Lighter: one quality day early, two Rest days (Fitness kept in a race week), Friday's
  // activation, Saturday's Rest before the race.
  'pre-race': ['easy-run', 'intervals', 'rest', 'rest', 'easy-run', 'rest', 'rest'],
  recovery: ['rest', 'easy-run', 'rest', 'strength', 'rest', 'easy-run', 'rest'],
}

/** The session that trains each specialty (consistency comes from full weeks: none). */
const SPECIALTY_SESSION: Partial<Record<AttributeId, SessionType>> = {
  endurance: 'long-run',
  speed: 'intervals',
  climbing: 'hills',
  technical: 'trail-technique',
  recovery: 'strength',
}

const HARD: ReadonlySet<SessionType> = new Set(['intervals', 'hills', 'long-run', 'trail-technique'])

function fatigueReason(fatigue: number): CoachReason {
  if (fatigue >= COACH_FATIGUE_HIGH) return { id: 'fatigue-high', fatigue }
  return fatigue < COACH_FATIGUE_LOW ? { id: 'fatigue-low', fatigue } : { id: 'fatigue', fatigue }
}

/** The race on this week's Sunday, if the player entered one. */
function sundayRace(state: GameState): Race | undefined {
  const entry = getScheduledEntry(state)
  if (!entry || entry.major || getRaceWeek(state) !== state.week.number) return undefined
  return getRace(entry.raceId)
}

/** The race run last Sunday (or earlier this week), if any. */
function lastRace(state: GameState): Race | undefined {
  const recent = state.raceEntries
    .filter((entry): entry is FinishedRaceEntry => entry.status === 'finished' && entry.result.week >= state.week.number - 1)
    .sort((a, b) => b.result.week - a.result.week || b.result.day - a.result.day)[0]
  return recent && !recent.major ? getRace(recent.raceId) : undefined
}

/** Days the coach may plan: today on, not a forced Rest day, not the race Sunday. */
function plannable(state: GameState): boolean[] {
  const from = state.week.currentDayIndex + state.forcedRestDays
  const raceSunday = sundayRace(state) !== undefined || (getScheduledEntry(state) !== undefined && getRaceWeek(state) === state.week.number)
  return Array.from({ length: DAYS_PER_WEEK }, (_, index) => index >= from && !(raceSunday && index === RACE_DAY_INDEX))
}

/** The race's main demand, for a planning coach: a steep course or a technical one. */
function raceProfile(race: Race): 'climb' | 'technical' | null {
  if (race.technicality >= 3) return 'technical'
  if (race.distanceKm > 0 && race.elevationGainM / race.distanceKm >= 50) return 'climb'
  return null
}

function easier(session: SessionType): SessionType {
  return HARD.has(session) ? 'easy-run' : 'rest'
}

/** Projected Fatigue through the planned days (clamped 0–100), from today's. */
function projectFatigue(state: GameState, sessions: (SessionType | null)[], until: number): number {
  let fatigue = state.athlete.fatigue
  for (let index = state.week.currentDayIndex; index < until; index++) {
    const session = sessions[index] ?? state.week.days[index]?.session ?? 'rest'
    fatigue = Math.min(100, Math.max(0, fatigue + getSessionFatigueDelta(state.athlete, session)))
  }
  return Math.round(fatigue)
}

function buildPlan(state: GameState, strategy: WeekStrategy, level: number, specialty: AttributeId | null, race: Race | undefined): {
  sessions: (SessionType | null)[]
  sundayFatigue: number | null
} {
  const open = plannable(state)
  const sessions: (SessionType | null)[] = TEMPLATES[strategy].map((session, index) => (open[index] ? session : null))
  const fatigue = state.athlete.fatigue

  // Every coach: with high Fatigue, the first day planned is Rest.
  const first = sessions.findIndex((session) => session !== null)
  if (first >= 0 && fatigue >= COACH_FATIGUE_HIGH && strategy !== 'recovery') sessions[first] = 'rest'

  // From level 1: the coach's specialty on the week's quality day.
  const specialtySession = specialty ? SPECIALTY_SESSION[specialty] : undefined
  if (level >= 1 && specialtySession) {
    const day = strategy === 'load' ? 3 : strategy === 'pre-race' ? 1 : -1
    // Before a race, a long run is too much: the quality day stays as it is for an endurance coach.
    if (day >= 0 && sessions[day] && !(strategy === 'pre-race' && specialtySession === 'long-run')) sessions[day] = specialtySession
  }

  // From level 2: the race's own demand on the quality day before it, and Fatigue planned day by day.
  if (level >= 2) {
    const profile = race && raceProfile(race)
    if (profile && strategy === 'pre-race' && sessions[1]) sessions[1] = profile === 'climb' ? 'hills' : 'trail-technique'
    const cap = FATIGUE_CAP[strategy]
    for (let index = 0; index < DAYS_PER_WEEK; index++) {
      const session = sessions[index]
      if (!session || session === 'rest') continue
      if (projectFatigue(state, sessions, index + 1) > cap) sessions[index] = easier(session)
      if (projectFatigue(state, sessions, index + 1) > cap) sessions[index] = easier(sessions[index]!)
    }
    if (race) {
      // Fresh enough on race morning: lighten the last days first.
      for (let index = RACE_DAY_INDEX - 1; index >= 0 && projectFatigue(state, sessions, RACE_DAY_INDEX) > COACH_RACE_FATIGUE; index--) {
        const session = sessions[index]
        if (session && session !== 'rest') sessions[index] = easier(session)
      }
    }
  }
  return { sessions, sundayFatigue: race ? projectFatigue(state, sessions, RACE_DAY_INDEX) : null }
}

/**
 * The coach's three plans for the days left of this week, the advised one first in `recommended`.
 * The player picks one (applyCoachPlan), or none.
 */
export function coachWeekOptions(state: GameState): WeekOption[] {
  const coach = activeCoach(state)
  const level = coach.level
  const fatigue = Math.round(state.athlete.fatigue)
  const race = sundayRace(state)
  const raceEntered = race !== undefined || (getScheduledEntry(state) !== undefined && getRaceWeek(state) === state.week.number)
  const last = lastRace(state)
  const hardRace = last !== undefined && getRaceFatigue(last) >= COACH_HARD_RACE_FATIGUE

  const advised: WeekStrategy =
    fatigue >= COACH_FATIGUE_HIGH || (hardRace && fatigue >= COACH_FATIGUE_LOW) ? 'recovery' : raceEntered ? 'pre-race' : 'load'

  return WEEK_STRATEGIES.map((strategy) => {
    const { sessions, sundayFatigue } = buildPlan(state, strategy, level, coach.attribute, race)
    const reasons: CoachReason[] = []
    if (strategy === 'recovery') {
      if (hardRace) reasons.push({ id: 'hard-race', race: last!.name })
      reasons.push(fatigueReason(fatigue))
    } else if (strategy === 'pre-race') {
      reasons.push(race ? { id: 'race-entered', race: race.name } : { id: 'no-race' })
      if (race && state.week.currentDayIndex >= 3) reasons.push({ id: 'late-entry' })
      const profile = race && raceProfile(race)
      if (level >= 2 && profile) reasons.push({ id: 'race-profile', profile })
      if (level >= 2 && sundayFatigue !== null) reasons.push({ id: 'sunday-fatigue', fatigue: sundayFatigue })
    } else {
      reasons.push(fatigueReason(fatigue))
      if (raceEntered) reasons.push({ id: 'race-entered', race: race?.name ?? '' })
    }
    if (level >= 1 && coach.attribute && SPECIALTY_SESSION[coach.attribute] && strategy !== 'recovery') {
      reasons.push({ id: 'specialty', attribute: coach.attribute })
    }
    return { strategy, sessions, recommended: strategy === advised, reasons: reasons.slice(0, 1 + level) }
  })
}

/** The coach's plan of a strategy (the recommended one when entering a race). */
export function coachOption(state: GameState, strategy?: WeekStrategy): WeekOption {
  const options = coachWeekOptions(state)
  return options.find((option) => (strategy ? option.strategy === strategy : option.recommended)) ?? options[0]!
}

/**
 * Puts a coach's plan on the days left (planSession, day by day: done days, forced Rest days and a
 * race Sunday are refused there and kept). Remembers the strategy for this week.
 */
export function applyCoachPlan(state: GameState, option: Pick<WeekOption, 'strategy' | 'sessions'>): GameState {
  let next = state
  option.sessions.forEach((session, dayIndex) => {
    if (!session || next.week.days[dayIndex]?.session === session) return
    const planned = planSession(next, { week: next.week.number, dayIndex }, session)
    if (planned.ok) next = planned.value
  })
  return { ...next, week: { ...next.week, coachPlan: option.strategy } }
}

/**
 * Fitness and Fatigue at the end of the days a plan covers (before a race Sunday, else after
 * Sunday), as the sessions' own previews say: no Fitness decay, no worn-shoe draw.
 */
export function projectWeekEnd(state: GameState, option: Pick<WeekOption, 'strategy' | 'sessions'>): { fitness: number; fatigue: number } {
  let next = applyCoachPlan(state, option)
  const week = next.week.number
  while (next.week.number === week && !isRaceDayToday(next)) {
    const session = next.week.days[next.week.currentDayIndex]!.session
    next = completeCurrentDay(next, previewSession(next, session), session !== 'rest', next.fitnessDecayReference).state
  }
  return { fitness: next.athlete.fitness, fatigue: next.athlete.fatigue }
}
