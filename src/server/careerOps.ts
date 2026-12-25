import { hireCoach } from '../game-engine/coaches'
import type { AttributeId, ProfileId } from '../domain/athlete/athlete'
import { isProfileId, STARTING_PROFILE } from '../domain/athlete/profiles'
import { isSessionType, type SessionType } from '../domain/training/sessions'
import { setAppearance } from '../game-engine/appearance'
import { allocateAttributePoint } from '../game-engine/attributes'
import { applyFitnessDecay } from '../game-engine/fitnessDecay'
import { buyItem, setItemEquipped } from '../game-engine/equipment'
import { buyCampItem, exchangePremium, setCampItemUsed, withExclusivePieces } from '../game-engine/camp'
import { EXCLUSIVE_IDS } from '../domain/basecamp/catalog'
import type { Currency } from '../domain/basecamp/catalog'
import { createInitialGameState, type AccountPack, type AccountStatus, type AthleteIdentity, type GameState } from '../game-engine/gameState'
import { coinsOfProduct, packOfProduct, purchaseTag, withCoinPurchase, withPackGifts } from '../game-engine/packs'
import { accountTag, type PlayVerifier } from './googlePlay'
import type { AidStop, Intensity } from '../domain/races/strategyConfig'
import { enterRace, startRace, stepRace, withdrawFromRace } from '../game-engine/races'
import { executeCurrentDay, planSession, type DayRef } from '../game-engine/training'
import { parseGameState, SCHEMA_VERSION } from '../repositories/gameRepository'
import { applyMajorReward, type MajorRewardPayload } from '../game-engine/majorRewards'
import { wearOn } from '../domain/equipment/wear'
import { gearStatus } from '../game-engine/wear'
import { claimAd, startAd, withFreedomRaceBonus } from '../game-engine/adReward'
import { claimDailyReward } from '../game-engine/dailyReward'

/**
 * Server-authoritative career operations, run in the Supabase Edge Function `career-ops`.
 * Phase 3B.1: the server owns everything progression (XP and level, Fitness, Fatigue, attributes
 * and points, the completed days of the week, forced rest and race results and prizes). Phase
 * 3B.2: it also owns the economy and equipment (coins, owned items, what is worn, race entries
 * and their fees). Every change to those is computed here with the game's own engine (training
 * days, race days, attribute points, purchases, equipping, race entry); the client only sends the
 * request and plays the state the server returns.
 *
 * Fields the client still owns (name, sex and look, the week's plan from today on) are taken from its
 * snapshot when it is up to date with the server. Nothing here touches Supabase directly: storage
 * and authentication are injected (src/server/supabaseRest.ts).
 */

export interface CareerRecord {
  version: number
  schemaVersion: number
  state: unknown
}

/** `name-taken`: the runner's name is used by another player or a ranking NPC (unique names). */
export type CommitStatus = 'saved' | 'conflict' | 'duplicate' | 'foreign-operation' | 'name-taken'

export interface CareerOpsStore {
  load(userId: string): Promise<CareerRecord | null>
  /** A recorded operation, if this id was used before. */
  operation(operationId: string): Promise<{ userId: string; response: unknown } | null>
  /** commit_career: version-checked, idempotent, atomic. */
  commit(input: {
    userId: string
    baseVersion: number | null
    state: GameState
    operationId: string | null
    kind: OperationKind
    response: Record<string, unknown> | null
  }): Promise<{ status: CommitStatus; version: number | null; response: unknown }>
  /** Sunday Major rewards waiting for this player (phase 5). */
  majorRewards?(userId: string): Promise<{ id: string; payload: MajorRewardPayload }[]>
  /** Marks rewards as applied, once the career that holds them is saved. */
  markMajorRewards?(ids: string[]): Promise<void>
  /** Whether the user is an admin (major_admins): admins get the exclusive Base Camp pieces. */
  isAdmin?(userId: string): Promise<boolean>
  /** The account status of the user's profile (Trail Founder, packs bought); null without a profile. */
  account?(userId: string): Promise<AccountStatus | null>
  /**
   * Records a verified Google Play purchase and adds its pack to the profile, once. `other`: the
   * purchase token is another account's.
   */
  recordPurchase?(input: { userId: string; pack: AccountPack; productId: string; token: string; orderId: string | null }): Promise<'recorded' | 'mine' | 'other'>
  /** Records a verified Premium Coin purchase for its account. `other`: another account's token. */
  recordCoinPurchase?(input: { userId: string; productId: string; premiumCoins: number; token: string; orderId: string | null }): Promise<'recorded' | 'other'>
}

export interface CareerOpsDeps {
  store: CareerOpsStore
  /** The signed-in user's id for a bearer token, or null if it is not valid. */
  authenticate(token: string | null): Promise<string | null>
  now(): number
  /** Google Play, for the packs (owner request, 24 December 2026). Missing: purchases off. */
  play?: PlayVerifier
}

export type OperationKind =
  | 'train'
  | 'race-start'
  | 'race-step'
  | 'allocate'
  | 'buy'
  | 'equip'
  | 'enter-race'
  | 'save'
  | 'new-career'
  | 'claim'
  | 'camp-buy'
  | 'camp-use'
  | 'premium-exchange'
  /** B-6b: withdraw from a race day whose shoes cannot start (recorded with the kind `train`). */
  | 'withdraw-race'
  /** B-6d: a rewarded ad starts, then its reward is claimed (both recorded with the kind `claim`). */
  | 'ad-start'
  | 'ad-claim'
  /** Daily reward (23 December 2026): recorded with the kind `claim`. */
  | 'daily-claim'
  | 'purchase'
  /** Coaches (22 December 2026): hiring a coach (recorded with the kind `buy`). */
  | 'coach-hire'

interface WithSnapshot {
  /** The cloud version the client's snapshot is based on. */
  baseVersion: number | null
  /** The client's current career, for the fields it owns. Ignored unless up to date. */
  snapshot?: unknown
}

export type CareerOpRequest =
  | ({ action: 'train'; operationId: string; ref: DayRef; session: SessionType } & WithSnapshot)
  /**
   * Race Engine V1: the client sends decisions only. `race-start` runs the first segment with the
   * chosen intensity, taking the gel and bar asked for; each `race-step` makes the stop at the aid
   * station and runs the next segment (`segment`: its index); the last step finishes the race.
   */
  | ({
      action: 'race-start'
      operationId: string
      ref: DayRef
      entryId: string
      intensity: Intensity
      gel: boolean
      bar: boolean
    } & WithSnapshot)
  | ({ action: 'race-step'; operationId: string; segment: number; stop: AidStop; intensity: Intensity } & WithSnapshot)
  | ({ action: 'allocate'; operationId: string; attribute: AttributeId; expectedSpent: number } & WithSnapshot)
  /**
   * B-6b (owner decision, 22 November 2026): on race day with shoes that cannot start, the player
   * withdraws: the entry is dropped and the day closes as Rest.
   */
  | ({ action: 'withdraw-race'; operationId: string; ref: DayRef } & WithSnapshot)
  /**
   * B-6d (owner decision D11): before the provider shows a rewarded ad, the server starts it (its id
   * is this operation's id); once the provider reports it completed, the client claims it with that
   * id. The server decides the coins: eligibility, today's limit, the ad's minimum length.
   */
  /** `raceEntryId`: the ad is for that NPC race's bonus (owner request, 16 December 2026). */
  | ({ action: 'ad-start'; operationId: string; raceEntryId?: string; daily?: true } & WithSnapshot)
  /** Daily reward (owner request, 23 December 2026): today's XP and coins (recorded with the kind `claim`). */
  | ({ action: 'daily-claim'; operationId: string } & WithSnapshot)
  | ({ action: 'purchase'; operationId: string; productId: string; purchaseToken: string } & WithSnapshot)
  | ({ action: 'ad-claim'; operationId: string; adId: string } & WithSnapshot)
  /** `price`: the price the player saw; the catalog's price is charged, and a different one refused. */
  | ({ action: 'buy'; operationId: string; itemId: string; price: number } & WithSnapshot)
  | ({ action: 'equip'; operationId: string; itemId: string; equipped: boolean } & WithSnapshot)
  /** Free; the server checks the runner's level against the race's minimum. */
  | ({ action: 'enter-race'; operationId: string; raceId: string } & WithSnapshot)
  | ({ action: 'save'; snapshot: unknown } & WithSnapshot)
  /** Adds the Sunday Major results waiting for the player now (phase 5); nothing else changes. */
  | ({ action: 'claim'; operationId: string } & WithSnapshot)
  /** Base Camp (16 November 2026): a piece bought at the price and currency the player saw. */
  | ({ action: 'camp-buy'; operationId: string; itemId: string; price: number; currency: Currency } & WithSnapshot)
  /** `slot`: from when decor had places (before 20 November 2026); accepted and ignored. */
  | ({ action: 'camp-use'; operationId: string; itemId: string; used: boolean; slot?: number } & WithSnapshot)
  /** `amount` Premium Coins for coins, at the rate (coins per Premium Coin) the player saw. */
  | ({ action: 'premium-exchange'; operationId: string; amount: number; rate: number } & WithSnapshot)
  /** Coaches (owner decision, 22 December 2026): `salary` is the one the player saw; a different one is refused. */
  | ({ action: 'coach-hire'; operationId: string; coachId: string; salary: number } & WithSnapshot)
  | { action: 'new-career'; baseVersion: number | null; profile: ProfileId; identity: AthleteIdentity }

export type CareerOpResponse =
  | { ok: true; state: GameState; version: number; result?: unknown; duplicate?: true }
  /** `state`/`version`: the cloud career, when the request was refused because of it. */
  | { ok: false; error: string; state?: GameState; version?: number | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Attempts when another write lands between reading and committing. */
const MAX_ATTEMPTS = 3

/** A career as the server stores it: valid schema and content, or null. */
/** The player's career as the server has it now (Fitness decay applied), for other functions. */
export async function loadServerCareer(store: CareerOpsStore, userId: string, now: number): Promise<GameState | null> {
  const record = await store.load(userId)
  const state = record && readRecord(record, now)
  return state ? applyFitnessDecay(state, now).state : null
}

function readRecord(record: CareerRecord, now: number): GameState | null {
  if (record.schemaVersion !== SCHEMA_VERSION) return null
  return parseGameState(record.state, now)
}

/**
 * The server's career with the fields the client owns taken from the client's snapshot: name,
 * sex, country and look (validated by the engine), the Trail Coach progress and the planned sessions of today and the rest of the
 * week (validated by the engine).
 * Progression, coins, owned and worn items and race entries always stay the server's (Phase
 * 3B.2). An invalid result falls back to the server's career.
 */
export function mergeClientFields(server: GameState, client: GameState, now: number): GameState {
  let merged: GameState = {
    ...server,
    athlete: {
      ...server.athlete,
      // The name is chosen once, at creation (unique names): the server's stays.
      sex: client.athlete.sex,
      ...(client.athlete.country === undefined ? {} : { country: client.athlete.country }),
    },
  }
  // The coach's progress is the player's; a welcome already done and moments already seen stay so
  // (a career from before the coach has none and gets none).
  if (client.coach && server.coach) {
    const seen = [...new Set([...(server.coach.seen ?? []), ...(client.coach.seen ?? [])])]
    merged.coach = {
      ...client.coach,
      welcomeDone: server.coach.welcomeDone || client.coach.welcomeDone,
      ...(seen.length ? { seen } : {}),
    }
  }
  const look = setAppearance(merged, client.athlete.appearance)
  if (look.ok) merged = look.state
  // The plan for today and the rest of the week (validated by the engine, day by day).
  if (client.week.number === server.week.number) {
    for (let index = server.week.currentDayIndex; index < server.week.days.length; index++) {
      const planned = client.week.days[index]?.session
      if (!planned || planned === merged.week.days[index]!.session) continue
      const plan = planSession(merged, { week: server.week.number, dayIndex: index }, planned)
      if (plan.ok) merged = plan.value
    }
    // The coach's plan the player accepted (coachPlan.ts): only a label of this week's plan.
    if (client.week.coachPlan) merged = { ...merged, week: { ...merged.week, coachPlan: client.week.coachPlan } }
  }
  return parseGameState(JSON.parse(JSON.stringify(merged)), now) ?? server
}

/**
 * The Sunday Major results waiting for the player, added to the career before anything else
 * (phase 5). Idempotent: a result already in the career (its entry id is the event's) is skipped.
 */
function withMajorRewards(career: GameState, rewards: readonly { id: string; payload: MajorRewardPayload }[]): GameState {
  let state = career
  for (const reward of rewards) state = applyMajorReward(state, reward.payload)?.state ?? state
  return state
}

async function pendingMajorRewards(deps: CareerOpsDeps, userId: string) {
  try {
    return (await deps.store.majorRewards?.(userId)) ?? []
  } catch {
    // The race's result waits for the next request; the operation itself goes on.
    return []
  }
}

/** Whether the career gets the exclusive pieces (the admin's refuge): admins only, never on error. */
async function isAdmin(deps: CareerOpsDeps, userId: string): Promise<boolean> {
  if (EXCLUSIVE_IDS.length === 0) return false
  try {
    return (await deps.store.isAdmin?.(userId)) ?? false
  } catch {
    return false
  }
}

/**
 * The account status from the database (owner request, 24 December 2026). Undefined when it cannot be
 * read: the career keeps the status it was saved with.
 */
async function accountOf(deps: CareerOpsDeps, userId: string): Promise<AccountStatus | undefined> {
  if (!deps.store.account) return undefined
  try {
    return (await deps.store.account(userId)) ?? {}
  } catch {
    return undefined
  }
}

interface ServerFacts {
  admin: boolean
  account: AccountStatus | undefined
}

async function serverFacts(deps: CareerOpsDeps, userId: string): Promise<ServerFacts> {
  const [admin, account] = await Promise.all([isAdmin(deps, userId), accountOf(deps, userId)])
  return { admin, account }
}

/** The career with what only the server knows: the admin's pieces and the account status. */
function withServerFacts(state: GameState, facts: ServerFacts): GameState {
  const withPieces = facts.admin ? withExclusivePieces(state) : state
  if (facts.account === undefined) return withPieces
  const next = { ...withPieces }
  delete next.account
  const { founder, packs, registered } = facts.account
  if (founder || packs?.length || registered) {
    next.account = {
      ...(founder ? { founder: true as const } : {}),
      ...(packs?.length ? { packs: [...packs] } : {}),
      ...(registered ? { registered: true as const } : {}),
    }
  }
  // Trail Supporter's Premium Coins, once the account has the pack (owner decision, 24 December 2026).
  return withPackGifts(next)
}

type PurchaseCheck =
  | { ok: true; acknowledge: boolean; coins?: { tag: string; premiumCoins: number } }
  | { ok: false; status: number; error: string }

/**
 * A Google Play purchase made in the app: real, bought (not pending or cancelled), for this player
 * (the tag the app set), and not already another account's. Then recorded, with its pack on the
 * profile. Retrying is safe: a purchase already this player's is recorded once.
 */
async function confirmPurchase(
  userId: string,
  request: Extract<CareerOpRequest, { action: 'purchase' }>,
  deps: CareerOpsDeps,
): Promise<PurchaseCheck> {
  const pack = packOfProduct(request.productId)
  const premiumCoins = coinsOfProduct(request.productId)
  const recorder = pack ? deps.store.recordPurchase : deps.store.recordCoinPurchase
  if (!deps.play || !recorder || (!pack && !premiumCoins)) return { ok: false, status: 503, error: 'purchases-off' }
  // Only a registered account buys (owner, 24 December 2026): a guest's pack would be lost with the phone.
  const account = await accountOf(deps, userId)
  if (account === undefined) return { ok: false, status: 503, error: 'server-error' }
  if (!account.registered) return { ok: false, status: 403, error: 'purchase-needs-account' }
  const bought = await deps.play.purchase(request.productId, request.purchaseToken)
  if (!bought) return { ok: false, status: 422, error: 'purchase-unknown' }
  if (bought.purchaseState === 2) return { ok: false, status: 422, error: 'purchase-pending' }
  if (bought.purchaseState !== 0) return { ok: false, status: 422, error: 'purchase-cancelled' }
  if (bought.obfuscatedExternalAccountId !== (await accountTag(userId))) return { ok: false, status: 403, error: 'purchase-other-account' }
  const orderId = bought.orderId ?? null
  if (premiumCoins) {
    // Premium Coins (owner request, 25 December 2026): given once by the career, then consumed.
    const recorded = await deps.store.recordCoinPurchase!({ userId, productId: request.productId, premiumCoins, token: request.purchaseToken, orderId })
    if (recorded === 'other') return { ok: false, status: 403, error: 'purchase-other-account' }
    return { ok: true, acknowledge: false, coins: { tag: await purchaseTag(request.purchaseToken), premiumCoins } }
  }
  const recorded = await deps.store.recordPurchase!({ userId, pack: pack!, productId: request.productId, token: request.purchaseToken, orderId })
  if (recorded === 'other') return { ok: false, status: 403, error: 'purchase-other-account' }
  return { ok: true, acknowledge: bought.acknowledgementState !== 1 }
}

/** Consumes a Premium Coin purchase once its coins are in the career; retried at the next check. */
async function consumePurchase(deps: CareerOpsDeps, request: CareerOpRequest) {
  if (request.action !== 'purchase' || !deps.play) return
  try {
    await deps.play.consume(request.productId, request.purchaseToken)
  } catch (error) {
    console.error('Google Play consume failed', error instanceof Error ? error.message : error)
  }
}

/** Tells Google the pack was given. A failure is retried the next time the app checks its purchases. */
async function acknowledgePurchase(deps: CareerOpsDeps, request: CareerOpRequest) {
  if (request.action !== 'purchase' || !deps.play) return
  try {
    await deps.play.acknowledge(request.productId, request.purchaseToken)
  } catch (error) {
    console.error('Google Play acknowledge failed', error instanceof Error ? error.message : error)
  }
}

async function markMajorRewards(deps: CareerOpsDeps, rewards: readonly { id: string }[]) {
  if (rewards.length === 0) return
  try {
    await deps.store.markMajorRewards?.(rewards.map((r) => r.id))
  } catch {
    // Marked at a later request; the career already holds the result, so it is not applied twice.
  }
}

type Computation =
  | { ok: true; state: GameState; result?: Record<string, unknown> }
  | { ok: false; error: string }

/** Equipment wear (B-6a): the wear of every owned item that wears, with the result, when wear is on. */
function gearOf(state: GameState): { gear?: ReturnType<typeof gearStatus> } {
  return wearOn() ? { gear: gearStatus(state) } : {}
}

/** The engine step of each progression operation, on the server's (decayed) career. */
function compute(request: CareerOpRequest, career: GameState, now: number): Computation {
  switch (request.action) {
    case 'train': {
      let state = career
      if (!isSessionType(request.session)) return { ok: false, error: 'unknown-session' }
      if (state.week.days[state.week.currentDayIndex]?.session !== request.session) {
        const plan = planSession(state, request.ref, request.session)
        if (!plan.ok) return { ok: false, error: plan.error }
        state = plan.value
      }
      const executed = executeCurrentDay(state, request.ref, now)
      if (!executed.ok) return { ok: false, error: executed.error }
      const { state: next, ...result } = executed.value
      return { ok: true, state: next, result: { ...result, ...gearOf(next) } }
    }
    case 'race-start': {
      const decisions = { intensity: request.intensity, gel: request.gel, bar: request.bar }
      const started = startRace(career, request.ref, request.entryId, decisions, now)
      if (!started.ok) return { ok: false, error: started.error }
      return { ok: true, state: started.state, result: { finished: false } }
    }
    case 'race-step': {
      const decisions = { segment: request.segment, stop: request.stop, intensity: request.intensity }
      const stepped = stepRace(career, decisions, now)
      if (!stepped.ok) return { ok: false, error: stepped.error }
      if (!stepped.value.finished) return { ok: true, state: stepped.value.state, result: { finished: false } }
      const { state: raced, ...result } = stepped.value.value
      // Reward Freedom (owner request, 24 December 2026): the race's ad bonus given at once.
      const next = withFreedomRaceBonus(raced, result.entry.id, now)
      return { ok: true, state: next, result: { finished: true, ...result, ...gearOf(next) } }
    }
    case 'ad-start': {
      const target = request.daily ? { daily: true as const } : request.raceEntryId !== undefined ? { raceEntryId: request.raceEntryId } : undefined
      const started = startAd(career, request.operationId, now, undefined, target)
      if (!started.ok) return { ok: false, error: started.error }
      return { ok: true, state: started.state, result: { adId: request.operationId } }
    }
    case 'purchase':
      // The pack and its gift came with the account status (confirmPurchase, withServerFacts); the
      // Premium Coins of a coin pack were added before (withCoinPurchase).
      return { ok: true, state: career, result: { pack: packOfProduct(request.productId), premiumCoins: coinsOfProduct(request.productId) } }
    case 'daily-claim': {
      const claimed = claimDailyReward(career, now)
      if (!claimed.ok) return { ok: false, error: claimed.error }
      return { ok: true, state: claimed.state, result: { ...claimed.reward } }
    }
    case 'ad-claim': {
      const claimed = claimAd(career, request.adId, now)
      if (!claimed.ok) return { ok: false, error: claimed.error }
      return { ok: true, state: claimed.state, result: { ...claimed.outcome } }
    }
    case 'withdraw-race': {
      const withdrawn = withdrawFromRace(career, request.ref, now)
      if (!withdrawn.ok) return { ok: false, error: withdrawn.error }
      const { state: next, ...result } = withdrawn.value
      return { ok: true, state: next, result: { ...result, ...gearOf(next) } }
    }
    case 'allocate': {
      const allocated = allocateAttributePoint(career, request.attribute, request.expectedSpent)
      if (!allocated.ok) return { ok: false, error: allocated.error }
      return { ok: true, state: allocated.state }
    }
    case 'buy': {
      const bought = buyItem(career, request.itemId, request.price)
      if (!bought.ok) return { ok: false, error: bought.error }
      return { ok: true, state: bought.state }
    }
    case 'equip': {
      const changed = setItemEquipped(career, request.itemId, request.equipped)
      if (!changed.ok) return { ok: false, error: changed.error }
      return { ok: true, state: changed.state }
    }
    case 'enter-race': {
      const entered = enterRace(career, request.raceId, now)
      if (!entered.ok) return { ok: false, error: entered.error }
      return { ok: true, state: entered.state, result: { entry: entered.entry, ...(wearOn() ? { shoes: entered.shoes, prediction: entered.prediction } : {}) } }
    }
    case 'camp-buy': {
      const bought = buyCampItem(career, request.itemId, { price: request.price, currency: request.currency })
      if (!bought.ok) return { ok: false, error: bought.error }
      return { ok: true, state: bought.state }
    }
    case 'camp-use': {
      const changed = setCampItemUsed(career, request.itemId, request.used)
      if (!changed.ok) return { ok: false, error: changed.error }
      return { ok: true, state: changed.state }
    }
    case 'premium-exchange': {
      const exchanged = exchangePremium(career, request.amount, request.rate)
      if (!exchanged.ok) return { ok: false, error: exchanged.error }
      return { ok: true, state: exchanged.state }
    }
    case 'coach-hire': {
      const hired = hireCoach(career, request.coachId, request.salary)
      if (!hired.ok) return { ok: false, error: hired.error }
      return { ok: true, state: hired.state }
    }
    case 'claim':
      // The waiting Major results were already added to `career` (withMajorRewards).
      return { ok: true, state: career }
    default:
      return { ok: false, error: 'bad-request' }
  }
}

function isRef(value: unknown): value is DayRef {
  const ref = value as DayRef
  return typeof ref === 'object' && ref !== null && Number.isInteger(ref.week) && Number.isInteger(ref.dayIndex)
}

/** Shape checks on the request body (the engine checks the rules). */
function validRequest(body: unknown): body is CareerOpRequest {
  if (typeof body !== 'object' || body === null) return false
  const request = body as Record<string, unknown>
  const base = request.baseVersion === null || Number.isInteger(request.baseVersion)
  switch (request.action) {
    case 'train':
      return base && typeof request.operationId === 'string' && UUID.test(request.operationId) && isRef(request.ref) && typeof request.session === 'string'
    case 'race-start':
      return (
        base &&
        typeof request.operationId === 'string' &&
        UUID.test(request.operationId) &&
        isRef(request.ref) &&
        typeof request.entryId === 'string' &&
        typeof request.intensity === 'string' &&
        typeof request.gel === 'boolean' &&
        typeof request.bar === 'boolean'
      )
    case 'race-step':
      return (
        base &&
        typeof request.operationId === 'string' &&
        UUID.test(request.operationId) &&
        Number.isInteger(request.segment) &&
        typeof request.stop === 'string' &&
        typeof request.intensity === 'string'
      )
    case 'ad-start':
      return (
        base &&
        typeof request.operationId === 'string' &&
        UUID.test(request.operationId) &&
        (request.raceEntryId === undefined || (typeof request.raceEntryId === 'string' && request.raceEntryId.length <= 64)) &&
        (request.daily === undefined || (request.daily === true && request.raceEntryId === undefined))
      )
    case 'purchase':
      return (
        base &&
        typeof request.operationId === 'string' &&
        UUID.test(request.operationId) &&
        typeof request.productId === 'string' &&
        (packOfProduct(request.productId) !== null || coinsOfProduct(request.productId) !== null) &&
        typeof request.purchaseToken === 'string' &&
        request.purchaseToken.length >= 8 &&
        request.purchaseToken.length <= 1024
      )
    case 'daily-claim':
      return base && typeof request.operationId === 'string' && UUID.test(request.operationId)
    case 'ad-claim':
      return base && typeof request.operationId === 'string' && UUID.test(request.operationId) && typeof request.adId === 'string' && UUID.test(request.adId)
    case 'withdraw-race':
      return base && typeof request.operationId === 'string' && UUID.test(request.operationId) && isRef(request.ref)
    case 'allocate':
      return base && typeof request.operationId === 'string' && UUID.test(request.operationId) && typeof request.attribute === 'string' && Number.isInteger(request.expectedSpent)
    case 'buy':
      return base && typeof request.operationId === 'string' && UUID.test(request.operationId) && typeof request.itemId === 'string' && Number.isInteger(request.price)
    case 'equip':
      return base && typeof request.operationId === 'string' && UUID.test(request.operationId) && typeof request.itemId === 'string' && typeof request.equipped === 'boolean'
    case 'enter-race':
      return base && typeof request.operationId === 'string' && UUID.test(request.operationId) && typeof request.raceId === 'string'
    case 'camp-buy':
      return (
        base &&
        typeof request.operationId === 'string' &&
        UUID.test(request.operationId) &&
        typeof request.itemId === 'string' &&
        Number.isInteger(request.price) &&
        (request.currency === 'coins' || request.currency === 'premium')
      )
    case 'camp-use':
      return (
        base &&
        typeof request.operationId === 'string' &&
        UUID.test(request.operationId) &&
        typeof request.itemId === 'string' &&
        typeof request.used === 'boolean' &&
        (request.slot === undefined || (Number.isInteger(request.slot) && (request.slot as number) >= 1 && (request.slot as number) <= 4))
      )
    case 'premium-exchange':
      return base && typeof request.operationId === 'string' && UUID.test(request.operationId) && Number.isInteger(request.amount) && Number.isInteger(request.rate)
    case 'coach-hire':
      return (
        base &&
        typeof request.operationId === 'string' &&
        UUID.test(request.operationId) &&
        typeof request.coachId === 'string' &&
        request.coachId.length <= 32 &&
        Number.isInteger(request.salary)
      )
    case 'save':
      return base && request.snapshot !== undefined
    case 'claim':
      return base && typeof request.operationId === 'string' && UUID.test(request.operationId)
    case 'new-career': {
      const identity = request.identity as Record<string, unknown> | undefined
      return base && isProfileId(request.profile) && typeof identity === 'object' && identity !== null && typeof identity.name === 'string'
    }
    default:
      return false
  }
}

export interface HttpResult {
  status: number
  body: CareerOpResponse
}

const fail = (status: number, error: string, extra: Partial<Extract<CareerOpResponse, { ok: false }>> = {}): HttpResult => ({
  status,
  body: { ok: false, error, ...extra },
})

/** Handles one request from a signed-in player. Never trusts the client for progression or the economy. */
export async function handleCareerOp(token: string | null, body: unknown, deps: CareerOpsDeps): Promise<HttpResult> {
  const userId = await deps.authenticate(token)
  if (!userId) return fail(401, 'unauthorized')
  if (!validRequest(body)) return fail(400, 'bad-request')
  const request = body
  const now = deps.now()

  if (request.action === 'new-career') return newCareer(userId, request, deps, now)
  if (request.action === 'save') return save(userId, request, deps, now)

  // Progression and economy operations: an operation id already used is answered from its record.
  const previous = await deps.store.operation(request.operationId)
  if (previous) {
    // A coin purchase given before but not consumed (Google was down): consumed now, so it can be
    // bought again.
    if (request.action === 'purchase' && coinsOfProduct(request.productId) !== null) await consumePurchase(deps, request)
    return replay(userId, previous, deps, now)
  }

  // A pack (owner request, 24 December 2026): Google confirms the purchase and the profile gets
  // the pack before the career is read, so the career below has it.
  const purchase = request.action === 'purchase' ? await confirmPurchase(userId, request, deps) : null
  if (purchase && !purchase.ok) return fail(purchase.status, purchase.error)

  const rewards = await pendingMajorRewards(deps, userId)
  const facts = await serverFacts(deps, userId)
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const record = await deps.store.load(userId)
    if (!record) return fail(409, 'no-career')
    const server = readRecord(record, now)
    if (!server) return fail(409, 'cloud-unreadable')
    const client = request.baseVersion === record.version && request.snapshot !== undefined ? parseGameState(request.snapshot, now) : null
    const merged = client ? mergeClientFields(server, client, now) : server
    const withFacts = withServerFacts(withMajorRewards(applyFitnessDecay(merged, now).state, rewards), facts)
    const coins = purchase?.ok ? purchase.coins : undefined
    const career = coins ? withCoinPurchase(withFacts, coins.tag, coins.premiumCoins) : withFacts
    // Nothing waiting: nothing to save.
    if (
      request.action === 'claim' &&
      career.raceEntries.length === server.raceEntries.length &&
      (career.packGifts?.length ?? 0) === (server.packGifts?.length ?? 0)
    ) {
      await markMajorRewards(deps, rewards)
      return { status: 200, body: { ok: true, state: career, version: record.version } }
    }
    const computed = compute(request, career, now)
    if (!computed.ok) return fail(422, computed.error, { state: career, version: record.version })
    const committed = await deps.store.commit({
      userId,
      baseVersion: record.version,
      state: computed.state,
      operationId: request.operationId,
      // A withdrawal closes a day like a training day: recorded as `train`, so the database's list
      // of operation kinds needs no migration.
      // A rewarded ad is recorded as a `claim` (B-6d), for the same reason.
      kind:
        request.action === 'withdraw-race'
          ? 'train'
          : request.action === 'ad-start' || request.action === 'ad-claim' || request.action === 'daily-claim'
            ? 'claim'
            : request.action === 'coach-hire' || request.action === 'purchase'
              ? 'buy'
              : request.action,
      response: computed.result ? { result: computed.result } : {},
    })
    if (committed.status === 'saved') {
      await markMajorRewards(deps, rewards)
      if (purchase?.ok && purchase.coins) await consumePurchase(deps, request)
      else if (purchase?.ok && purchase.acknowledge) await acknowledgePurchase(deps, request)
      return { status: 200, body: { ok: true, state: computed.state, version: committed.version!, result: computed.result } }
    }
    if (committed.status === 'duplicate') return replay(userId, { userId, response: committed.response }, deps, now)
    if (committed.status === 'foreign-operation') return fail(403, 'forbidden')
    if (committed.status === 'name-taken') return fail(409, 'name-taken')
    // conflict: another write landed first; compute again on the new career.
  }
  return fail(409, 'busy')
}

/** A repeated operation: the stored result and the current career, nothing applied again. */
async function replay(userId: string, previous: { userId: string; response: unknown }, deps: CareerOpsDeps, now: number): Promise<HttpResult> {
  if (previous.userId !== userId) return fail(403, 'forbidden')
  const record = await deps.store.load(userId)
  const state = record && readRecord(record, now)
  if (!record || !state) return fail(409, 'no-career')
  const response = (previous.response ?? {}) as { result?: unknown }
  return { status: 200, body: { ok: true, state, version: record.version, result: response.result, duplicate: true } }
}

/**
 * A snapshot from the client's sync: with no cloud career it becomes the cloud career (first
 * upload); otherwise only the fields the client owns are taken, and only if the client is up to
 * date (else a conflict with the cloud career is returned).
 */
async function save(userId: string, request: Extract<CareerOpRequest, { action: 'save' }>, deps: CareerOpsDeps, now: number): Promise<HttpResult> {
  const client = parseGameState(request.snapshot, now)
  if (!client) return fail(400, 'malformed-snapshot')
  const rewards = await pendingMajorRewards(deps, userId)
  const facts = await serverFacts(deps, userId)
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const record = await deps.store.load(userId)
    if (!record) {
      if (request.baseVersion !== null) return fail(409, 'conflict', { version: null })
      const created = await deps.store.commit({ userId, baseVersion: null, state: client, operationId: null, kind: 'save', response: null })
      if (created.status === 'saved') return { status: 200, body: { ok: true, state: client, version: created.version! } }
      if (created.status === 'name-taken') return fail(409, 'name-taken', { version: null })
      continue
    }
    const server = readRecord(record, now)
    if (!server) return fail(409, 'cloud-unreadable', { version: record.version })
    if (request.baseVersion !== record.version) return fail(409, 'conflict', { state: server, version: record.version })
    const merged = withServerFacts(withMajorRewards(mergeClientFields(applyFitnessDecay(server, now).state, client, now), rewards), facts)
    const committed = await deps.store.commit({ userId, baseVersion: record.version, state: merged, operationId: null, kind: 'save', response: null })
    if (committed.status === 'saved') {
      await markMajorRewards(deps, rewards)
      return { status: 200, body: { ok: true, state: merged, version: committed.version! } }
    }
    if (committed.status === 'name-taken') return fail(409, 'name-taken', { state: server, version: record.version })
  }
  return fail(409, 'busy')
}

/**
 * A new career (first one, or chosen to replace the cloud career): created here from the profile
 * and identity, never from client values. Replacing needs the version the player saw.
 */
async function newCareer(userId: string, request: Extract<CareerOpRequest, { action: 'new-career' }>, deps: CareerOpsDeps, now: number): Promise<HttpResult> {
  // Every new career starts as an All-rounder (owner decision, 1 November 2026), whatever profile
  // an older client asks for.
  const created = parseGameState(JSON.parse(JSON.stringify(createInitialGameState(STARTING_PROFILE, now, request.identity))), now)
  if (!created) return fail(400, 'bad-request')
  const fresh = withServerFacts(created, await serverFacts(deps, userId))
  const record = await deps.store.load(userId)
  const baseVersion = record ? record.version : null
  if (request.baseVersion !== baseVersion) return fail(409, 'conflict', { version: baseVersion })
  const committed = await deps.store.commit({ userId, baseVersion, state: fresh, operationId: null, kind: 'new-career', response: null })
  if (committed.status === 'name-taken') return fail(409, 'name-taken', { version: baseVersion })
  if (committed.status !== 'saved') return fail(409, 'conflict', { version: committed.version })
  return { status: 200, body: { ok: true, state: fresh, version: committed.version! } }
}
