import { DAILY_REWARD } from '../domain/economy/premium'

import { adDay, hasRewardFreedom } from './adReward'
import { applyAchievementRewards } from './achievements'
import type { GameState } from './gameState'

/**
 * Daily reward (owner request, 23 December 2026): opening the game on a new real (UTC) day gives
 * XP and coins (economy.csv daily_xp, daily_coins), once per day. A rewarded ad then adds
 * daily_ad_coins and daily_ad_xp, also once per day (with the owner's values: 30 coins and 20 XP in all). The server decides both; the day is the server's clock.
 */
export interface DailyRules {
  xp: number
  coins: number
  adCoins: number
  adXp: number
}

export const DAILY_RULES: DailyRules = DAILY_REWARD

export type DailyError =
  /** Today's reward was already given. */
  | 'already-claimed'
  /** The table gives nothing. */
  | 'daily-off'

/** Whether today's reward can still be claimed. */
export function dailyRewardDue(state: GameState, now: number, rules: DailyRules = DAILY_RULES): boolean {
  return (rules.xp > 0 || rules.coins > 0) && state.daily?.day !== adDay(now)
}

/** Whether today's reward was claimed and its ad can still add coins. */
export function dailyAdDue(state: GameState, now: number, rules: DailyRules = DAILY_RULES): boolean {
  return (rules.adCoins > 0 || rules.adXp > 0) && state.daily?.day === adDay(now) && !state.daily.ad
}

/** Gives today's XP and coins (a level reached on the way counts, as for any XP). */
export function claimDailyReward(
  state: GameState,
  now: number,
  rules: DailyRules = DAILY_RULES,
): { ok: true; state: GameState; reward: { xp: number; coins: number; freedom?: { coins: number; xp: number } } } | { ok: false; error: DailyError } {
  if (rules.xp <= 0 && rules.coins <= 0) return { ok: false, error: 'daily-off' }
  if (!dailyRewardDue(state, now, rules)) return { ok: false, error: 'already-claimed' }
  const { state: rewarded } = applyAchievementRewards({
    ...state,
    coins: state.coins + rules.coins,
    athlete: { ...state.athlete, xp: state.athlete.xp + rules.xp },
    daily: { day: adDay(now) },
  })
  // Reward Freedom (owner request, 24 December 2026): the ad's extra too, without the ad.
  const freedom = hasRewardFreedom(rewarded) ? claimDailyAd(rewarded, now, rules) : null
  if (freedom) {
    return { ok: true, state: freedom.state, reward: { xp: rules.xp, coins: rules.coins, freedom: { coins: freedom.coins, xp: freedom.xp } } }
  }
  return { ok: true, state: rewarded, reward: { xp: rules.xp, coins: rules.coins } }
}

/** Adds the ad's coins and XP to today's reward and marks it watched. */
export function claimDailyAd(state: GameState, now: number, rules: DailyRules = DAILY_RULES): { state: GameState; coins: number; xp: number } | null {
  if (!dailyAdDue(state, now, rules)) return null
  const { state: rewarded } = applyAchievementRewards({
    ...state,
    coins: state.coins + rules.adCoins,
    athlete: { ...state.athlete, xp: state.athlete.xp + rules.adXp },
    daily: { day: state.daily!.day, ad: true },
  })
  return { state: rewarded, coins: rules.adCoins, xp: rules.adXp }
}
