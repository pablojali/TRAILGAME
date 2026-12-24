import { getEquipmentItem } from '../domain/equipment/items'
import { durabilityPct, WEAR, wearOn, wearStatus, type WearConfig } from '../domain/equipment/wear'
import { AD_REWARD_COINS, AD_REWARDS_PER_DAY, RACE_AD_BONUS_PCT } from '../domain/economy/premium'
import { applyAchievementRewards } from './achievements'
import type { FinishedRaceEntry, GameState } from './gameState'
import { cheapestShoesPrice, usedOf } from './wear'
import { claimDailyAd, dailyAdDue, DAILY_RULES, type DailyRules } from './dailyReward'

/**
 * Rewarded ad for coins (brief B-6d, owner decision D11 of 22 November 2026). A runner who cannot
 * race (no pair above 0 %) and cannot afford the cheapest shoes can watch an ad for coins
 * (economy.csv ad_reward_coins), at most ad_rewards_per_day coin-granting ads per real UTC day; more
 * ads can be watched but give nothing. Everything is decided by the server: it starts the ad (an id
 * kept in the career) and only rewards a claim for that id once the ad's minimum length has passed.
 *
 * The simulated provider (src/app/game/ads.ts) stands in for the real network. With the real network
 * (AdMob, D3) the claim must also be verified server-side with the network's own completion callback
 * (server-side verification): an id and a time alone can be forged by a client that skips the ad.
 */

/** Seconds a (simulated) rewarded ad lasts; a claim before then is refused. */
export const AD_MIN_SECONDS = 5

export interface AdRules {
  coins: number
  perDay: number
  /** Race bonus (owner request, 16 December 2026): percent of a race's coins and XP an ad adds; 0 = off. */
  raceBonusPct: number
}

export const AD_RULES: AdRules = { coins: AD_REWARD_COINS, perDay: AD_REWARDS_PER_DAY, raceBonusPct: RACE_AD_BONUS_PCT }

/** Hours after the finish during which a race's ad bonus can still be claimed. */
export const RACE_AD_BONUS_HOURS = 24

/**
 * The race bonus an ad can still add to a finished NPC race (owner request, 16 December 2026): the
 * percent of its coins and XP (economy.csv race_ad_bonus_pct), once per race, within a day of the
 * finish. Null: no bonus (a Major, already taken, too late, off, or nothing to add).
 */
export function raceAdBonus(state: GameState, entryId: string, now: number, rules: AdRules = AD_RULES): { coins: number; xp: number } | null {
  if (rules.raceBonusPct <= 0) return null
  const entry = state.raceEntries.find((e): e is FinishedRaceEntry => e.id === entryId && e.status === 'finished')
  if (!entry || entry.major || entry.result.adBonus) return null
  const finishedAt = entry.result.rankingAt ?? entry.result.startedAt
  if (now - finishedAt > RACE_AD_BONUS_HOURS * 3600 * 1000) return null
  const coins = Math.floor((entry.result.coinsAwarded * rules.raceBonusPct) / 100)
  const xp = Math.floor((entry.result.xpAwarded * rules.raceBonusPct) / 100)
  return coins > 0 || xp > 0 ? { coins, xp } : null
}

/** The real (UTC) day of a server time, e.g. "2026-11-22". */
export function adDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10)
}

/** True when the runner owns shoes that can start a race: above 0 %, or shoes that never wear. */
export function canRaceWithOwnedShoes(state: GameState, config: WearConfig = WEAR): boolean {
  return state.ownedEquipment.some((id) => {
    if (getEquipmentItem(id)?.slot !== 'shoes') return false
    const status = wearStatus(id, usedOf(state, id), config)
    return status === null || durabilityPct(usedOf(state, id)) > 0
  })
}

/** Whether the ad offer applies: wear on, no pair that can race, and too few coins for the cheapest pair. */
export function isStuckWithoutShoes(state: GameState, config: WearConfig = WEAR): boolean {
  return wearOn(config) && !canRaceWithOwnedShoes(state, config) && state.coins < cheapestShoesPrice()
}

/** Coin-granting ads already given on the UTC day of `now`. */
export function adRewardsToday(state: GameState, now: number): number {
  return state.ads?.day === adDay(now) ? (state.ads.rewarded ?? 0) : 0
}

/** Coin-granting ads left on the UTC day of `now` (the screen says when an ad will give nothing). */
export function adRewardsLeft(state: GameState, now: number, rules: AdRules = AD_RULES): number {
  return Math.max(0, rules.perDay - adRewardsToday(state, now))
}

export type AdError =
  /** Wear is off: there are no rewarded ads. */
  | 'ads-off'
  /** The claim is for no ad this server started (a forged or repeated claim). */
  | 'no-ad'
  /** The ad has not lasted its minimum length yet. */
  | 'ad-not-completed'
  /** A race bonus for a race that has none to give (a Major, already taken, too late). */
  | 'no-bonus'

/** What an ad is for, besides the coin ad of a runner stuck without shoes. */
export type AdTarget = { raceEntryId: string } | { daily: true }

/**
 * Starts an ad: the server keeps its id and when it started. For a race (`raceEntryId`), the ad is
 * for that race's bonus (any time it has one); for the daily reward, the coins it adds (owner
 * request, 23 December 2026); otherwise it is the coin ad of a runner stuck without shoes.
 */
export function startAd(
  state: GameState,
  adId: string,
  now: number,
  config: WearConfig = WEAR,
  target?: AdTarget,
  rules: AdRules = AD_RULES,
  daily: DailyRules = DAILY_RULES,
): { ok: true; state: GameState } | { ok: false; error: AdError } {
  if (target && 'daily' in target) {
    if (!dailyAdDue(state, now, daily)) return { ok: false, error: 'no-bonus' }
    return { ok: true, state: { ...state, ads: { ...state.ads, pending: { id: adId, startedAt: now, daily: true } } } }
  }
  const raceEntryId = target?.raceEntryId
  if (raceEntryId !== undefined) {
    if (!raceAdBonus(state, raceEntryId, now, rules)) return { ok: false, error: 'no-bonus' }
    return { ok: true, state: { ...state, ads: { ...state.ads, pending: { id: adId, startedAt: now, raceEntryId } } } }
  }
  if (!wearOn(config)) return { ok: false, error: 'ads-off' }
  return { ok: true, state: { ...state, ads: { ...state.ads, pending: { id: adId, startedAt: now } } } }
}

export type AdOutcome =
  | { granted: true; coins: number; xp?: number }
  | { granted: false; reason: 'daily-limit' | 'not-eligible' }

/**
 * Claims the reward of a completed ad. The ad is used up whatever the outcome. Coins only when the
 * runner is stuck without shoes and under today's limit.
 */
export function claimAd(
  state: GameState,
  adId: string,
  now: number,
  config: WearConfig = WEAR,
  rules: AdRules = AD_RULES,
  daily: DailyRules = DAILY_RULES,
): { ok: true; state: GameState; outcome: AdOutcome } | { ok: false; error: AdError } {
  const pending = state.ads?.pending
  if (pending?.raceEntryId !== undefined && pending.id === adId) return claimRaceBonus(state, pending, now, rules)
  if (pending?.daily && pending.id === adId) {
    if (now - pending.startedAt < AD_MIN_SECONDS * 1000) return { ok: false, error: 'ad-not-completed' }
    const ads = { ...state.ads }
    delete ads.pending
    const used: GameState = { ...state, ads }
    // Measured when the ad started, so an ad started just before midnight UTC still counts.
    const added = claimDailyAd(used, pending.startedAt, daily)
    if (!added) return { ok: true, state: used, outcome: { granted: false, reason: 'not-eligible' } }
    return { ok: true, state: added.state, outcome: { granted: true, coins: added.coins, xp: added.xp } }
  }
  if (!wearOn(config)) return { ok: false, error: 'ads-off' }
  if (!pending || pending.id !== adId) return { ok: false, error: 'no-ad' }
  if (now - pending.startedAt < AD_MIN_SECONDS * 1000) return { ok: false, error: 'ad-not-completed' }
  const day = adDay(now)
  const today = adRewardsToday(state, now)
  const used: GameState = { ...state, ads: { day, rewarded: today } }
  if (!isStuckWithoutShoes(state, config)) return { ok: true, state: used, outcome: { granted: false, reason: 'not-eligible' } }
  if (today >= rules.perDay) return { ok: true, state: used, outcome: { granted: false, reason: 'daily-limit' } }
  return {
    ok: true,
    state: { ...used, coins: state.coins + rules.coins, ads: { day, rewarded: today + 1 } },
    outcome: { granted: true, coins: rules.coins },
  }
}

/**
 * Reward Freedom (owner request, 24 December 2026): a player with the pack (or Trail Supporter, which
 * includes it) gets the ad bonuses without watching the ads.
 */
export function hasRewardFreedom(state: GameState): boolean {
  const packs = state.account?.packs ?? []
  return packs.includes('reward-freedom') || packs.includes('trail-supporter')
}

/**
 * A finished NPC race's bonus given at once, without an ad, to a player with Reward Freedom; the
 * career unchanged otherwise (no pack, a Major, already given, or nothing to add).
 */
export function withFreedomRaceBonus(state: GameState, entryId: string, now: number, rules: AdRules = AD_RULES): GameState {
  if (!hasRewardFreedom(state)) return state
  const bonus = raceAdBonus(state, entryId, now, rules)
  return bonus ? addRaceBonus(state, entryId, { ...bonus, freedom: true }) : state
}

function addRaceBonus(state: GameState, entryId: string, bonus: { coins: number; xp: number; freedom?: true }): GameState {
  return applyAchievementRewards({
    ...state,
    coins: state.coins + bonus.coins,
    athlete: { ...state.athlete, xp: state.athlete.xp + bonus.xp },
    raceEntries: state.raceEntries.map((e) => (e.id === entryId && e.status === 'finished' ? { ...e, result: { ...e.result, adBonus: bonus } } : e)),
  }).state
}

/** Adds a race's ad bonus: its coins and XP, kept on the result so it is given once. */
function claimRaceBonus(
  state: GameState,
  pending: { id: string; startedAt: number; raceEntryId?: string },
  now: number,
  rules: AdRules,
): { ok: true; state: GameState; outcome: AdOutcome } | { ok: false; error: AdError } {
  if (now - pending.startedAt < AD_MIN_SECONDS * 1000) return { ok: false, error: 'ad-not-completed' }
  const entryId = pending.raceEntryId!
  const ads = { ...state.ads }
  delete ads.pending
  const used: GameState = { ...state, ads }
  // Measured when the ad started, so a race finished just under a day ago is not lost while it plays.
  const bonus = raceAdBonus(state, entryId, pending.startedAt, rules)
  if (!bonus) return { ok: true, state: used, outcome: { granted: false, reason: 'not-eligible' } }
  return { ok: true, state: addRaceBonus(used, entryId, bonus), outcome: { granted: true, coins: bonus.coins, xp: bonus.xp } }
}
