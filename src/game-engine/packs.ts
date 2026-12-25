import { SUPPORTER_PREMIUM_COINS } from '../domain/economy/premium'
import type { AccountPack, GameState } from './gameState'

/**
 * The packs sold in the Android app through Google Play (owner request, 24 December 2026), by their
 * Play Console product id (one-time products): Ads Freedom 1.99 €, Trail Supporter 4.99 € (owner,
 * 25 December 2026; the pack id `reward-freedom` is its first name, kept in saved careers).
 */
export const PLAY_PRODUCTS: Readonly<Record<AccountPack, string>> = {
  'reward-freedom': 'ads_freedom',
  'trail-supporter': 'trail_supporter',
}

/**
 * Premium Coin packs (owner request, 25 December 2026): consumable Google Play products, bought
 * again and again: 50 Premium Coins for 0.99 €, 100 for 1.50 €.
 */
export type CoinPack = 'coins-50' | 'coins-100'
export const COIN_PACKS: Readonly<Record<CoinPack, { product: string; premiumCoins: number }>> = {
  'coins-50': { product: 'premium_coins_50', premiumCoins: 50 },
  'coins-100': { product: 'premium_coins_100', premiumCoins: 100 },
}

/** Anything the shop sells: a pack (once) or Premium Coins (again and again). */
export type ShopItem = AccountPack | CoinPack
export const SHOP_ITEMS: readonly ShopItem[] = ['reward-freedom', 'trail-supporter', 'coins-50', 'coins-100']

/** The Play Console product id of a shop item. */
export function productOf(item: ShopItem): string {
  return item === 'coins-50' || item === 'coins-100' ? COIN_PACKS[item].product : PLAY_PRODUCTS[item]
}

/** The shop item a Play product id sells, or null. */
export function shopItemOfProduct(productId: string): ShopItem | null {
  return SHOP_ITEMS.find((item) => productOf(item) === productId) ?? null
}

/** The Premium Coins a Play product id sells (a coin pack), or null. */
export function coinsOfProduct(productId: string): number | null {
  const found = (Object.keys(COIN_PACKS) as CoinPack[]).find((pack) => COIN_PACKS[pack].product === productId)
  return found ? COIN_PACKS[found].premiumCoins : null
}

/** How many coin purchases a career remembers (enough: Google keeps an unconsumed one at most). */
const COIN_PURCHASES_KEPT = 50

/**
 * Gives a coin purchase's Premium Coins once: `tag` (purchaseTag) is kept in `coinPurchases`, so a
 * purchase sent again (a retry, the app checking its purchases) gives nothing more.
 */
export function withCoinPurchase(state: GameState, tag: string, premiumCoins: number): GameState {
  if (state.coinPurchases?.includes(tag)) return state
  return {
    ...state,
    premiumCoins: (state.premiumCoins ?? 0) + premiumCoins,
    coinPurchases: [...(state.coinPurchases ?? []), tag].slice(-COIN_PURCHASES_KEPT),
  }
}

/** A short tag of a purchase token (SHA-256, the first 32 hex digits), kept in the career. */
export async function purchaseTag(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32)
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
