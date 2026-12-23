import { describe, expect, it, vi } from 'vitest'
import { admobAdProvider, type AdmobApi } from './admobProvider'

/** A fake AdMob: counts loads; the shown ad earns its reward and closes. */
function fakeAdmob({ failLoads = 0 } = {}) {
  const listeners: Record<string, () => void> = {}
  let fails = failLoads
  const api: AdmobApi & { loads: number } = {
    loads: 0,
    initialize: vi.fn(async () => {}),
    prepareRewardVideoAd: vi.fn(async () => {
      api.loads++
      if (fails > 0) {
        fails--
        throw new Error('no fill')
      }
    }),
    showRewardVideoAd: vi.fn(async () => {
      listeners.rewarded?.()
      setTimeout(() => listeners.dismissed?.(), 0)
    }),
    addListener: vi.fn(async (event, listener) => {
      listeners[event] = listener
      return { remove: async () => {} }
    }),
  }
  return api
}

describe('AdMob provider: the next ad is loaded ahead (testers, 23 December 2026)', () => {
  it('loads an ad before the first tap and the next one right after each ad', async () => {
    vi.useFakeTimers()
    const api = fakeAdmob()
    const provider = admobAdProvider(api, { now: () => 0, preloadAfterMs: 4000 })
    expect(api.loads).toBe(0)
    await vi.advanceTimersByTimeAsync(4000)
    expect(api.loads).toBe(1)
    vi.useRealTimers()
    expect(await provider.show()).toEqual({ completed: true })
    // Shown the ad already loaded (no second load before showing), then loaded the next one.
    await new Promise((done) => setTimeout(done, 0))
    expect(api.loads).toBe(2)
    expect(await provider.show()).toEqual({ completed: true })
  })

  it('loads again on the tap when the early load failed, and reloads an ad over 50 minutes old', async () => {
    const api = fakeAdmob({ failLoads: 1 })
    let clock = 0
    const provider = admobAdProvider(api, { now: () => clock, preloadAfterMs: null })
    // The failed early load, the load on the tap, then the next one.
    expect(await provider.show()).toEqual({ completed: true })
    await new Promise((done) => setTimeout(done, 0))
    expect(api.loads).toBe(3)
    // That next one is too old by the following tap: loaded again (then the next one).
    clock += 51 * 60 * 1000
    expect(await provider.show()).toEqual({ completed: true })
    await new Promise((done) => setTimeout(done, 0))
    expect(api.loads).toBe(5)
  })

  it('gives nothing when no ad can be loaded', async () => {
    const provider = admobAdProvider(fakeAdmob({ failLoads: 5 }), { preloadAfterMs: null })
    expect(await provider.show()).toEqual({ completed: false, reason: 'unavailable' })
  })
})
