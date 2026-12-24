import { describe, expect, it } from 'vitest'
import { WEAR, type WearConfig } from '../domain/equipment/wear'
import { parseEconomy } from '../domain/economy/premium'
import { parseSave, SCHEMA_VERSION } from '../repositories/gameRepository'
import { newGame, T0 } from '../test/gameFixtures'
import { AD_MIN_SECONDS, AD_RULES, adRewardsLeft, claimAd, hasRewardFreedom, isStuckWithoutShoes, raceAdBonus, startAd, withFreedomRaceBonus } from './adReward'
import type { FinishedRaceEntry, GameState, RaceResult } from './gameState'

/**
 * Rewarded ad for coins (brief B-6d, owner decision D11 of 22 November 2026). Test table: starter
 * shoes 150 km, 20 coins (the cheapest pair); trail shoes 300 km.
 */
const ON: WearConfig = { ...WEAR, speed: 1 }
const DAY = 24 * 3_600_000
const AD = '11111111-1111-4111-8111-111111111111'
const serializeSave = (state: GameState) => JSON.stringify({ schemaVersion: SCHEMA_VERSION, state })

/** A runner whose only pair is worn out, with `coins`. */
function stuck(coins = 5, extra: Partial<GameState> = {}): GameState {
  return { ...newGame(), ownedEquipment: ['starter-shoes'], equipment: ['starter-shoes'], wear: { 'starter-shoes': 1 }, coins, ...extra }
}

/** Starts an ad at `now` and claims it once it has lasted its minimum. */
function watch(state: GameState, now = T0, id = AD) {
  const started = startAd(state, id, now, ON)
  if (!started.ok) throw new Error(started.error)
  const claimed = claimAd(started.state, id, now + AD_MIN_SECONDS * 1000, ON)
  if (!claimed.ok) throw new Error(claimed.error)
  return claimed
}

describe('rewarded ad: the economy values', () => {
  it('reads the reward and the daily limit from economy.csv (defaults 20 and 2)', () => {
    expect(AD_RULES).toEqual({ coins: 20, perDay: 2, raceBonusPct: 50 })
    expect(parseEconomy('key,value\ncoins_per_premium,100\nad_reward_coins,30\nad_rewards_per_day,3\n')).toMatchObject({ adRewardCoins: 30, adRewardsPerDay: 3 })
    expect(parseEconomy('key,value\ncoins_per_premium,100\n')).toMatchObject({ adRewardCoins: 20, adRewardsPerDay: 2 })
  })
})

describe('rewarded ad: who gets coins', () => {
  it('gives 20 coins to a runner who cannot race and cannot afford the cheapest pair', () => {
    expect(isStuckWithoutShoes(stuck(), ON)).toBe(true)
    const claimed = watch(stuck(5))
    expect(claimed.outcome).toEqual({ granted: true, coins: 20 })
    expect(claimed.state.coins).toBe(25)
    expect(claimed.state.ads).toEqual({ day: '2026-01-01', rewarded: 1 })
  })

  it('gives nothing to a runner who can race or has 20 coins', () => {
    expect(watch(stuck(20)).outcome).toEqual({ granted: false, reason: 'not-eligible' })
    // A pair at 5 % can still start (it will not finish): not stuck.
    expect(watch(stuck(0, { wear: { 'starter-shoes': 0.95 } })).outcome).toEqual({ granted: false, reason: 'not-eligible' })
    // Another pair owned with life left.
    expect(watch(stuck(0, { ownedEquipment: ['starter-shoes', 'trail-shoes-basic'] })).outcome).toEqual({ granted: false, reason: 'not-eligible' })
  })

  it('gives coins twice per real day; the third ad gives nothing (daily-limit), and the next day resets', () => {
    const first = watch(stuck(0))
    const second = watch({ ...first.state, coins: 0 }, T0 + 60_000)
    expect(second.outcome).toEqual({ granted: true, coins: 20 })
    expect(adRewardsLeft(second.state, T0 + 60_000)).toBe(0)
    const third = watch({ ...second.state, coins: 0 }, T0 + 120_000)
    expect(third.outcome).toEqual({ granted: false, reason: 'daily-limit' })
    expect(third.state.coins).toBe(0)
    const tomorrow = watch({ ...third.state, coins: 0 }, T0 + DAY)
    expect(tomorrow.outcome).toEqual({ granted: true, coins: 20 })
    expect(adRewardsLeft(tomorrow.state, T0 + DAY)).toBe(1)
  })
})

describe('rewarded ad: the server trusts no client claim', () => {
  it('refuses a claim for an ad it did not start, a second claim of the same ad, and an ad cut short', () => {
    expect(claimAd(stuck(), AD, T0, ON)).toEqual({ ok: false, error: 'no-ad' })
    const once = watch(stuck())
    expect(claimAd(once.state, AD, T0 + 60_000, ON)).toEqual({ ok: false, error: 'no-ad' })
    const started = startAd(stuck(), AD, T0, ON)
    if (!started.ok) throw new Error(started.error)
    expect(claimAd(started.state, AD, T0 + 1000, ON)).toEqual({ ok: false, error: 'ad-not-completed' })
    expect(claimAd(started.state, '22222222-2222-4222-8222-222222222222', T0 + 10_000, ON)).toEqual({ ok: false, error: 'no-ad' })
  })

  it('has no ads with wear off, as before', () => {
    expect(startAd(stuck(), AD, T0)).toEqual({ ok: false, error: 'ads-off' })
    expect(isStuckWithoutShoes(stuck())).toBe(false)
  })
})

describe('rewarded ad: saves', () => {
  it('keeps the ad state; older saves load without it; bad values are refused', () => {
    const claimed = watch(stuck())
    const loaded = parseSave(serializeSave(claimed.state), T0)
    expect(loaded.status === 'loaded' && loaded.state.ads).toEqual({ day: '2026-01-01', rewarded: 1 })
    const old = parseSave(serializeSave(newGame()), T0)
    expect(old.status === 'loaded' && 'ads' in old.state).toBe(false)
    expect(parseSave(serializeSave({ ...newGame(), ads: { day: 'today' } }), T0).status).toBe('incompatible')
  })

  it('keeps what a pending ad is for: a race bonus or the daily reward (23 December 2026)', () => {
    // The server reads the career back between the start and the claim: losing the race made the
    // race bonus's claim a coin ad, which gives nothing to a runner who has shoes.
    const pending = (p: NonNullable<GameState['ads']>['pending']) => {
      const loaded = parseSave(serializeSave({ ...newGame(), ads: { pending: p } }), T0)
      return loaded.status === 'loaded' ? loaded.state.ads?.pending : null
    }
    expect(pending({ id: AD, startedAt: T0, raceEntryId: 'entry-1' })).toEqual({ id: AD, startedAt: T0, raceEntryId: 'entry-1' })
    expect(pending({ id: AD, startedAt: T0, daily: true })).toEqual({ id: AD, startedAt: T0, daily: true })
    expect(pending({ id: AD, startedAt: T0 })).toEqual({ id: AD, startedAt: T0 })
  })
})

describe('rewarded ad: the race bonus (owner request, 16 December 2026)', () => {
  const FINISH = T0
  /** A career with one finished NPC race that gave `coins` and `xp`. */
  function raced(coins = 100, xp = 200, extra: Partial<FinishedRaceEntry> = {}): GameState {
    const entry = {
      id: 'entry-1',
      raceId: 'RACE-001',
      entryType: 'standard',
      feePaid: 0,
      levelAtEntry: 1,
      enteredAt: FINISH - DAY,
      status: 'finished',
      result: { startedAt: FINISH - 3_600_000, rankingAt: FINISH, coinsAwarded: coins, xpAwarded: xp } as RaceResult,
      ...extra,
    } as FinishedRaceEntry
    return { ...newGame(), coins: 500, raceEntries: [entry] }
  }
  const watchBonus = (state: GameState, now = FINISH + 60_000) => {
    const started = startAd(state, AD, now, WEAR, { raceEntryId: 'entry-1' })
    if (!started.ok) return started
    return claimAd(started.state, AD, now + AD_MIN_SECONDS * 1000, WEAR)
  }

  it('reads the percent from economy.csv (missing: off)', () => {
    expect(parseEconomy('key,value\ncoins_per_premium,100\nrace_ad_bonus_pct,50\n')).toMatchObject({ raceAdBonusPct: 50 })
    expect(parseEconomy('key,value\ncoins_per_premium,100\n')).toMatchObject({ raceAdBonusPct: 0 })
  })

  it('adds half the race coins and XP once, and keeps it on the result, even with wear off', () => {
    const state = raced(100, 200)
    expect(raceAdBonus(state, 'entry-1', FINISH)).toEqual({ coins: 50, xp: 100 })
    const claimed = watchBonus(state)
    if (!claimed.ok || !('outcome' in claimed)) throw new Error('not claimed')
    expect(claimed.outcome).toEqual({ granted: true, coins: 50, xp: 100 })
    expect(claimed.state.coins).toBe(550)
    expect(claimed.state.athlete.xp).toBe(state.athlete.xp + 100)
    const entry = claimed.state.raceEntries[0] as FinishedRaceEntry
    expect(entry.result.adBonus).toEqual({ coins: 50, xp: 100 })
    expect(claimed.state.ads?.pending).toBeUndefined()
    // Once per race.
    expect(raceAdBonus(claimed.state, 'entry-1', FINISH)).toBeNull()
    expect(watchBonus(claimed.state)).toEqual({ ok: false, error: 'no-bonus' })
  })

  it('Reward Freedom (owner request, 24 December 2026): the bonus at once, without the video, once', () => {
    expect(hasRewardFreedom(raced())).toBe(false)
    expect(withFreedomRaceBonus(raced(), 'entry-1', FINISH)).toEqual(raced())
    for (const pack of ['reward-freedom', 'trail-supporter'] as const) {
      const state = { ...raced(100, 200), account: { packs: [pack] } }
      expect(hasRewardFreedom(state)).toBe(true)
      const given = withFreedomRaceBonus(state, 'entry-1', FINISH)
      expect(given.coins).toBe(550)
      expect(given.athlete.xp).toBe(state.athlete.xp + 100)
      expect((given.raceEntries[0] as FinishedRaceEntry).result.adBonus).toEqual({ coins: 50, xp: 100, freedom: true })
      // Once: nothing more, and no video for it.
      expect(withFreedomRaceBonus(given, 'entry-1', FINISH)).toEqual(given)
      expect(watchBonus(given)).toEqual({ ok: false, error: 'no-bonus' })
    }
    // A Major has no bonus, pack or not.
    const major = { ...raced(100, 200, { major: { eventId: 'm', name: 'Sky Ridge' } }), account: { packs: ['trail-supporter' as const] } }
    expect(withFreedomRaceBonus(major, 'entry-1', FINISH)).toEqual(major)
  })

  it('gives no bonus for a Major, an unknown race, a race over a day ago, or when off', () => {
    expect(watchBonus(raced(100, 200, { major: { eventId: 'm', name: 'Sky Ridge' } }))).toEqual({ ok: false, error: 'no-bonus' })
    expect(raceAdBonus(raced(), 'entry-9', FINISH)).toBeNull()
    expect(watchBonus(raced(), FINISH + DAY + 1)).toEqual({ ok: false, error: 'no-bonus' })
    expect(raceAdBonus(raced(), 'entry-1', FINISH, { ...AD_RULES, raceBonusPct: 0 })).toBeNull()
  })

  it('refuses a claim before the ad has lasted its minimum, and a claim for another ad', () => {
    const started = startAd(raced(), AD, FINISH, WEAR, { raceEntryId: 'entry-1' })
    if (!started.ok) throw new Error(started.error)
    expect(claimAd(started.state, AD, FINISH + 1000, WEAR)).toEqual({ ok: false, error: 'ad-not-completed' })
    expect(claimAd(started.state, '22222222-2222-4222-8222-222222222222', FINISH + AD_MIN_SECONDS * 1000, WEAR).ok).toBe(false)
  })

  it('a race with nothing to add (a DNF with no coins and no XP) has no bonus', () => {
    expect(raceAdBonus(raced(0, 1), 'entry-1', FINISH)).toBeNull()
    expect(raceAdBonus(raced(0, 2), 'entry-1', FINISH)).toEqual({ coins: 0, xp: 1 })
  })
})
