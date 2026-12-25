import type { ShopItem } from '../../game-engine/packs'
import type { HireCoachError } from '../../game-engine/coaches'
import type { AdError, AdOutcome, AdTarget } from '../../game-engine/adReward'
import type { DailyError } from '../../game-engine/dailyReward'
import type { Currency } from '../../domain/basecamp/catalog'
import type { CampBuyError, CampUseError, ExchangeError } from '../../game-engine/camp'
import type { AchievementEarned } from '../../game-engine/achievements'
import { createContext, useContext } from 'react'
import type { Appearance } from '../../domain/athlete/appearance'
import type { AttributeId } from '../../domain/athlete/athlete'
import type { SessionType } from '../../domain/training/sessions'
import type { WeekOption } from '../../game-engine/coachPlan'
import type { AppearanceError } from '../../game-engine/appearance'
import type { AllocationError } from '../../game-engine/attributes'
import type { BuyError, EquipError, RaceLockError } from '../../game-engine/equipment'
import type { RaceGearError } from '../../game-engine/wear'
import type { AthleteIdentity, CoachProgress, GameState } from '../../game-engine/gameState'
import type {
  RaceDayResult,
  RaceEntryError,
  RaceStartDecisions,
  RaceStartError,
  WithdrawError,
  RaceStepDecisions,
  RaceStepError,
} from '../../game-engine/races'
import type { DayRef, ExecutionResult, TrainingError } from '../../game-engine/training'
import type { SyncConflict, SyncStatus } from '../../repositories/cloudSync'
import type { IncompatibleReason } from '../../repositories/gameRepository'
import type { ServerError } from '../../repositories/supabase/careerOpsClient'

export type GamePhase =
  /** The saved career is being read; game actions are refused until it is. */
  | { kind: 'loading' }
  /** The save could not be read (not an incompatible save, e.g. storage unavailable). */
  | { kind: 'load-failed' }
  /** No career yet: the player must create a runner. `replacing` explains what will be overwritten. */
  | { kind: 'new-career'; replacing: IncompatibleReason | null }
  /** A save exists that cannot be loaded; nothing has been written. */
  | { kind: 'incompatible'; reason: IncompatibleReason }
  | { kind: 'playing'; state: GameState }

/** A career came from the cloud: restored on this device, or newer from another device. */
/** What watching a rewarded ad gave (B-6d). */
/** Daily reward (owner request, 23 December 2026): what today's claim gave, or why nothing. */
/** `freedom`: what Reward Freedom added without the video (owner request, 24 December 2026). */
export type DailyResult =
  | { ok: true; reward: { xp: number; coins: number; freedom?: { coins: number; xp: number } } }
  | { ok: false; error: DailyError | ServerError }

/**
 * The packs on sale (owner request, 24 December 2026): only in the Play Store app; null elsewhere
 * (the web, the testers' APK, an older app). `prices`: as Google Play shows them; missing until read.
 */
export interface PackShop {
  prices: Partial<Record<ShopItem, string>>
}

/** `pending`: Google Play waits for the payment; the pack comes once it is paid. */
export type BuyPackResult = { ok: true } | { ok: false; error: 'cancelled' | 'pending' | 'unavailable' | 'offline' | 'server-error' | 'refused' | 'needs-account' }

export type WatchAdResult =
  | { ok: true; outcome: AdOutcome }
  /** `ad-unavailable` / `offline`: the provider showed no ad, or it was closed early: nothing given. */
  | { ok: false; error: AdError | 'ad-unavailable' | ServerError }

export type CloudNotice = 'restored' | 'updated'

/** Why a new career could not be started on the server. */
/** `name-taken`: another player or a ranking NPC already has the runner's name (unique names). */
export type StartCareerError = ServerError | 'cloud-career-exists' | 'name-taken'

export interface DecayNotice {
  periods: number
  fitnessLost: number
}

export interface GameContextValue {
  phase: GamePhase
  /** True if the most recent change could not be saved. */
  saveFailed: boolean
  /** After `load-failed`, reads the save again. */
  retryLoad(): void
  /** Cloud saves ('off' without Supabase). */
  cloudStatus: SyncStatus
  /** The device and the cloud hold different careers: the player must choose. */
  syncConflict: SyncConflict | null
  /** Keeps one career ('local': this device's; 'cloud': the account's). False if it failed. */
  resolveSyncConflict(choice: 'local' | 'cloud'): Promise<boolean>
  /**
   * Whether this device's career may replace the cloud one. With server operations only a
   * brand-new career may (progression is the server's).
   */
  canKeepDeviceCareer: boolean
  /** Tries the cloud again now. */
  retrySync(): void
  cloudNotice: CloudNotice | null
  dismissCloudNotice(): void
  /** Fitness lost to inactivity when the game was last loaded or resumed. */
  decayNotice: DecayNotice | null
  dismissDecayNotice(): void
  /** Result of the most recent execution in this session, for feedback. */
  lastExecution: ExecutionResult | null
  /** Levels just gained (training or race), to celebrate until dismissed. */
  levelUp: LevelUp | null
  dismissLevelUp(): void
  /** The next challenge (achievement level) completed to celebrate, oldest first. */
  challengeDone: AchievementEarned | null
  dismissChallenge(): void
  /** Creates and saves a new career (All-rounder, STARTING_PROFILE). Overwrites any existing save. */
  startCareer(identity: AthleteIdentity): Promise<StartCareerError | null>
  /** From an incompatible save, goes to runner creation. Writes nothing. */
  beginRestart(): void
  /** Deletes the current career and returns to runner creation. */
  resetCareer(): void
  planSession(ref: DayRef, session: SessionType): TrainingError | null
  /** Puts the coach's plan on the days left of the week (coachPlan.ts). */
  acceptCoachPlan(option: WeekOption): void
  /** Server-decided with Supabase: nothing is awarded unless the server confirms. */
  executeDay(ref: DayRef): Promise<TrainingError | ServerError | null>
  /**
   * B-6b: on race day with shoes that cannot start, withdraw from the race (it did not start) and
   * close the day as Rest. The screens come with A-5.
   */
  withdrawRace(ref: DayRef): Promise<WithdrawError | ServerError | null>
  /**
   * B-6d: watch a rewarded ad (the provider plays it) and claim its reward from the server. The
   * outcome says whether coins were given, or why not. With `raceEntryId`, the ad is for that NPC
   * race's bonus (owner request, 16 December 2026): coins and XP on top of the race's.
   */
  watchRewardedAd(target?: AdTarget): Promise<WatchAdResult>
  /** Daily reward (owner request, 23 December 2026): today's XP and coins, once per real day. */
  claimDaily(): Promise<DailyResult>
  /** Real ads play here (AdMob in the Android app), not the simulated stand-in: the race bonus needs them. */
  realAds: boolean
  /** The packs on sale here (Play Store app only), or null. */
  packShop: PackShop | null
  /** Buys a pack or Premium Coins through Google Play; the server checks it with Google and gives it. */
  buyPack(item: ShopItem): Promise<BuyPackResult>
  allocateAttributePoint(attribute: AttributeId, expectedSpent: number): Promise<AllocationError | ServerError | null>
  /** Enters a race (free; level checked) once. Server-decided with Supabase (Phase 3B.2). */
  enterRace(raceId: string): Promise<RaceEntryError | RaceGearError | ServerError | null>
  /** Asks the server for the Sunday Major results waiting for this career (phase 5). */
  claimMajorResults(): Promise<void>
  /** Buys an item once for `confirmedPrice` coins. Server-decided with Supabase (Phase 3B.2). */
  buyItem(itemId: string, confirmedPrice: number): Promise<BuyError | RaceLockError | ServerError | null>
  /** Puts an owned item on (replacing the same slot) or takes it off. Server-decided with Supabase. */
  setItemEquipped(itemId: string, equipped: boolean): Promise<EquipError | RaceLockError | ServerError | null>
  /** Hires a coach at the salary the player saw (coaches, 22 December 2026). Server-decided with Supabase. */
  hireCoach(coachId: string, salary: number): Promise<HireCoachError | ServerError | null>
  /** Buys a Base Camp piece at the price and currency the player saw. Server-decided with Supabase. */
  buyCampItem(itemId: string, confirmed: { price: number; currency: Currency }): Promise<CampBuyError | ServerError | null>
  /** Puts an owned Base Camp piece in its scene or takes it out. Server-decided with Supabase. */
  setCampItemUsed(itemId: string, used: boolean): Promise<CampUseError | ServerError | null>
  /** Exchanges coins for `amount` Premium Coins at `rate` coins each. Server-decided with Supabase. */
  exchangePremium(amount: number, rate: number): Promise<ExchangeError | ServerError | null>
  /** Changes the runner's look. Options above the runner's level are refused. */
  setAppearance(appearance: Appearance): AppearanceError | null
  /** Changes the runner's country (ISO 3166-1 alpha-2). Unknown codes are refused. */
  setCountry(country: string): 'invalid' | null
  /** Saves the Trail Coach progress (client-owned, like the look). Refused without a career. */
  setCoachProgress(progress: CoachProgress): 'invalid' | null
  /**
   * Starts the scheduled race (Race Engine V1): the server runs the first segment with the chosen
   * intensity and takes the gel and bar asked for. The race in progress is then `state.activeRace`.
   */
  startRace(ref: DayRef, entryId: string, decisions: RaceStartDecisions): Promise<RaceStartError | RaceGearError | ServerError | null>
  /** Makes the stop at the aid station and runs the next segment; the last one finishes the race. */
  stepRace(decisions: RaceStepDecisions): Promise<RaceStepResponse>
}

/** `finished`: the race result when this step reached the finish, else null. */
export type RaceStepResponse =
  | { ok: true; finished: RaceDayResult | null }
  | { ok: false; error: RaceStepError | ServerError }

export interface LevelUp {
  from: number
  to: number
}

export const GameContext = createContext<GameContextValue | null>(null)

export function useGame(): GameContextValue {
  const value = useContext(GameContext)
  if (!value) throw new Error('useGame must be used inside <GameProvider>')
  return value
}

/** For screens that are only rendered while a career is being played. */
export function useCareer(): GameContextValue & { state: GameState } {
  const value = useGame()
  if (value.phase.kind !== 'playing') throw new Error('useCareer requires an active career')
  return { ...value, state: value.phase.state }
}
