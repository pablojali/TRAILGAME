import { describe, expect, it, vi } from 'vitest'
import type { AccountPack, GameState } from '../game-engine/gameState'
import { SCHEMA_VERSION } from '../repositories/gameRepository'
import { newGame, T0 } from '../test/gameFixtures'
import type { CareerOpsStore, CareerRecord } from './careerOps'
import { accountTag, createPlayVerifier, type PlayPurchase, type PlayVerifier } from './googlePlay'

// Google Play packs (owner request, 24 December 2026). Trail Supporter gives 100 Premium Coins once.
vi.doMock('../data/economy.csv?raw', () => ({ default: 'key,value\ncoins_per_premium,100\nsupporter_premium_coins,100\n' }))
vi.resetModules()
const { handleCareerOp } = await import('./careerOps')

const NOW = T0 + 3_600_000
const op = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

/** A player 'ana' with a career, a profile with packs, and purchases recorded by token. */
function world(state: GameState = newGame(), registered = true) {
  let record: CareerRecord = { version: 1, schemaVersion: SCHEMA_VERSION, state: JSON.parse(JSON.stringify(state)) }
  const packs = new Set<AccountPack>()
  const owners = new Map<string, string>()
  const coinTokens = new Map<string, string>()
  const store: CareerOpsStore = {
    load: async () => structuredClone(record),
    operation: async () => null,
    account: async () => ({ ...(packs.size ? { packs: [...packs] } : {}), ...(registered ? { registered: true as const } : {}) }),
    async recordPurchase({ userId, pack, token }) {
      const owner = owners.get(token)
      if (owner && owner !== userId) return 'other'
      owners.set(token, userId)
      if (packs.has(pack)) return 'mine'
      packs.add(pack)
      return 'recorded'
    },
    async recordCoinPurchase({ userId, token }) {
      const owner = coinTokens.get(token)
      if (owner && owner !== userId) return 'other'
      coinTokens.set(token, userId)
      return 'recorded'
    },
    async commit({ state: next }) {
      record = { version: record.version + 1, schemaVersion: SCHEMA_VERSION, state: JSON.parse(JSON.stringify(next)) }
      return { status: 'saved', version: record.version, response: {} }
    },
  }
  return { store, packs, owners, coinTokens, state: () => record.state as GameState }
}

async function google(over: Partial<PlayPurchase> = {}, user = 'ana') {
  const acknowledged: string[] = []
  const consumed: string[] = []
  const play: PlayVerifier = {
    purchase: async (_product, token) => (token === 'unknown-token' ? null : { purchaseState: 0, acknowledgementState: 0, obfuscatedExternalAccountId: await accountTag(user), orderId: 'GPA.1', ...over }),
    acknowledge: async (_product, token) => void acknowledged.push(token),
    consume: async (_product, token) => void consumed.push(token),
  }
  return { play, acknowledged, consumed }
}

const buy = (n: number, productId = 'trail_supporter', purchaseToken = 'token-0001') => ({ action: 'purchase', operationId: op(n), baseVersion: 1, productId, purchaseToken })
const deps = (store: CareerOpsStore, play?: PlayVerifier, user = 'ana') => ({ store, play, authenticate: async () => user, now: () => NOW })

describe('Google Play packs on the server', () => {
  it('gives Trail Supporter: the pack, 100 Premium Coins once, and acknowledges it', async () => {
    const w = world()
    const { play, acknowledged } = await google()
    const response = await handleCareerOp('t', buy(1), deps(w.store, play))
    expect(response.body).toMatchObject({ ok: true, result: { pack: 'trail-supporter' } })
    expect(w.state().account).toEqual({ packs: ['trail-supporter'], registered: true })
    expect(w.state().premiumCoins).toBe(100)
    expect(acknowledged).toEqual(['token-0001'])
    // The app checking its purchases again: nothing more.
    await handleCareerOp('t', buy(2), deps(w.store, play))
    await handleCareerOp('t', { action: 'claim', operationId: op(3), baseVersion: 2 }, deps(w.store, play))
    expect(w.state().premiumCoins).toBe(100)
    expect(w.state().packGifts).toEqual(['trail-supporter'])
  })

  it('gives Ads Freedom without Premium Coins, and does not acknowledge twice', async () => {
    const w = world()
    const { play, acknowledged } = await google({ acknowledgementState: 1 })
    expect((await handleCareerOp('t', buy(4, 'ads_freedom'), deps(w.store, play))).body).toMatchObject({ ok: true, result: { pack: 'reward-freedom' } })
    expect(w.state().account).toEqual({ packs: ['reward-freedom'], registered: true })
    expect(w.state().premiumCoins).toBeUndefined()
    expect(acknowledged).toEqual([])
  })

  it('refuses what Google does not confirm, another player\'s purchase, and unknown products', async () => {
    const w = world()
    const refused = async (body: object, play?: PlayVerifier) => (await handleCareerOp('t', body, deps(w.store, play))).body
    expect(await refused(buy(5), undefined)).toMatchObject({ ok: false, error: 'purchases-off' })
    expect(await refused(buy(6, 'trail_supporter', 'unknown-token'), (await google()).play)).toMatchObject({ ok: false, error: 'purchase-unknown' })
    expect(await refused(buy(7), (await google({ purchaseState: 2 })).play)).toMatchObject({ ok: false, error: 'purchase-pending' })
    expect(await refused(buy(8), (await google({ purchaseState: 1 })).play)).toMatchObject({ ok: false, error: 'purchase-cancelled' })
    // Bought by another player (the tag the app set is theirs).
    expect(await refused(buy(9), (await google({}, 'bo')).play)).toMatchObject({ ok: false, error: 'purchase-other-account' })
    expect(await refused(buy(10, 'gold_pack'), (await google()).play)).toMatchObject({ ok: false, error: 'bad-request' })
    expect(w.packs.size).toBe(0)
    expect(w.state().premiumCoins).toBeUndefined()
  })

  it('sells Premium Coins again and again (owner request, 25 December 2026): each purchase gives its coins once, then is consumed', async () => {
    const w = world()
    const { play, consumed, acknowledged } = await google()
    const body = (await handleCareerOp('t', buy(20, 'premium_coins_50', 'coin-token-1'), deps(w.store, play))).body
    expect(body).toMatchObject({ ok: true, result: { pack: null, premiumCoins: 50 } })
    expect(w.state().premiumCoins).toBe(50)
    expect(w.state().account?.packs).toBeUndefined()
    expect(consumed).toEqual(['coin-token-1'])
    expect(acknowledged).toEqual([])
    // The same purchase sent again (another operation): no more coins.
    await handleCareerOp('t', buy(21, 'premium_coins_50', 'coin-token-1'), deps(w.store, play))
    expect(w.state().premiumCoins).toBe(50)
    // A new purchase of the bigger pack.
    await handleCareerOp('t', buy(22, 'premium_coins_100', 'coin-token-2'), deps(w.store, play))
    expect(w.state().premiumCoins).toBe(150)
    expect(w.state().coinPurchases).toHaveLength(2)
    // Another account cannot use the token.
    const bo = await google({}, 'bo')
    expect((await handleCareerOp('t', buy(23, 'premium_coins_100', 'coin-token-2'), deps(w.store, bo.play, 'bo'))).body).toMatchObject({ ok: false, error: 'purchase-other-account' })
    expect(w.state().premiumCoins).toBe(150)
    expect(w.coinTokens.get('coin-token-2')).toBe('ana')
  })

  it('refuses a guest (owner, 24 December 2026): only a registered account buys', async () => {
    const w = world(newGame(), false)
    const { play } = await google()
    expect((await handleCareerOp('t', buy(12), deps(w.store, play))).body).toMatchObject({ ok: false, error: 'purchase-needs-account' })
    expect(w.packs.size).toBe(0)
  })

  it('refuses a token already recorded for another account', async () => {
    const w = world()
    w.owners.set('token-0001', 'bo')
    const { play } = await google()
    expect((await handleCareerOp('t', buy(11), deps(w.store, play))).body).toMatchObject({ ok: false, error: 'purchase-other-account' })
    expect(w.packs.size).toBe(0)
  })
})

describe('the Google Play verifier', () => {
  it('signs in as the service account and reads and acknowledges a purchase', async () => {
    const keys = (await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair
    const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keys.privateKey))
    const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der))}\n-----END PRIVATE KEY-----\n`
    const calls: { url: string; init?: RequestInit }[] = []
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      if (url === 'https://oauth2.googleapis.com/token') {
        const jwt = new URLSearchParams(String(init?.body)).get('assertion')!
        const [header, claims, signature] = jwt.split('.')
        const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
        const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', keys.publicKey, bytes(signature!), new TextEncoder().encode(`${header}.${claims}`))
        const body = JSON.parse(new TextDecoder().decode(bytes(claims!)))
        return new Response(JSON.stringify(valid && body.iss === 'play@example.iam' ? { access_token: 'AT', expires_in: 3600 } : {}), { status: valid ? 200 : 401 })
      }
      if (url.endsWith(':acknowledge')) return new Response('{}')
      if (url.includes('/tokens/missing')) return new Response('{}', { status: 404 })
      return new Response(JSON.stringify({ purchaseState: 0, acknowledgementState: 0, orderId: 'GPA.1' }))
    }) as typeof fetch
    const verifier = createPlayVerifier({ client_email: 'play@example.iam', private_key: pem }, 'com.trailmanager.game', fetcher, () => NOW)
    expect(await verifier.purchase('trail_supporter', 'abc')).toMatchObject({ purchaseState: 0, orderId: 'GPA.1' })
    expect(await verifier.purchase('trail_supporter', 'missing')).toBeNull()
    await verifier.acknowledge('trail_supporter', 'abc')
    const google = calls.filter((c) => c.url.startsWith('https://androidpublisher.googleapis.com/'))
    expect(google.map((c) => c.url)).toEqual([
      'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.trailmanager.game/purchases/products/trail_supporter/tokens/abc',
      'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.trailmanager.game/purchases/products/trail_supporter/tokens/missing',
      'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.trailmanager.game/purchases/products/trail_supporter/tokens/abc:acknowledge',
    ])
    expect(google.every((c) => (c.init?.headers as Record<string, string>).Authorization === 'Bearer AT')).toBe(true)
    // One sign-in for all three.
    expect(calls.filter((c) => c.url === 'https://oauth2.googleapis.com/token')).toHaveLength(1)
    expect(await accountTag('ana')).toMatch(/^[0-9a-f]{64}$/)
  })
})
