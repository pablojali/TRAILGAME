import { csvInt, csvNumber, parseCsv } from '../../data/csv'
import economyCsv from '../../data/economy.csv?raw'

/**
 * Premium Coins (owner decision, 16 November 2026): a second currency for Base Camp pieces. For
 * now they only come from exchanging coins, one way, at the table's rate; buying them with real
 * money comes later.
 */
export interface Economy {
  coinsPerPremium: number
  wearSpeed: number
  /** Rewarded ads (owner decision D11): the coins one gives, and how many give coins per real day. */
  adRewardCoins: number
  adRewardsPerDay: number
  /** Race ad bonus (owner request, 16 December 2026): percent of a race's coins and XP; 0 = off. */
  raceAdBonusPct: number
  /**
   * Daily reward (owner request, 23 December 2026): the XP and coins for opening the game on a real
   * (UTC) day, and the coins a rewarded ad adds to it. 0 = none.
   */
  dailyXp: number
  dailyCoins: number
  dailyAdCoins: number
  dailyAdXp: number
  /** Trail Supporter (owner decision, 24 December 2026): the Premium Coins the pack gives, once. */
  supporterPremiumCoins: number
}

export function parseEconomy(text: string): Economy {
  const values = new Map(parseCsv(text).map((row) => [row.key, row.value]))
  const coinsPerPremium = csvInt(values.get('coins_per_premium'), 'economy.csv coins_per_premium')
  if (coinsPerPremium < 1) throw new Error('economy.csv: coins_per_premium must be 1 or more')
  // Equipment wear (owner decision, 22 November 2026): missing = 0, wear off.
  const wearSpeed = csvNumber(values.get('wear_speed'), 'economy.csv wear_speed', 0)
  if (!(wearSpeed >= 0)) throw new Error('economy.csv: wear_speed must be 0 or more')
  // Rewarded ads (owner decision D11, 22 November 2026): missing = 20 coins, 2 a day.
  const adRewardCoins = values.has('ad_reward_coins') ? csvInt(values.get('ad_reward_coins'), 'economy.csv ad_reward_coins') : 20
  const adRewardsPerDay = values.has('ad_rewards_per_day') ? csvInt(values.get('ad_rewards_per_day'), 'economy.csv ad_rewards_per_day') : 2
  if (adRewardCoins < 0 || adRewardsPerDay < 0) throw new Error('economy.csv: ad_reward_coins and ad_rewards_per_day must be 0 or more')
  // Race ad bonus (owner request, 16 December 2026): missing = 0, off.
  const raceAdBonusPct = values.has('race_ad_bonus_pct') ? csvInt(values.get('race_ad_bonus_pct'), 'economy.csv race_ad_bonus_pct') : 0
  if (raceAdBonusPct < 0) throw new Error('economy.csv: race_ad_bonus_pct must be 0 or more')
  // Daily reward (owner request, 23 December 2026): missing = 0, none.
  const daily = (key: string) => (values.has(key) ? csvInt(values.get(key), `economy.csv ${key}`) : 0)
  const dailyXp = daily('daily_xp')
  const dailyCoins = daily('daily_coins')
  const dailyAdCoins = daily('daily_ad_coins')
  const dailyAdXp = daily('daily_ad_xp')
  if (dailyXp < 0 || dailyCoins < 0 || dailyAdCoins < 0 || dailyAdXp < 0) {
    throw new Error('economy.csv: daily_xp, daily_coins, daily_ad_coins and daily_ad_xp must be 0 or more')
  }
  // Trail Supporter (owner decision, 24 December 2026): missing = 0, none.
  const supporterPremiumCoins = daily('supporter_premium_coins')
  if (supporterPremiumCoins < 0) throw new Error('economy.csv: supporter_premium_coins must be 0 or more')
  return { coinsPerPremium, wearSpeed, adRewardCoins, adRewardsPerDay, raceAdBonusPct, dailyXp, dailyCoins, dailyAdCoins, dailyAdXp, supporterPremiumCoins }
}

const ECONOMY = parseEconomy(economyCsv)
export const COINS_PER_PREMIUM = ECONOMY.coinsPerPremium
/** Multiplies the wear of every item with a life (equipment.csv life_km); 0 = wear off. */
export const WEAR_SPEED = ECONOMY.wearSpeed

/** Coins a rewarded ad gives (economy.csv ad_reward_coins). */
export const AD_REWARD_COINS = ECONOMY.adRewardCoins
/** Most coin-granting rewarded ads per real (UTC) day (economy.csv ad_rewards_per_day). */
export const AD_REWARDS_PER_DAY = ECONOMY.adRewardsPerDay

/** Percent of a race's coins and XP a rewarded ad adds after an NPC race (economy.csv race_ad_bonus_pct). */
export const RACE_AD_BONUS_PCT = ECONOMY.raceAdBonusPct

/** Daily reward (economy.csv daily_xp, daily_coins, daily_ad_coins). */
export const DAILY_REWARD = { xp: ECONOMY.dailyXp, coins: ECONOMY.dailyCoins, adCoins: ECONOMY.dailyAdCoins, adXp: ECONOMY.dailyAdXp }

/** Premium Coins the Trail Supporter pack gives, once (economy.csv supporter_premium_coins). */
export const SUPPORTER_PREMIUM_COINS = ECONOMY.supporterPremiumCoins

/** Most Premium Coins one exchange gives. */
export const MAX_EXCHANGE = 1000
