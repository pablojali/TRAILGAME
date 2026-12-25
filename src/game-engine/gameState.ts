import { isCountryCode } from '../domain/athlete/countries'
import { defaultAppearance, type Appearance } from '../domain/athlete/appearance'
import type { Athlete, AttributeId, Attributes, ProfileId, Sex } from '../domain/athlete/athlete'
import { PROFILES } from '../domain/athlete/profiles'
import { STARTING_COINS } from '../domain/economy/coins'
import { OWNED_FROM_START } from '../domain/equipment/items'
import type { EntryType } from '../domain/races/access'
import type { RaceCourse } from '../domain/races/races'
import type { Nutrition, RaceSplit } from './raceEngine'
import type { RaceWear } from './raceWear'
import type { ExplanationFactor } from './raceSimulation'
import type { SessionType } from '../domain/training/sessions'

export const DAYS_PER_WEEK = 7

/** Changes actually applied when a day was executed (after clamping). */
export interface DayOutcome {
  xpGained: number
  fitnessChange: number
  fatigueChange: number
  /** Attribute trained by the session (none for Rest, races and injuries). */
  attributeGain?: { attribute: AttributeId; amount: number }
  /** Consistency gained because this day completed the week. */
  consistencyGain?: number
  /** True if the session caused an injury. */
  injured?: boolean
  /** Why: worn shoes (equipment wear, 22 November 2026) rather than Fatigue. Missing: Fatigue. */
  injuryCause?: 'worn-shoes'
  /** Set when the day was a race instead of the planned session: the finished entry's id. */
  raceEntryId?: string
}

export interface TrainingDay {
  /** 1–7 within the week. */
  day: number
  session: SessionType
  /** Present only once the day has been executed. */
  outcome: DayOutcome | null
}

export type DayStatus = 'completed' | 'current' | 'upcoming'

export interface TrainingWeek {
  /** 1-based week counter; increases on each rollover. */
  number: number
  /** Index (0–6) of the only day that can be edited or executed. */
  currentDayIndex: number
  days: TrainingDay[]
  /** The coach's plan the player accepted this week (coachPlan.ts). Missing: none. */
  coachPlan?: 'load' | 'pre-race' | 'recovery'
}

export interface GameState {
  athlete: Athlete
  week: TrainingWeek
  /**
   * Epoch milliseconds from which Fitness decay is measured: career creation, the last completed
   * day (Rest included since 30 October 2026), or the end of the last decay period applied.
   */
  fitnessDecayReference: number
  /**
   * True if the last completed day was a training session or a race, false if it was Rest (or
   * nothing yet). A Rest day right after an active day gains Fitness (owner decision, 30 October 2026).
   */
  previousDayActive: boolean
  /**
   * Number of upcoming days, starting with the current one, that are forced to Rest after an injury.
   * Those days are already planned as Rest and cannot be changed.
   */
  forcedRestDays: number
  /** Whole coins, never negative. */
  coins: number
  /** Race entries, oldest first. */
  raceEntries: RaceEntry[]
  /** Equipped item ids, at most one per slot, all owned. Cosmetic for now (Game Design Bible §8). */
  equipment: string[]
  /** Item ids the runner owns: the starting equipment plus shop purchases. Never a consumable. */
  ownedEquipment: string[]
  /** Gels and cereal bars in stock (whole units, never negative). A race uses at most one of each. */
  consumables: Consumables
  /**
   * The race in progress (Race Engine V1), or null. Started and advanced by the server one segment
   * at a time; it ends, and becomes the entry's result, when the finish is reached.
   */
  activeRace: ActiveRace | null
  /**
   * Achievement levels already rewarded, by achievement id (owner request, 5 November 2026): each
   * level gives its coins and XP once. Server-decided like the rest of the progression.
   */
  achievementLevelsRewarded: Record<string, number>
  /**
   * Trail Coach progress (owner request, 8 November 2026). Client-owned, like the name and the look.
   * Missing: a career from before the coach existed, so its welcome counts as already seen.
   */
  coach?: CoachProgress
  /**
   * Premium Coins (owner decision, 16 November 2026), whole, never negative. Server-owned like the
   * coins. Missing: none.
   */
  premiumCoins?: number
  /** The player's Base Camp pieces (owner design, 16 November 2026). Server-owned. Missing: none bought. */
  camp?: CampState
  /**
   * Equipment wear (brief B-6a, 22 November 2026): for each owned item that has worn, the share of
   * its life used (0 to 1), after the wear speed. Server-owned. Missing: no wear (older careers, and
   * every career while wear_speed is 0).
   */
  wear?: Record<string, number>
  /**
   * Rewarded ads (B-6d, owner decision D11): the ad the server started and is waiting to be claimed,
   * and the real (UTC) day of the last coin-granting ads with how many were given that day.
   * Server-owned. Missing: no ad watched.
   */
  ads?: AdsState
  /** Daily reward (owner request, 23 December 2026): the UTC day last claimed, and whether its ad was watched. */
  daily?: DailyState
  /**
   * Equipment wear (A-5): how many times each item was replaced, so each new pair's wear
   * notifications are new ones. Server-owned. Missing: none replaced.
   */
  replacements?: Record<string, number>
  /**
   * The player's coach (owner decision, 22 December 2026): src/game-engine/coaches.ts. Server-owned.
   * Missing: the first free coach (careers from before coaches could be chosen).
   */
  coachHire?: CoachHire
  /**
   * The player's account status (owner request, 24 December 2026): Trail Founder (accounts from the
   * beta, free and permanent) and the packs bought. Server-owned: copied from the database's profile
   * on every server operation, never taken from the client. Missing: a regular player.
   */
  account?: AccountStatus
  /**
   * The packs whose one-time gift was given (Trail Supporter's Premium Coins, owner decision 24
   * December 2026). Server-owned. Missing: none.
   */
  packGifts?: AccountPack[]
  /**
   * Premium Coin purchases already given (owner request, 25 December 2026), by purchaseTag: each
   * gives its coins once. Server-owned. Missing: none.
   */
  coinPurchases?: string[]
}

/** A pack bought with real money (owner request, 24 December 2026). */
export type AccountPack = 'reward-freedom' | 'trail-supporter'
export const ACCOUNT_PACKS: readonly AccountPack[] = ['reward-freedom', 'trail-supporter']

export interface AccountStatus {
  /** An account from the beta: Trail Founder, for good. */
  founder?: true
  /** The packs bought, each once. Missing: none. */
  packs?: AccountPack[]
  /**
   * Signed in with Play Games or an email, not an anonymous guest (owner, 24 December 2026): only a
   * registered account can be a Trail Founder or buy a pack.
   */
  registered?: true
}

export interface CoachHire {
  /** A coach id from src/data/coaches.csv. */
  id: string
  /** A paid coach: the last training week paid for. Missing: a free coach. */
  paidThroughWeek?: number
  /**
   * The paid coach who left when a new period started without the coins for it (the week it
   * happened), until the player chooses a coach again. Missing: none.
   */
  left?: { id: string; week: number }
}

export interface DailyState {
  /** "YYYY-MM-DD" (UTC). */
  day: string
  /** The rewarded ad of that day was watched. */
  ad?: true
}

export interface AdsState {
  /** `raceEntryId`: the ad is for that race's bonus (owner request, 16 December 2026). */
  pending?: { id: string; startedAt: number; raceEntryId?: string; daily?: true }
  /** "YYYY-MM-DD" (UTC). */
  day?: string
  rewarded?: number
}

/**
 * Base Camp pieces bought and the ones in use. The free pieces (level 0, price 0) are everyone's
 * and are not listed in `owned`; they are shown unless taken out (`off`) or replaced. At most one
 * background and one cabin per scene are in use.
 */
export interface CampState {
  owned: string[]
  using: string[]
  /** Free pieces the player took out of the scene. Missing: none. */
  off?: string[]
  /**
   * Decor placed in the backgrounds' slots (owner request, 16 November 2026), by "scene:slot"
   * (slot 1 to 4): the same slot number in every background of the scene. Missing: none.
   */
  slots?: Record<string, string>
}

/** What the Trail Coach has already shown the player. Later coach features add fields here. */
export interface CoachProgress {
  /** The welcome screen the player is on (0-based), so a reload resumes there. */
  welcomeStep: number
  /** True once the player finished or skipped the welcome: it is never shown again. */
  welcomeDone: boolean
  /**
   * Coach moments already shown, by id (src/features/coach/moments.ts): each appears once. Missing:
   * none shown yet.
   */
  seen?: string[]
  /** The step of the moment on screen, so a reload resumes there (0 when none is in progress). */
  step?: number
}

/** A race between its start and its finish: the inputs fixed at the start and the segments run. */
export interface ActiveRace {
  entryId: string
  raceId: string
  /** Epoch ms. */
  startedAt: number
  levelAtStart: number
  /** Inputs as they were at the start. */
  attributes: Attributes
  fitness: number
  fatigue: number
  equipment: string[]
  dayForm: number
  /** The gel and cereal bar taken (already removed from the stock). */
  nutrition: Nutrition
  /** Race time so far, unrounded seconds. */
  elapsedS: number
  /** In-race fatigue now, unrounded. */
  inRaceFatigue: number
  /** Segments run so far (at least one); the last is the aid station the runner is at. */
  splits: RaceSplit[]
  /**
   * The course as it was at the start (Trail Studio can change a race later; the race in progress
   * keeps its course). Missing in races started before it existed: the catalog's.
   */
  course?: RaceCourse
  /**
   * Equipment wear (B-6b): the gear's wear when the race started and the wear speed then; it sets
   * each segment's effect and where worn-out shoes break. Missing: wear off, or an older race.
   */
  wear?: RaceWear
}

export interface Consumables {
  gel: number
  bar: number
}

/**
 * A confirmed race entry. The fee was paid once, when it was created. A `pending` entry is raced on
 * a later day; racing makes it `finished` and stores its result, in the same state change.
 */
export type RaceEntry = PendingRaceEntry | FinishedRaceEntry

interface RaceEntryBase {
  /** Unique within the career, e.g. `entry-3`. */
  id: string
  raceId: string
  entryType: EntryType
  feePaid: number
  /** Athlete level when the entry was confirmed (sets the fee). */
  levelAtEntry: number
  /** Epoch ms. */
  enteredAt: number
  /** A Sunday Major (phase 5): the event, outside the calendar. Missing for every other race. */
  major?: { eventId: string; name: string }
}

export interface PendingRaceEntry extends RaceEntryBase {
  status: 'pending'
}

export interface FinishedRaceEntry extends RaceEntryBase {
  status: 'finished'
  result: RaceResult
}

/** Everything needed to show a finished race again without re-simulating or re-awarding it. */
export interface RaceResult {
  /** Epoch ms. */
  startedAt: number
  /** Week and day of the training calendar the race took. */
  week: number
  day: number
  /** Athlete level when the race started (sets the reward multiplier). */
  levelAtStart: number
  /** Inputs as they were at the start. */
  attributes: Attributes
  fitness: number
  fatigue: number
  dayForm: number
  timeS: number
  position: number
  fieldSize: number
  /** Index into `PRIZE_BANDS`. */
  band: number
  grossPrize: number
  /** Whole percent (100, 75, 40 or 0). */
  multiplierPct: number
  coinsAwarded: number
  xpAwarded: number
  /** coinsAwarded − feePaid. */
  netCoins: number
  fatigueChange: number
  fitnessChange: number
  injured: boolean
  referenceTimeS: number
  gapS: number
  factors: ExplanationFactor[]
  /** Equipped items at the start (their race effects applied). Missing in older results: none. */
  equipment?: string[]
  /**
   * The 49 rivals' times in whole seconds, fastest first, aid-station stops included since Race
   * Engine V1. Missing in results saved before it existed.
   */
  rivalTimesS?: number[]
  /** Race Engine V1: every segment with its intensity and the stop after it. Missing in older results. */
  splits?: RaceSplit[]
  /** Race Engine V1: the gel and cereal bar taken. */
  nutrition?: Nutrition
  /**
   * Rankings (owner request, 5 November 2026): the season the result counts for and its points.
   * Missing in results from before rankings existed: they count for no season.
   */
  /** Season id: year × 100 + month (UTC), e.g. 202611. */
  rankingSeason?: number
  rankingPoints?: number
  /** When the server finished the race (epoch ms, UTC): the Annual ranking expires results by it. */
  rankingAt?: number
  /**
   * Did not finish (B-6b): the shoes broke during segment `segment` (1-based) and the runner retired
   * at its end, `km` from the start, at aid station `aidStation`. (Running out on the last segment
   * still finishes: no DNF.) No prize, no ranking points, XP for the share run. Missing: finished.
   */
  dnf?: { segment: number; km: number; aidStation: number }
  /**
   * What the shoes' wear did (B-6b): their durability at the start and the end of the race, and the
   * seconds lost to their reduced effect. Missing: wear off, or no shoes that wear.
   */
  shoeWear?: { itemId: string; durabilityAtStart: number; durabilityAtEnd: number; timeLostS: number }
  /**
   * The ad bonus added after the race (owner request, 16 December 2026): coins and XP on top of
   * coinsAwarded and xpAwarded, once. Missing: none taken.
   */
  adBonus?: { coins: number; xp: number; freedom?: true }
}

/** Deterministic plan used for the first week and every following week. */
export const DEFAULT_WEEK_PLAN: readonly SessionType[] = [
  // 4 training days and 3 rest days (owner decision, 29 October 2026). Sunday is also race day.
  'easy-run',
  'intervals',
  'rest',
  'hills',
  'rest',
  'long-run',
  'rest',
]

export function createWeek(number: number): TrainingWeek {
  return {
    number,
    currentDayIndex: 0,
    days: DEFAULT_WEEK_PLAN.map((session, index) => ({ day: index + 1, session, outcome: null })),
  }
}

/** Cosmetic identity chosen when creating a career. */
export interface AthleteIdentity {
  name: string
  sex: Sex
  /** Defaults to the default appearance for `sex`. */
  appearance?: Appearance
  /** ISO 3166-1 alpha-2 code; an unknown code is left out. */
  country?: string
}

/**
 * Starting state for a new career with the chosen profile, created at `now` (epoch ms).
 * The identity is cosmetic and does not affect any starting value.
 */
export function createInitialGameState(
  profile: ProfileId,
  now: number,
  identity: AthleteIdentity,
): GameState {
  return {
    athlete: {
      name: identity.name,
      sex: identity.sex,
      appearance: identity.appearance ?? defaultAppearance(),
      ...(isCountryCode(identity.country) ? { country: identity.country } : {}),
      profile,
      xp: 0,
      fitness: 20,
      fatigue: 0,
      attributes: { ...PROFILES[profile].attributes },
      spentAttributePoints: 0,
    },
    week: createWeek(1),
    fitnessDecayReference: now,
    previousDayActive: false,
    forcedRestDays: 0,
    coins: STARTING_COINS,
    raceEntries: [],
    equipment: [],
    ownedEquipment: [...OWNED_FROM_START],
    consumables: { gel: 0, bar: 0 },
    activeRace: null,
    achievementLevelsRewarded: {},
    // A new career starts with the coach's welcome still to see.
    coach: { welcomeStep: 0, welcomeDone: false },
  }
}

export function getDayStatus(week: TrainingWeek, dayIndex: number): DayStatus {
  if (dayIndex < week.currentDayIndex) return 'completed'
  if (dayIndex === week.currentDayIndex) return 'current'
  return 'upcoming'
}

export function getCurrentDay(week: TrainingWeek): TrainingDay {
  const day = week.days[week.currentDayIndex]
  if (!day) throw new Error(`Invalid current day index ${week.currentDayIndex}`)
  return day
}
