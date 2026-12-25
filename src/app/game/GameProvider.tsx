import type { AchievementEarned } from '../../game-engine/achievements'
import { isCountryCode } from '../../domain/athlete/countries'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AttributeId } from '../../domain/athlete/athlete'
import { STARTING_PROFILE } from '../../domain/athlete/profiles'
import type { SessionType } from '../../domain/training/sessions'
import { allocateAttributePoint, type AllocationError } from '../../game-engine/attributes'
import { applyFitnessDecay } from '../../game-engine/fitnessDecay'
import { applyCoachPlan, type WeekOption } from '../../game-engine/coachPlan'
import { createInitialGameState, type AthleteIdentity, type CoachProgress, type GameState } from '../../game-engine/gameState'
import type { Appearance } from '../../domain/athlete/appearance'
import { setAppearance } from '../../game-engine/appearance'
import { buyItem, setItemEquipped, type BuyError, type EquipError, type RaceLockError } from '../../game-engine/equipment'
import type { RaceGearError } from '../../game-engine/wear'
import { getLevel } from '../../domain/athlete/levels'
import { adDay, claimAd, startAd, type AdError, type AdOutcome, type AdTarget } from '../../game-engine/adReward'
import { claimDailyReward, type DailyError } from '../../game-engine/dailyReward'
import { simulatedAdProvider, type RewardedAdProvider } from './ads'
import { admobAdProvider, admobAvailable } from './admobProvider'
import { Billing, billingAvailable, purchaseError, type BillingApi, type NativePurchase } from './billingProvider'
import { accountTag, coinsOfProduct, packOfProduct, productOf, SHOP_ITEMS, shopItemOfProduct, type ShopItem } from '../../game-engine/packs'
import { hireCoach, type HireCoachError } from '../../game-engine/coaches'
import { buyCampItem, exchangePremium, setCampItemUsed, type CampBuyError, type CampUseError, type ExchangeError } from '../../game-engine/camp'
import type { Currency } from '../../domain/basecamp/catalog'
import {
  enterRace,
  startRace,
  withdrawFromRace,
  stepRace,
  type RaceDayResult,
  type RaceEntryError,
  type RaceStartDecisions,
  type RaceStartError,
  type WithdrawError,
  type RaceStepDecisions,
  type RaceStepError,
} from '../../game-engine/races'
import * as engine from '../../game-engine/training'
import type { DayRef, ExecutionResult, TrainingError } from '../../game-engine/training'
import {
  createLocalStorageGameRepository,
  IncompatibleSaveError,
  type GameRepository,
} from '../../repositories/gameRepository'
import type { CloudSync } from '../../repositories/cloudSync'
import { createSaveQueue } from '../../repositories/saveQueue'
import type { CareerOpRequest } from '../../server/careerOps'
import type { CareerOpsCall, ServerError } from '../../repositories/supabase/careerOpsClient'
import { getCareerOps, getCloudSync } from '../../repositories/supabase/cloudSave'
import { getPlayerIdentity, type PlayerIdentity } from '../../repositories/supabase/playerIdentity'
import {
  GameContext,
  type CloudNotice,
  type DecayNotice,
  type GameContextValue,
  type GamePhase,
  type LevelUp,
  type RaceStepResponse,
  type StartCareerError,
  type WatchAdResult, type DailyResult, type BuyPackResult, type PackShop,
} from './gameContext'

/** With no career on this device, how long the game waits for one in the cloud before offering a new career. */
export const CLOUD_RESTORE_WAIT_MS = 3_000

interface GameProviderProps {
  children: ReactNode
  /** Override for tests; defaults to localStorage. */
  repository?: GameRepository
  /** Current time in epoch ms. Override for tests; defaults to Date.now. */
  clock?: () => number
  /**
   * The player's Supabase identity; defaults to the configured one, or none (null) without
   * Supabase. It runs beside the game and never blocks it or touches the local save.
   */
  identity?: PlayerIdentity | null
  /** Google Play purchases; defaults to the app's when it can buy (Play Store app, shell 11), else none (null). */
  billing?: BillingApi | null
  /** Cloud saves; defaults to the configured ones, or none (null) without Supabase. */
  cloud?: CloudSync | null
  /**
   * Server operations (Phase 3B.1): with them, training days, race days, attribute points and
   * new careers are decided by the server; without (no Supabase), by the local engine.
   */
  ops?: CareerOpsCall | null
  /** Rewarded ads (B-6d): defaults to the simulated provider. */
  ads?: RewardedAdProvider
}

/** A brand-new career (nothing earned yet): the only kind a device may put in place of the cloud's. */
function isFreshCareer(state: GameState): boolean {
  return (
    state.athlete.xp === 0 &&
    state.week.number === 1 &&
    state.week.currentDayIndex === 0 &&
    state.raceEntries.every((entry) => entry.status === 'pending')
  )
}

/** Server errors that mean "try again" (the same operation id is reused, so it is never applied twice). */
const RETRYABLE = new Set(['offline', 'server-error', 'busy'])

/** A game-rule refusal from the server keeps its code; anything else is offline or a server error. */
function serverError<T extends string>(error: string): T | ServerError {
  if (error === 'offline') return 'offline'
  if (RETRYABLE.has(error) || ['no-career', 'cloud-unreadable', 'forbidden', 'unauthorized', 'bad-request', 'conflict'].includes(error)) {
    return 'server-error'
  }
  return error as T
}

export function GameProvider({ children, repository, clock = Date.now, identity, cloud, ops: opsProp, ads: adsProp, billing: billingProp }: GameProviderProps) {
  // Latest clock, also read by the repository (decay reference fallback when loading).
  const clockRef = useRef(clock)
  useEffect(() => {
    clockRef.current = clock
  }, [clock])
  const [repo] = useState(() => repository ?? createLocalStorageGameRepository(undefined, () => clockRef.current()))
  const [phase, setPhase] = useState<GamePhase>({ kind: 'loading' })
  const [saveFailed, setSaveFailed] = useState(false)
  const [decayNotice, setDecayNotice] = useState<DecayNotice | null>(null)
  const [lastExecution, setLastExecution] = useState<ExecutionResult | null>(null)
  // A level-up to celebrate (owner request, 1 November 2026); several in a row are shown as one.
  const [levelUp, setLevelUp] = useState<LevelUp | null>(null)
  const noteLevels = useCallback((before: number, after: number) => {
    if (after > before) setLevelUp((current) => ({ from: current?.from ?? before, to: after }))
  }, [])
  // Challenges completed, celebrated one at a time (owner request, 5 November 2026).
  const [challenges, setChallenges] = useState<AchievementEarned[]>([])
  const noteChallenges = useCallback((earned: AchievementEarned[] | undefined) => {
    if (earned?.length) setChallenges((current) => [...current, ...earned])
  }, [])
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [player] = useState(() => (identity === undefined ? getPlayerIdentity() : identity))
  const [sync] = useState(() => (cloud === undefined ? getCloudSync() : cloud))
  const [ops] = useState(() => (opsProp === undefined ? getCareerOps() : opsProp))
  // Real AdMob ads inside the Android app; the simulated stand-in elsewhere (owner decision, 16 December 2026).
  const [adProvider] = useState(() => adsProp ?? (admobAvailable() ? admobAdProvider() : simulatedAdProvider()))
  /** Operation ids of server operations not yet answered, reused when the player retries. */
  const pendingOps = useRef(new Map<string, string>())
  const [syncView, setSyncView] = useState(() => ({ status: sync ? sync.status() : ('off' as const), conflict: sync?.conflict() ?? null }))
  const [cloudNotice, setCloudNotice] = useState<CloudNotice | null>(null)
  // One queue for the provider's lifetime: saves never overlap and keep their order. Every career
  // stored on this device is then uploaded by the cloud sync (local first, cloud after).
  const [queue] = useState(() =>
    createSaveQueue(repo, (saved, state) => {
      setSaveFailed(!saved)
      if (saved) sync?.localSaved(state)
    }),
  )
  useEffect(() => () => queue.dispose(), [queue])

  // Anonymous sign-in in the background (Phase 2A): reuses the stored session, never blocks play.
  useEffect(() => {
    void player?.start()
    return () => player?.stop()
  }, [player])

  // Latest phase, read synchronously so rapid repeated actions see each other's result.
  const phaseRef = useRef(phase)

  const setPhaseNow = useCallback((next: GamePhase) => {
    phaseRef.current = next
    setPhase(next)
  }, [])

  const commit = useCallback(
    (next: GamePhase) => {
      setPhaseNow(next)
      if (next.kind === 'playing') queue.save(next.state)
    },
    [queue, setPhaseNow],
  )

  /** Plays a career that came from the cloud (restored, chosen, or newer from another device). */
  const adoptCloudCareer = useCallback(
    (state: GameState, notice: CloudNotice | null) => {
      const decayed = applyFitnessDecay(state, clockRef.current())
      setLastExecution(null)
      setDecayNotice(decayed.periods > 0 ? { periods: decayed.periods, fitnessLost: decayed.fitnessLost } : null)
      commit({ kind: 'playing', state: decayed.state })
      if (notice) setCloudNotice(notice)
    },
    [commit],
  )

  /**
   * Runs a server operation (Phase 3B.1). On success the server's career becomes the active one
   * (and the synced one). Nothing is awarded locally on failure; a retryable failure keeps the
   * operation id so a retry can never apply it twice. A refusal by a game rule also returns the
   * server's career, which replaces a stale local one.
   */
  const runServerOp = useCallback(
    async (key: string, build: (operationId: string) => CareerOpRequest) => {
      if (!ops) throw new Error('No server operations')
      const operationId = pendingOps.current.get(key) ?? crypto.randomUUID()
      pendingOps.current.set(key, operationId)
      const response = await ops(build(operationId))
      if (response.ok || !RETRYABLE.has(response.error)) pendingOps.current.delete(key)
      const confirmed = response.ok ? response : 'state' in response && response.state && typeof response.version === 'number' ? response : null
      if (confirmed && confirmed.state && typeof confirmed.version === 'number') {
        sync?.confirmed(confirmed.state, confirmed.version)
        commit({ kind: 'playing', state: confirmed.state })
      }
      return response
    },
    [ops, sync, commit],
  )

  useEffect(() => {
    sync?.connect({
      adopt: (state, quiet) => adoptCloudCareer(state, quiet ? null : phaseRef.current.kind === 'playing' ? 'updated' : 'restored'),
      changed: () => setSyncView({ status: sync.status(), conflict: sync.conflict() }),
    })
    function onOnline() {
      sync?.retry()
    }
    window.addEventListener('online', onOnline)
    return () => {
      window.removeEventListener('online', onOnline)
      sync?.stop()
    }
  }, [sync, adoptCloudCareer])

  // Initial load. Game actions are refused until it finishes (no career is being played yet).
  useEffect(() => {
    let cancelled = false
    repo.load().then(
      async (state) => {
        if (cancelled) return
        if (state === null) {
          // No career here: a career saved in the cloud is restored (adopt) if it arrives soon;
          // otherwise the player can start one, and the cloud keeps being checked.
          if (sync) {
            await Promise.race([sync.start(null), new Promise((resolve) => setTimeout(resolve, CLOUD_RESTORE_WAIT_MS))])
            if (cancelled || phaseRef.current.kind !== 'loading') return
          }
          setPhaseNow({ kind: 'new-career', replacing: null })
          return
        }
        const decayed = applyFitnessDecay(state, clockRef.current())
        if (decayed.periods > 0) {
          setDecayNotice({ periods: decayed.periods, fitnessLost: decayed.fitnessLost })
        }
        // Decay applied while loading is saved once.
        if (decayed.state !== state) commit({ kind: 'playing', state: decayed.state })
        else setPhaseNow({ kind: 'playing', state })
        // Compared with the cloud in the background; play does not wait.
        void sync?.start(decayed.state)
      },
      (error: unknown) => {
        if (cancelled) return
        setPhaseNow(
          error instanceof IncompatibleSaveError
            ? { kind: 'incompatible', reason: error.reason }
            : { kind: 'load-failed' },
        )
      },
    )
    return () => {
      cancelled = true
    }
  }, [repo, commit, setPhaseNow, loadAttempt, sync])

  const retryLoad = useCallback(() => {
    if (phaseRef.current.kind !== 'load-failed') return
    setPhaseNow({ kind: 'loading' })
    setLoadAttempt((n) => n + 1)
  }, [setPhaseNow])

  /** Current career with any due Fitness decay applied (and announced), or null. */
  const currentState = useCallback((): GameState | null => {
    const current = phaseRef.current
    if (current.kind !== 'playing') return null
    const decayed = applyFitnessDecay(current.state, clockRef.current())
    if (decayed.state !== current.state) {
      commit({ kind: 'playing', state: decayed.state })
      if (decayed.periods > 0) {
        setDecayNotice({ periods: decayed.periods, fitnessLost: decayed.fitnessLost })
      }
    }
    return decayed.state
  }, [commit])

  // Apply decay when the player returns to the app, and retry a failed save.
  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState !== 'visible') return
      currentState()
      queue.retry()
      sync?.retry()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [currentState, queue, sync])

  const startCareer = useCallback(
    async (identity: AthleteIdentity): Promise<StartCareerError | null> => {
      setLastExecution(null)
      setDecayNotice(null)
      if (!ops) {
        // Local game: saved locally (and uploaded by the cloud sync, if any).
        commit({ kind: 'playing', state: createInitialGameState(STARTING_PROFILE, clockRef.current(), identity) })
        return null
      }
      // The server builds the career (and replaces the cloud one after a reset).
      const response = await ops({ action: 'new-career', baseVersion: sync?.knownVersion() ?? null, profile: STARTING_PROFILE, identity })
      if (response.ok) {
        sync?.confirmed(response.state, response.version)
        commit({ kind: 'playing', state: response.state })
        return null
      }
      if (response.error === 'conflict') {
        // The account already has a cloud career: compare again (it is restored if this device has none).
        sync?.refresh(phaseRef.current.kind === 'playing' ? phaseRef.current.state : null)
        return 'cloud-career-exists'
      }
      if (response.error === 'name-taken') return 'name-taken'
      return response.error === 'offline' ? 'offline' : 'server-error'
    },
    [commit, ops, sync],
  )

  const beginRestart = useCallback(() => {
    const current = phaseRef.current
    if (current.kind !== 'incompatible') return
    setPhaseNow({ kind: 'new-career', replacing: current.reason })
  }, [setPhaseNow])

  const resetCareer = useCallback(() => {
    if (phaseRef.current.kind !== 'playing') return
    // Queued after any earlier save, so an older write cannot bring the career back.
    void queue.clear()
    setPhaseNow({ kind: 'new-career', replacing: null })
    setSaveFailed(false)
    setDecayNotice(null)
    setLastExecution(null)
  }, [queue, setPhaseNow])

  const resolveSyncConflict = useCallback(
    async (choice: 'local' | 'cloud') => {
      if (!sync) return false
      const conflict = sync.conflict()
      if (choice === 'local' && ops && conflict) {
        // The server keeps progression: only a brand-new career may replace the cloud's, rebuilt there.
        // A damaged cloud copy can also be replaced by a new career for this device's runner.
        if (!isFreshCareer(conflict.local) && conflict.remote) return false
        const { profile, name, sex, appearance } = conflict.local.athlete
        const response = await ops({
          action: 'new-career',
          baseVersion: conflict.remoteVersion,
          profile,
          identity: { name, sex, appearance },
        })
        if (!response.ok) return false
        sync.confirmed(response.state, response.version)
        commit({ kind: 'playing', state: response.state })
        return true
      }
      const result = await sync.resolve(choice)
      if (!result.ok) return false
      if (result.adopt) adoptCloudCareer(result.adopt, 'restored')
      return true
    },
    [sync, adoptCloudCareer, ops, commit],
  )

  const planSession = useCallback(
    (ref: DayRef, session: SessionType) => {
      const state = currentState()
      if (!state) return 'wrong-week' as const
      const result = engine.planSession(state, ref, session)
      if (!result.ok) return result.error
      commit({ kind: 'playing', state: result.value })
      return null
    },
    [commit, currentState],
  )

  const acceptCoachPlan = useCallback(
    (option: WeekOption) => {
      const state = currentState()
      if (state) commit({ kind: 'playing', state: applyCoachPlan(state, option) })
    },
    [commit, currentState],
  )

  const executeDay = useCallback(
    async (ref: DayRef): Promise<TrainingError | ServerError | null> => {
      const state = currentState()
      if (!state) return 'wrong-week'
      if (ops) {
        const session = state.week.days[ref.dayIndex]?.session ?? 'rest'
        const response = await runServerOp(`train:${ref.week}:${ref.dayIndex}`, (operationId) => ({
          action: 'train',
          operationId,
          baseVersion: sync?.knownVersion() ?? null,
          snapshot: state,
          ref,
          session,
        }))
        if (!response.ok) return serverError<TrainingError>(response.error)
        const executed = { ...(response.result as Omit<ExecutionResult, 'state'>), state: response.state }
        setLastExecution(executed)
        noteLevels(executed.levelBefore, executed.levelAfter)
        noteChallenges(executed.achievementsEarned)
        return null
      }
      const result = engine.executeCurrentDay(state, ref, clockRef.current())
      if (!result.ok) return result.error
      commit({ kind: 'playing', state: result.value.state })
      setLastExecution(result.value)
      noteLevels(result.value.levelBefore, result.value.levelAfter)
      noteChallenges(result.value.achievementsEarned)
      return null
    },
    [commit, currentState, ops, runServerOp, sync, noteLevels, noteChallenges],
  )

  const withdrawRace = useCallback(
    async (ref: DayRef): Promise<WithdrawError | ServerError | null> => {
      const state = currentState()
      if (!state) return 'wrong-week'
      if (ops) {
        const response = await runServerOp(`withdraw:${ref.week}:${ref.dayIndex}`, (operationId) => ({
          action: 'withdraw-race',
          operationId,
          baseVersion: sync?.knownVersion() ?? null,
          snapshot: state,
          ref,
        }))
        if (!response.ok) return serverError<WithdrawError>(response.error)
        const executed = { ...(response.result as Omit<ExecutionResult, 'state'>), state: response.state }
        setLastExecution(executed)
        noteLevels(executed.levelBefore, executed.levelAfter)
        noteChallenges(executed.achievementsEarned)
        return null
      }
      const result = withdrawFromRace(state, ref, clockRef.current())
      if (!result.ok) return result.error
      commit({ kind: 'playing', state: result.value.state })
      setLastExecution(result.value)
      noteLevels(result.value.levelBefore, result.value.levelAfter)
      noteChallenges(result.value.achievementsEarned)
      return null
    },
    [commit, currentState, ops, runServerOp, sync, noteLevels, noteChallenges],
  )

  const watchRewardedAd = useCallback(async (target?: AdTarget): Promise<WatchAdResult> => {
    let state = currentState()
    if (!state) return { ok: false, error: 'server-error' }
    const levelBefore = getLevel(state.athlete.xp)
    // 1. The server starts the ad (its id is the operation's), 2. the provider plays it, 3. the
    // server decides the reward. A fresh id each time: every ad is a new one.
    let adId: string
    if (ops) {
      const started = await runServerOp(`ad-start:${crypto.randomUUID()}`, (operationId) => ({
        action: 'ad-start',
        operationId,
        baseVersion: sync?.knownVersion() ?? null,
        snapshot: state,
        ...(target && 'raceEntryId' in target ? { raceEntryId: target.raceEntryId } : {}),
        ...(target && 'daily' in target ? { daily: true } : {}),
      }))
      if (!started.ok) return { ok: false, error: serverError<AdError>(started.error) }
      adId = (started.result as { adId: string }).adId
    } else {
      adId = crypto.randomUUID()
      const started = startAd(state, adId, clockRef.current(), undefined, target)
      if (!started.ok) return { ok: false, error: started.error }
      commit({ kind: 'playing', state: started.state })
    }
    const shown = await adProvider.show()
    if (!shown.completed) return { ok: false, error: shown.reason === 'offline' ? 'offline' : 'ad-unavailable' }
    if (ops) {
      state = currentState() ?? state
      const claimed = await runServerOp(`ad-claim:${adId}`, (operationId) => ({
        action: 'ad-claim',
        operationId,
        baseVersion: sync?.knownVersion() ?? null,
        snapshot: state,
        adId,
      }))
      if (!claimed.ok) return { ok: false, error: serverError<AdError>(claimed.error) }
      const after = currentState()
      if (after) noteLevels(levelBefore, getLevel(after.athlete.xp))
      return { ok: true, outcome: claimed.result as AdOutcome }
    }
    const now = currentState()
    if (!now) return { ok: false, error: 'server-error' }
    const claimed = claimAd(now, adId, clockRef.current())
    if (!claimed.ok) return { ok: false, error: claimed.error }
    commit({ kind: 'playing', state: claimed.state })
    noteLevels(levelBefore, getLevel(claimed.state.athlete.xp))
    return { ok: true, outcome: claimed.outcome }
  }, [adProvider, commit, currentState, noteLevels, ops, runServerOp, sync])

  // Daily reward (owner request, 23 December 2026): today's XP and coins, decided by the server.
  // Google Play packs (owner request, 24 December 2026): only in the Play Store app.
  const [billing, setBilling] = useState<BillingApi | null>(billingProp ?? null)
  const [packShop, setPackShop] = useState<PackShop | null>(null)
  useEffect(() => {
    if (billingProp !== undefined || !ops) return
    let live = true
    void billingAvailable().then((available) => live && available && setBilling(Billing))
    return () => {
      live = false
    }
  }, [billingProp, ops])
  useEffect(() => {
    if (!billing || !ops) return
    let live = true
    setPackShop({ prices: {} })
    billing.products({ productIds: SHOP_ITEMS.map(productOf) }).then(
      ({ products }) => {
        const prices: PackShop['prices'] = {}
        for (const product of products) {
          const item = shopItemOfProduct(product.productId)
          if (item && product.price) prices[item] = product.price
        }
        if (live) setPackShop({ prices })
      },
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [billing, ops])

  /** Sends a Google Play purchase to the server, which checks it with Google and gives its pack. */
  const givePurchase = useCallback(
    async (purchase: NativePurchase): Promise<BuyPackResult> => {
      const state = currentState()
      if (!state || !ops) return { ok: false, error: 'server-error' }
      const response = await runServerOp(`purchase:${purchase.purchaseToken}`, (operationId) => ({
        action: 'purchase',
        operationId,
        baseVersion: sync?.knownVersion() ?? null,
        snapshot: state,
        productId: purchase.productId,
        purchaseToken: purchase.purchaseToken,
      }))
      if (response.ok) return { ok: true }
      if (response.error === 'offline') return { ok: false, error: 'offline' }
      if (response.error === 'purchase-pending') return { ok: false, error: 'pending' }
      if (response.error === 'purchase-needs-account') return { ok: false, error: 'needs-account' }
      return { ok: false, error: response.error === 'server-error' ? 'server-error' : 'refused' }
    },
    [currentState, ops, runServerOp, sync],
  )

  const buyPack = useCallback(
    async (item: ShopItem): Promise<BuyPackResult> => {
      if (!billing || !player) return { ok: false, error: 'unavailable' }
      // Only a registered account buys (owner, 24 December 2026).
      if (!currentState()?.account?.registered) return { ok: false, error: 'needs-account' }
      const userId = await player.start()
      if (!userId) return { ok: false, error: 'offline' }
      let purchase: NativePurchase
      try {
        purchase = await billing.buy({ productId: productOf(item), accountTag: await accountTag(userId) })
      } catch (error) {
        const reason = purchaseError(error)
        if (reason === 'cancelled') return { ok: false, error: 'cancelled' }
        if (reason !== 'owned') return { ok: false, error: 'unavailable' }
        // Already bought (e.g. on another phone; Premium Coins not consumed yet): give it from the
        // purchases Google Play holds.
        const owned = (await billing.owned().catch(() => ({ purchases: [] as NativePurchase[] }))).purchases
        const found = owned.find((p) => p.productId === productOf(item))
        if (!found) return { ok: false, error: 'unavailable' }
        purchase = found
      }
      if (purchase.pending) return { ok: false, error: 'pending' }
      return givePurchase(purchase)
    },
    [billing, player, givePurchase, currentState],
  )

  // Purchases not given yet (the app closed mid-purchase, a payment that was pending, a pack not
  // acknowledged): given when the career opens, once per opening.
  const restored = useRef(false)
  const playing = phase.kind === 'playing'
  useEffect(() => {
    if (!billing || !ops || !playing || restored.current || !currentState()?.account?.registered) return
    restored.current = true
    void billing.owned().then(
      async ({ purchases }) => {
        for (const purchase of purchases) {
          if (purchase.pending) continue
          const pack = packOfProduct(purchase.productId)
          const has = pack !== null && (currentState()?.account?.packs ?? []).includes(pack)
          // Premium Coins still held by Google Play were not consumed: the server gives them once.
          if ((pack && (!has || !purchase.acknowledged)) || coinsOfProduct(purchase.productId) !== null) await givePurchase(purchase)
        }
      },
      () => undefined,
    )
  }, [billing, ops, playing, currentState, givePurchase])

  const claimDaily = useCallback(async (): Promise<DailyResult> => {
    const state = currentState()
    if (!state) return { ok: false, error: 'server-error' }
    const levelBefore = getLevel(state.athlete.xp)
    if (ops) {
      const response = await runServerOp(`daily:${adDay(clockRef.current())}`, (operationId) => ({
        action: 'daily-claim',
        operationId,
        baseVersion: sync?.knownVersion() ?? null,
        snapshot: state,
      }))
      if (!response.ok) return { ok: false, error: serverError<DailyError>(response.error) }
      const after = currentState()
      if (after) noteLevels(levelBefore, getLevel(after.athlete.xp))
      return { ok: true, reward: response.result as Extract<DailyResult, { ok: true }>['reward'] }
    }
    const claimed = claimDailyReward(state, clockRef.current())
    if (!claimed.ok) return { ok: false, error: claimed.error }
    commit({ kind: 'playing', state: claimed.state })
    noteLevels(levelBefore, getLevel(claimed.state.athlete.xp))
    return { ok: true, reward: claimed.reward }
  }, [commit, currentState, noteLevels, ops, runServerOp, sync])

  const allocate = useCallback(
    async (attribute: AttributeId, expectedSpent: number): Promise<AllocationError | ServerError | null> => {
      const state = currentState()
      if (!state) return 'stale-request'
      if (ops) {
        const response = await runServerOp(`allocate:${expectedSpent}`, (operationId) => ({
          action: 'allocate',
          operationId,
          baseVersion: sync?.knownVersion() ?? null,
          snapshot: state,
          attribute,
          expectedSpent,
        }))
        return response.ok ? null : serverError<AllocationError>(response.error)
      }
      const result = allocateAttributePoint(state, attribute, expectedSpent)
      if (!result.ok) return result.error
      commit({ kind: 'playing', state: result.state })
      return null
    },
    [commit, currentState, ops, runServerOp, sync],
  )

  const claimMajorResults = useCallback(async () => {
    const state = currentState()
    if (!ops || !state) return
    await runServerOp('claim', (operationId) => ({
      action: 'claim',
      operationId,
      baseVersion: sync?.knownVersion() ?? null,
      snapshot: state,
    }))
  }, [currentState, ops, runServerOp, sync])

  const enter = useCallback(
    async (raceId: string): Promise<RaceEntryError | RaceGearError | ServerError | null> => {
      const state = currentState()
      if (!state) return 'unknown-race'
      if (ops) {
        const response = await runServerOp(`enter:${raceId}`, (operationId) => ({
          action: 'enter-race',
          operationId,
          baseVersion: sync?.knownVersion() ?? null,
          snapshot: state,
          raceId,
        }))
        return response.ok ? null : serverError<RaceEntryError | RaceGearError>(response.error)
      }
      const result = enterRace(state, raceId, clockRef.current())
      if (!result.ok) return result.error
      commit({ kind: 'playing', state: result.state })
      return null
    },
    [commit, currentState, ops, runServerOp, sync],
  )

  const beginRace = useCallback(
    async (ref: DayRef, entryId: string, decisions: RaceStartDecisions): Promise<RaceStartError | RaceGearError | ServerError | null> => {
      const state = currentState()
      if (!state) return 'wrong-week'
      if (ops) {
        const response = await runServerOp(`race-start:${entryId}`, (operationId) => ({
          action: 'race-start',
          operationId,
          baseVersion: sync?.knownVersion() ?? null,
          snapshot: state,
          ref,
          entryId,
          ...decisions,
        }))
        return response.ok ? null : serverError<RaceStartError | RaceGearError>(response.error)
      }
      const result = startRace(state, ref, entryId, decisions, clockRef.current())
      if (!result.ok) return result.error
      commit({ kind: 'playing', state: result.state })
      return null
    },
    [commit, currentState, ops, runServerOp, sync],
  )

  const continueRace = useCallback(
    async (decisions: RaceStepDecisions): Promise<RaceStepResponse> => {
      const state = currentState()
      if (!state?.activeRace) return { ok: false, error: 'no-race-in-progress' }
      const finish = (raced: RaceDayResult) => {
        // The last training feedback no longer describes the latest day.
        setLastExecution(null)
        noteLevels(raced.levelBefore, raced.levelAfter)
        noteChallenges(raced.achievementsEarned)
        return { ok: true as const, finished: raced }
      }
      if (ops) {
        const response = await runServerOp(`race-step:${state.activeRace.entryId}:${decisions.segment}`, (operationId) => ({
          action: 'race-step',
          operationId,
          baseVersion: sync?.knownVersion() ?? null,
          snapshot: state,
          ...decisions,
        }))
        if (!response.ok) return { ok: false, error: serverError<RaceStepError>(response.error) }
        const result = (response.result ?? {}) as { finished?: boolean } & Omit<RaceDayResult, 'state'>
        // A replayed step answers with the career as it is now: finished if its race is over.
        if (!result.finished) return { ok: true, finished: null }
        return finish({ ...result, state: response.state })
      }
      const result = stepRace(state, decisions, clockRef.current())
      if (!result.ok) return result
      if (!result.value.finished) {
        commit({ kind: 'playing', state: result.value.state })
        return { ok: true, finished: null }
      }
      commit({ kind: 'playing', state: result.value.value.state })
      return finish(result.value.value)
    },
    [commit, currentState, ops, runServerOp, sync, noteLevels, noteChallenges],
  )

  const equip = useCallback(
    async (itemId: string, equipped: boolean): Promise<EquipError | RaceLockError | ServerError | null> => {
      const state = currentState()
      if (!state) return 'unknown-item'
      if (ops) {
        const response = await runServerOp(`equip:${itemId}:${equipped}`, (operationId) => ({
          action: 'equip',
          operationId,
          baseVersion: sync?.knownVersion() ?? null,
          snapshot: state,
          itemId,
          equipped,
        }))
        return response.ok ? null : serverError<EquipError | RaceLockError>(response.error)
      }
      const result = setItemEquipped(state, itemId, equipped)
      if (!result.ok) return result.error
      commit({ kind: 'playing', state: result.state })
      return null
    },
    [commit, currentState, ops, runServerOp, sync],
  )

  const buy = useCallback(
    async (itemId: string, confirmedPrice: number): Promise<BuyError | RaceLockError | ServerError | null> => {
      const state = currentState()
      if (!state) return 'unknown-item'
      if (ops) {
        const response = await runServerOp(`buy:${itemId}`, (operationId) => ({
          action: 'buy',
          operationId,
          baseVersion: sync?.knownVersion() ?? null,
          snapshot: state,
          itemId,
          price: confirmedPrice,
        }))
        return response.ok ? null : serverError<BuyError | RaceLockError>(response.error)
      }
      const result = buyItem(state, itemId, confirmedPrice)
      if (!result.ok) return result.error
      commit({ kind: 'playing', state: result.state })
      return null
    },
    [commit, currentState, ops, runServerOp, sync],
  )

  const coachHire = useCallback(
    async (coachId: string, salary: number): Promise<HireCoachError | ServerError | null> => {
      const state = currentState()
      if (!state) return 'unknown-coach'
      if (ops) {
        const response = await runServerOp(`coach-hire:${coachId}`, (operationId) => ({
          action: 'coach-hire',
          operationId,
          baseVersion: sync?.knownVersion() ?? null,
          snapshot: state,
          coachId,
          salary,
        }))
        return response.ok ? null : serverError<HireCoachError>(response.error)
      }
      const result = hireCoach(state, coachId, salary)
      if (!result.ok) return result.error
      commit({ kind: 'playing', state: result.state })
      return null
    },
    [commit, currentState, ops, runServerOp, sync],
  )

  const campBuy = useCallback(
    async (itemId: string, confirmed: { price: number; currency: Currency }): Promise<CampBuyError | ServerError | null> => {
      const state = currentState()
      if (!state) return 'unknown-item'
      if (ops) {
        const response = await runServerOp(`camp-buy:${itemId}`, (operationId) => ({
          action: 'camp-buy',
          operationId,
          baseVersion: sync?.knownVersion() ?? null,
          snapshot: state,
          itemId,
          price: confirmed.price,
          currency: confirmed.currency,
        }))
        return response.ok ? null : serverError<CampBuyError>(response.error)
      }
      const result = buyCampItem(state, itemId, confirmed)
      if (!result.ok) return result.error
      commit({ kind: 'playing', state: result.state })
      return null
    },
    [commit, currentState, ops, runServerOp, sync],
  )

  const campUse = useCallback(
    async (itemId: string, used: boolean): Promise<CampUseError | ServerError | null> => {
      const state = currentState()
      if (!state) return 'unknown-item'
      if (ops) {
        const response = await runServerOp(`camp-use:${itemId}:${used}`, (operationId) => ({
          action: 'camp-use',
          operationId,
          baseVersion: sync?.knownVersion() ?? null,
          snapshot: state,
          itemId,
          used,
        }))
        return response.ok ? null : serverError<CampUseError>(response.error)
      }
      const result = setCampItemUsed(state, itemId, used)
      if (!result.ok) return result.error
      commit({ kind: 'playing', state: result.state })
      return null
    },
    [commit, currentState, ops, runServerOp, sync],
  )

  const exchange = useCallback(
    async (amount: number, rate: number): Promise<ExchangeError | ServerError | null> => {
      const state = currentState()
      if (!state) return 'bad-amount'
      if (ops) {
        const response = await runServerOp(`premium-exchange:${amount}`, (operationId) => ({
          action: 'premium-exchange',
          operationId,
          baseVersion: sync?.knownVersion() ?? null,
          snapshot: state,
          amount,
          rate,
        }))
        return response.ok ? null : serverError<ExchangeError>(response.error)
      }
      const result = exchangePremium(state, amount, rate)
      if (!result.ok) return result.error
      commit({ kind: 'playing', state: result.state })
      return null
    },
    [commit, currentState, ops, runServerOp, sync],
  )

  const changeAppearance = useCallback(
    (appearance: Appearance) => {
      const state = currentState()
      if (!state) return 'invalid' as const
      const result = setAppearance(state, appearance)
      if (!result.ok) return result.error
      commit({ kind: 'playing', state: result.state })
      return null
    },
    [commit, currentState],
  )

  const changeCountry = useCallback(
    (country: string) => {
      const state = currentState()
      if (!state || !isCountryCode(country)) return 'invalid' as const
      commit({ kind: 'playing', state: { ...state, athlete: { ...state.athlete, country } } })
      return null
    },
    [commit, currentState],
  )

  const changeCoachProgress = useCallback(
    (progress: CoachProgress) => {
      const state = currentState()
      if (!state || !Number.isInteger(progress.welcomeStep) || progress.welcomeStep < 0) return 'invalid' as const
      commit({ kind: 'playing', state: { ...state, coach: { ...progress } } })
      return null
    },
    [commit, currentState],
  )

  const value = useMemo<GameContextValue>(
    () => ({
      phase,
      saveFailed,
      retryLoad,
      cloudStatus: syncView.status,
      syncConflict: syncView.conflict,
      resolveSyncConflict,
      canKeepDeviceCareer: !ops || (syncView.conflict ? isFreshCareer(syncView.conflict.local) : false),
      retrySync: () => sync?.retry(),
      cloudNotice,
      dismissCloudNotice: () => setCloudNotice(null),
      decayNotice,
      dismissDecayNotice: () => setDecayNotice(null),
      lastExecution,
      levelUp,
      dismissLevelUp: () => setLevelUp(null),
      challengeDone: challenges[0] ?? null,
      dismissChallenge: () => setChallenges((current) => current.slice(1)),
      startCareer,
      beginRestart,
      resetCareer,
      planSession,
      acceptCoachPlan,
      executeDay,
      withdrawRace,
      watchRewardedAd,
      claimDaily,
      realAds: adProvider.kind === 'real',
      packShop,
      buyPack,
      allocateAttributePoint: allocate,
      enterRace: enter,
      claimMajorResults,
      startRace: beginRace,
      stepRace: continueRace,
      setItemEquipped: equip,
      buyItem: buy,
      hireCoach: coachHire,
      buyCampItem: campBuy,
      setCampItemUsed: campUse,
      exchangePremium: exchange,
      setAppearance: changeAppearance,
      setCountry: changeCountry,
      setCoachProgress: changeCoachProgress,
    }),
    [
      phase,
      saveFailed,
      retryLoad,
      sync,
      ops,
      syncView,
      resolveSyncConflict,
      cloudNotice,
      decayNotice,
      lastExecution,
      challenges,
      levelUp,
      startCareer,
      beginRestart,
      resetCareer,
      planSession,
      acceptCoachPlan,
      executeDay,
      withdrawRace,
      watchRewardedAd,
      claimDaily,
      adProvider,
      packShop,
      buyPack,
      allocate,
      enter,
      claimMajorResults,
      beginRace,
      continueRace,
      equip,
      buy,
      coachHire,
      campBuy,
      campUse,
      exchange,
      changeAppearance,
      changeCountry,
      changeCoachProgress,
    ],
  )

  return <GameContext value={value}>{children}</GameContext>
}
