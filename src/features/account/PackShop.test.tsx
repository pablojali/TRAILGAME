import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { BillingApi, NativePurchase } from '../../app/game/billingProvider'
import type { AccountPack, GameState } from '../../game-engine/gameState'
import { createLocalStorageGameRepository, SCHEMA_VERSION } from '../../repositories/gameRepository'
import type { CareerOpsCall } from '../../repositories/supabase/careerOpsClient'
import type { PlayerIdentity } from '../../repositories/supabase/playerIdentity'
import type { CareerOpsStore, CareerRecord } from '../../server/careerOps'
import { newGame, T0 } from '../../test/gameFixtures'

// Trail Supporter's Premium Coins on (owner decision, 24 December 2026), for this file only.
vi.doMock('../../data/economy.csv?raw', () => ({ default: 'key,value\ncoins_per_premium,100\nsupporter_premium_coins,100\n' }))
vi.resetModules()
const { handleCareerOp } = await import('../../server/careerOps')
const { accountTag } = await import('../../game-engine/packs')
const { GameProvider } = await import('../../app/game/GameProvider')
const { AccountStatusCard } = await import('./AccountStatusCard')

/** The app in the Play Store: the real server over an in-memory database, and a fake Google Play. */
function world(initial: GameState = newGame(), registered = true) {
  let record: CareerRecord = { version: 1, schemaVersion: SCHEMA_VERSION, state: JSON.parse(JSON.stringify(initial)) }
  const packs = new Set<AccountPack>()
  const google = new Map<string, NativePurchase>()
  const acknowledged: string[] = []
  const consumed: string[] = []
  const store: CareerOpsStore = {
    load: async () => structuredClone(record),
    operation: async () => null,
    account: async () => ({ ...(packs.size ? { packs: [...packs].sort() } : {}), ...(registered ? { registered: true as const } : {}) }),
    async recordPurchase({ pack }) {
      if (packs.has(pack)) return 'mine'
      packs.add(pack)
      return 'recorded'
    },
    recordCoinPurchase: async () => 'recorded',
    async commit({ baseVersion, state }) {
      if (baseVersion !== record.version) return { status: 'conflict', version: record.version, response: null }
      record = { version: record.version + 1, schemaVersion: SCHEMA_VERSION, state: JSON.parse(JSON.stringify(state)) }
      return { status: 'saved', version: record.version, response: {} }
    },
  }
  const ops: CareerOpsCall = async (request) =>
    (
      await handleCareerOp('t', JSON.parse(JSON.stringify(request)), {
        store,
        authenticate: async () => 'ana',
        now: () => T0 + 1000,
        play: {
          purchase: async (_product, token) => {
            const bought = google.get(token)
            return bought ? { purchaseState: bought.pending ? 2 : 0, acknowledgementState: bought.acknowledged ? 1 : 0, obfuscatedExternalAccountId: await accountTag('ana') } : null
          },
          acknowledge: async (_product, token) => {
            acknowledged.push(token)
            google.set(token, { ...google.get(token)!, acknowledged: true })
          },
          consume: async (_product, token) => {
            consumed.push(token)
            google.delete(token)
          },
        },
      })
    ).body
  const billing: BillingApi = {
    products: async () => ({
      products: [
        { productId: 'ads_freedom', price: '1,99 €' },
        { productId: 'trail_supporter', price: '4,99 €' },
        { productId: 'premium_coins_50', price: '0,99 €' },
        { productId: 'premium_coins_100', price: '1,50 €' },
      ],
    }),
    async buy({ productId, accountTag: tag }) {
      expect(tag).toBe(await accountTag('ana'))
      const purchase = { productId, purchaseToken: `token-${productId}-${google.size}`, pending: false, acknowledged: false }
      google.set(purchase.purchaseToken, purchase)
      return purchase
    },
    owned: async () => ({ purchases: [...google.values()] }),
  }
  const identity: PlayerIdentity = { start: async () => 'ana', status: () => 'signed-in', stop: () => undefined }
  return { ops, billing, identity, google, acknowledged, consumed, server: () => record.state as GameState }
}

function renderShop(w: ReturnType<typeof world>, billing: BillingApi | null = w.billing, state: GameState = { ...newGame(), account: { registered: true } }) {
  localStorage.setItem('trailgame.save', JSON.stringify({ schemaVersion: SCHEMA_VERSION, savedAt: new Date(0).toISOString(), state }))
  render(
    <GameProvider repository={createLocalStorageGameRepository(localStorage, () => T0)} clock={() => T0} identity={w.identity} cloud={null} ops={w.ops} billing={billing}>
      <AccountStatusCard />
    </GameProvider>,
  )
}

describe('the packs (owner request, 24 December 2026)', () => {
  it('sells Trail Supporter through Google Play: the badge, Ads Freedom included, 100 Premium Coins', async () => {
    const user = userEvent.setup()
    const w = world()
    renderShop(w)
    const buy = await screen.findByRole('button', { name: 'Buy 4,99 €' })
    expect(screen.getByRole('button', { name: 'Buy 1,99 €' })).toBeInTheDocument()
    await user.click(buy)
    await waitFor(() => expect(screen.getByText('Thank you! Your pack is active.')).toBeInTheDocument())
    expect(w.server().account).toEqual({ packs: ['trail-supporter'], registered: true })
    expect(w.server().premiumCoins).toBe(100)
    expect(w.acknowledged).toEqual(['token-trail_supporter-0'])
    expect(screen.getByText('Bought ✓')).toBeInTheDocument()
    expect(screen.getByText('Included in Trail Supporter ✓')).toBeInTheDocument()
    expect(screen.getByText('Trail Supporter', { selector: 'span' })).toBeInTheDocument()
  })

  it('gives a purchase not given yet when the game opens (the app closed mid-purchase)', async () => {
    const w = world()
    w.google.set('token-paid', { productId: 'ads_freedom', purchaseToken: 'token-paid', pending: false, acknowledged: false })
    w.google.set('token-pending', { productId: 'trail_supporter', purchaseToken: 'token-pending', pending: true, acknowledged: false })
    renderShop(w)
    await waitFor(() => expect(w.server().account).toEqual({ packs: ['reward-freedom'], registered: true }))
    // The pending payment is given once Google says it is paid, not before.
    expect(w.acknowledged).toEqual(['token-paid'])
  })

  it('sells Premium Coins again and again (owner request, 25 December 2026)', async () => {
    const user = userEvent.setup()
    const w = world()
    renderShop(w)
    await user.click(await screen.findByRole('button', { name: 'Buy 0,99 €' }))
    await waitFor(() => expect(screen.getByText('Thank you! Your Premium Coins are in.')).toBeInTheDocument())
    expect(w.server().premiumCoins).toBe(50)
    await user.click(screen.getByRole('button', { name: 'Buy 1,50 €' }))
    await waitFor(() => expect(w.server().premiumCoins).toBe(150))
    expect(w.consumed).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Buy 0,99 €' })).toBeInTheDocument()
  })

  it('asks a guest to sign in before buying (owner, 24 December 2026)', async () => {
    const w = world(newGame(), false)
    renderShop(w, w.billing, newGame())
    expect(await screen.findByText(/^Sign in with Play Games or an email/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Buy/ })).toBeNull()
  })

  it('shows no packs outside the Play Store app (the web)', async () => {
    const w = world()
    renderShop(w, null)
    await screen.findByText('Regular player')
    expect(screen.queryByText('Packs')).toBeNull()
  })
})
