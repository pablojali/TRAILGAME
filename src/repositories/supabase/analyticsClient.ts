import { getPlayerIdentity } from './playerIdentity'
import { supabaseConfigFromEnv } from './supabaseEnv'
import { loadSupabaseClient } from './supabaseLoader'

/**
 * Play statistics for Trail Studio's Analysis page (owner request, 14 December 2026): one row per
 * session (each time the game opens) with its platform, build and active seconds. Database function
 * analytics_track; it answers false when the owner left the account out, and the game then stops.
 */
export type AnalyticsPlatform = 'web' | 'android'

export interface AnalyticsService {
  /** True: keep sending; false: the account is left out; offline: try again next time. */
  track(session: string, activeS: number, platform: AnalyticsPlatform, build: string): Promise<boolean | 'offline'>
}

interface RpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>
}

export function createAnalyticsService(client: () => Promise<RpcClient>, ensureSession: () => Promise<unknown>): AnalyticsService {
  return {
    async track(session, activeS, platform, build) {
      try {
        await ensureSession()
        const { data, error } = await (await client()).rpc('analytics_track', {
          p_session: session,
          p_active_s: Math.max(0, Math.round(activeS)),
          p_platform: platform,
          p_build: build,
        })
        return error ? 'offline' : data !== false
      } catch {
        return 'offline'
      }
    },
  }
}

let shared: AnalyticsService | null | undefined

/** The app's statistics service, or null without Supabase. */
export function getAnalyticsService(): AnalyticsService | null {
  if (shared === undefined) {
    shared =
      supabaseConfigFromEnv().status === 'configured'
        ? createAnalyticsService(
            async () => (await loadSupabaseClient()) as unknown as RpcClient,
            () => getPlayerIdentity()?.start() ?? Promise.resolve(null),
          )
        : null
  }
  return shared
}
