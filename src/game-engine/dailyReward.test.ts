import { describe, expect, it } from 'vitest'
import { WEAR } from '../domain/equipment/wear'
import { parseEconomy } from '../domain/economy/premium'
import { parseSave, SCHEMA_VERSION } from '../repositories/gameRepository'
import { newGame, T0 } from '../test/gameFixtures'
import { AD_MIN_SECONDS, AD_RULES, claimAd, startAd } from './adReward'
import { claimDailyReward, DAILY_RULES, dailyAdDue, dailyRewardDue } from './dailyReward'
import type { GameState } from './gameState'

/** Daily reward (owner request, 23 December 2026): 10 XP and 20 coins a day; with the ad, 30 coins and 20 XP in all. */
const DAY = 24 * 3_600_000
/** The owner's values (economy.csv). */
const R = { xp: 10, coins: 20, adCoins: 10, adXp: 10 }
const AD = '22222222-2222-4222-8222-222222222222'
const serializeSave = (state: GameState) => JSON.stringify({ schemaVersion: SCHEMA_VERSION, state })

describe('daily reward', () => {
  it('reads its values from economy.csv (missing = none)', () => {
    expect(parseEconomy('key,value\ncoins_per_premium,100\ndaily_xp,10\ndaily_coins,20\ndaily_ad_coins,10\ndaily_ad_xp,10\n')).toMatchObject({ dailyXp: 10, dailyCoins: 20, dailyAdCoins: 10, dailyAdXp: 10 })
    // The test table has none: the dialog stays out of the other screens' tests.
    expect(DAILY_RULES).toEqual({ xp: 0, coins: 0, adCoins: 0, adXp: 0 })
    expect(parseEconomy('key,value\ncoins_per_premium,100\n')).toMatchObject({ dailyXp: 0, dailyCoins: 0, dailyAdCoins: 0 })
    expect(() => parseEconomy('key,value\ncoins_per_premium,100\ndaily_coins,-1\n')).toThrow()
  })

  it('Reward Freedom (owner request, 24 December 2026): the video extra too, without the video', () => {
    const start = { ...newGame(), account: { packs: ['reward-freedom' as const] } }
    const claimed = claimDailyReward(start, T0, R)
    if (!claimed.ok) throw new Error(claimed.error)
    expect(claimed.reward).toEqual({ xp: 10, coins: 20, freedom: { coins: 10, xp: 10 } })
    expect(claimed.state.coins).toBe(start.coins + 30)
    expect(claimed.state.athlete.xp).toBe(start.athlete.xp + 20)
    expect(claimed.state.daily).toEqual({ day: '2026-01-01', ad: true })
    expect(dailyAdDue(claimed.state, T0, R)).toBe(false)
  })

  it('gives XP and coins once per real (UTC) day', () => {
    const start = newGame()
    expect(dailyRewardDue(start, T0, R)).toBe(true)
    const claimed = claimDailyReward(start, T0, R)
    if (!claimed.ok) throw new Error(claimed.error)
    expect(claimed.reward).toEqual({ xp: 10, coins: 20 })
    expect(claimed.state.coins).toBe(start.coins + 20)
    expect(claimed.state.athlete.xp).toBe(start.athlete.xp + 10)
    expect(claimed.state.daily).toEqual({ day: '2026-01-01' })
    expect(dailyRewardDue(claimed.state, T0 + 3_600_000, R)).toBe(false)
    expect(claimDailyReward(claimed.state, T0 + 3_600_000, R)).toEqual({ ok: false, error: 'already-claimed' })
    // The next UTC day: due again.
    expect(dailyRewardDue(claimed.state, T0 + DAY, R)).toBe(true)
    expect(claimDailyReward(start, T0, { xp: 0, coins: 0, adCoins: 0, adXp: 0 })).toEqual({ ok: false, error: 'daily-off' })
  })

  it('adds the ad coins once, after the day was claimed, and only once the ad has lasted', () => {
    const fresh = newGame()
    expect(startAd(fresh, AD, T0, WEAR, { daily: true }, AD_RULES, R)).toEqual({ ok: false, error: 'no-bonus' })
    const claimed = claimDailyReward(fresh, T0, R)
    if (!claimed.ok) throw new Error(claimed.error)
    expect(dailyAdDue(claimed.state, T0, R)).toBe(true)
    const started = startAd(claimed.state, AD, T0, WEAR, { daily: true }, AD_RULES, R)
    if (!started.ok) throw new Error(started.error)
    expect(claimAd(started.state, AD, T0 + 1000, WEAR, AD_RULES, R)).toEqual({ ok: false, error: 'ad-not-completed' })
    const watched = claimAd(started.state, AD, T0 + AD_MIN_SECONDS * 1000, WEAR, AD_RULES, R)
    if (!watched.ok) throw new Error(watched.error)
    expect(watched.outcome).toEqual({ granted: true, coins: 10, xp: 10 })
    // In all for the day: 30 coins and 20 XP (owner's values).
    expect(watched.state.coins).toBe(fresh.coins + 30)
    expect(watched.state.athlete.xp).toBe(fresh.athlete.xp + 20)
    expect(watched.state.daily).toEqual({ day: '2026-01-01', ad: true })
    expect(watched.state.ads?.pending).toBeUndefined()
    expect(dailyAdDue(watched.state, T0, R)).toBe(false)
    expect(startAd(watched.state, AD, T0, WEAR, { daily: true }, AD_RULES, R)).toEqual({ ok: false, error: 'no-bonus' })
    // Never counted with the shoes ad's daily limit.
    expect(watched.state.ads?.rewarded ?? 0).toBe(0)
    expect(AD_RULES.perDay).toBe(2)
  })

  it('is kept in saves; bad values are dropped', () => {
    const claimed = claimDailyReward(newGame(), T0, R)
    if (!claimed.ok) throw new Error(claimed.error)
    const loaded = parseSave(serializeSave({ ...claimed.state, daily: { day: '2026-01-01', ad: true } }), T0)
    expect(loaded.status === 'loaded' && loaded.state.daily).toEqual({ day: '2026-01-01', ad: true })
    const bad = parseSave(serializeSave({ ...newGame(), daily: { day: 'today' } as never }), T0)
    expect(bad.status === 'loaded' && 'daily' in bad.state).toBe(false)
  })
})
