import { accountTag } from '../game-engine/packs'

export { accountTag }

/**
 * Google Play purchases (owner request, 24 December 2026): the server asks Google whether a
 * purchase is real before giving a pack, then acknowledges it (Google refunds a purchase not
 * acknowledged within 3 days). It signs in to Google as the project's service account, whose JSON
 * key is the Edge Function secret GOOGLE_PLAY_SERVICE_ACCOUNT; the account needs "View financial
 * data" and "Manage orders" in Play Console (docs/ANDROID.md).
 */

/** What Google says about a one-time purchase (purchases.products.get). */
export interface PlayPurchase {
  /** 0 purchased, 1 cancelled, 2 pending. */
  purchaseState: number
  /** 0 not yet acknowledged, 1 acknowledged. */
  acknowledgementState: number
  /** What the app set when buying: the SHA-256 of the player's user id (accountTag). */
  obfuscatedExternalAccountId?: string
  orderId?: string
}

export interface PlayVerifier {
  /** Google's purchase, or null when Google does not know it. */
  purchase(productId: string, token: string): Promise<PlayPurchase | null>
  acknowledge(productId: string, token: string): Promise<void>
  /** Consumes a Premium Coin purchase, so it can be bought again (owner request, 25 December 2026). */
  consume(productId: string, token: string): Promise<void>
}

export interface ServiceAccount {
  client_email: string
  private_key: string
}

const base64url = (bytes: Uint8Array | string) =>
  btoa(typeof bytes === 'string' ? bytes : String.fromCharCode(...bytes))
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')

async function signedJwt(account: ServiceAccount, now: number): Promise<string> {
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const iat = Math.floor(now / 1000)
  const claims = base64url(
    JSON.stringify({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp: iat + 3600,
    }),
  )
  const pem = account.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`))
  return `${header}.${claims}.${base64url(new Uint8Array(signature))}`
}

export function createPlayVerifier(
  account: ServiceAccount,
  packageName: string,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
): PlayVerifier {
  let cached: { token: string; until: number } | null = null

  async function accessToken(): Promise<string> {
    if (cached && cached.until > now()) return cached.token
    const response = await fetcher('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await signedJwt(account, now()) }).toString(),
    })
    if (!response.ok) throw new Error(`Google sign-in failed (${response.status})`)
    const { access_token: token, expires_in: expiresIn } = (await response.json()) as { access_token: string; expires_in?: number }
    cached = { token, until: now() + ((expiresIn ?? 3600) - 60) * 1000 }
    return token
  }

  const url = (productId: string, token: string) =>
    `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(packageName)}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}`

  return {
    async purchase(productId, token) {
      const response = await fetcher(url(productId, token), { headers: { Authorization: `Bearer ${await accessToken()}` } })
      // Google answers 400/404 for a token it does not know (or for another product).
      if (response.status === 400 || response.status === 404 || response.status === 410) return null
      if (!response.ok) throw new Error(`Google Play read failed (${response.status})`)
      return (await response.json()) as PlayPurchase
    },
    async acknowledge(productId, token) {
      const response = await fetcher(`${url(productId, token)}:acknowledge`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
        body: '{}',
      })
      if (!response.ok) throw new Error(`Google Play acknowledge failed (${response.status})`)
    },
    async consume(productId, token) {
      const response = await fetcher(`${url(productId, token)}:consume`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await accessToken()}` },
      })
      if (!response.ok) throw new Error(`Google Play consume failed (${response.status})`)
    },
  }
}
