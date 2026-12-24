import { SUPPORTER_PREMIUM_COINS } from '../domain/economy/premium'
import type { AccountPack, GameState } from './gameState'

/**
 * The packs sold in the Android app through Google Play (owner request, 24 December 2026), by their
 * Play Console product id (one-time products): Reward Freedom 1.99 €, Trail Supporter 5.99 €.
 */
export const PLAY_PRODUCTS: Readonly<Record<AccountPack, string>> = {
  'reward-freedom': 'reward_freedom',
  'trail-supporter': 'trail_supporter',
}

/** The pack a Play product id sells, or null. */
export function packOfProduct(productId: string): AccountPack | null {
  const found = (Object.keys(PLAY_PRODUCTS) as AccountPack[]).find((pack) => PLAY_PRODUCTS[pack] === productId)
  return found ?? null
}

/**
 * Gives a pack's one-time gift once the account has the pack: Trail Supporter's Premium Coins
 * (economy.csv supporter_premium_coins). Kept in `packGifts`, so it is given once whatever happens
 * (a retried purchase, the pack read again on every operation). The career unchanged otherwise.
 */
export function withPackGifts(state: GameState, premiumCoins = SUPPORTER_PREMIUM_COINS): GameState {
  const packs = state.account?.packs ?? []
  if (!packs.includes('trail-supporter') || state.packGifts?.includes('trail-supporter')) return state
  return {
    ...state,
    premiumCoins: (state.premiumCoins ?? 0) + premiumCoins,
    packGifts: [...(state.packGifts ?? []), 'trail-supporter'],
  }
}

/**
 * The tag the app sets on a Google Play purchase (obfuscatedAccountId) and the server checks: the
 * SHA-256 of the player's user id, hex (Google asks for no raw account ids).
 */
export async function accountTag(userId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(userId))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
