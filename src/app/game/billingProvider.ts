import { Capacitor, registerPlugin } from '@capacitor/core'
import { AppUpdate } from '../appUpdate'

/**
 * Google Play purchases (owner request, 24 December 2026): the packs, in the Play Store app only
 * (the owner: none on the web for now). The native side is BillingPlugin.java, from shell 11.
 */
export const BILLING_SHELL = 11

export interface NativePurchase {
  productId: string
  purchaseToken: string
  /** Waiting for payment (e.g. cash): given once Google says it is paid. */
  pending: boolean
  acknowledged: boolean
}

export interface BillingApi {
  products(options: { productIds: string[] }): Promise<{ products: { productId: string; price: string }[] }>
  buy(options: { productId: string; accountTag: string }): Promise<NativePurchase>
  owned(): Promise<{ purchases: NativePurchase[] }>
}

export const Billing = registerPlugin<BillingApi>('Billing')

/** Whether this app can buy packs: the Play Store app, shell 11 or later. */
export async function billingAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('Billing')) return false
  try {
    const info = await AppUpdate.info()
    return info.store === 'play' && info.shell >= BILLING_SHELL
  } catch {
    return false
  }
}

/** Why a purchase did not go through: the player closed it, or Google Play could not sell it. */
export function purchaseError(error: unknown): 'cancelled' | 'owned' | 'unavailable' {
  const code = (error as { code?: string } | null)?.code
  return code === 'cancelled' ? 'cancelled' : code === 'owned' ? 'owned' : 'unavailable'
}
