import { describe, expect, it, vi } from 'vitest'
import { ADMOB_REWARDED_UNIT, ADMOB_TEST_UNIT, admobAdProvider, type AdmobApi } from './admobProvider'

/** A fake AdMob: counts loads; the shown ad earns its reward and closes. */
function fakeAdmob({ failLoads = 0, shell = 10, consent = true } = {}) {
  const listeners: Record<string, () => void> = {}
  let fails = failLoads
  const api: AdmobApi & { loads: number; asked: boolean[]; units: string[] } = {
    loads: 0,
    asked: [] as boolean[],
    units: [] as string[],
    shell: async () => shell,
    consent: vi.fn(async (ask: boolean) => {
      api.asked.push(ask)
      return consent || ask
    }),
    initialize: vi.fn(async () => {}),
    prepareRewardVideoAd: vi.fn(async ({ adId }: { adId: string }) => {
      api.units.push(adId)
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

  it("uses the owner's unit from shell 10 and Google's test unit before (their app id is in the APK)", async () => {
    const real = fakeAdmob({ shell: 10 })
    expect(await admobAdProvider(real, { preloadAfterMs: null }).show()).toEqual({ completed: true })
    expect(real.units[0]).toBe(ADMOB_REWARDED_UNIT)
    expect(real.initialize).toHaveBeenCalledWith({ initializeForTesting: false })
    const old = fakeAdmob({ shell: 9 })
    expect(await admobAdProvider(old, { preloadAfterMs: null }).show()).toEqual({ completed: true })
    expect(old.units[0]).toBe(ADMOB_TEST_UNIT)
    expect(old.consent).not.toHaveBeenCalled()
  })

  it("loads nothing ahead while Google's consent question is unanswered; asks it on the tap", async () => {
    vi.useFakeTimers()
    const api = fakeAdmob({ consent: false })
    const provider = admobAdProvider(api, { now: () => 0, preloadAfterMs: 4000 })
    await vi.advanceTimersByTimeAsync(4000)
    expect(api.asked).toEqual([false])
    expect(api.loads).toBe(0)
    vi.useRealTimers()
    expect(await provider.show()).toEqual({ completed: true })
    expect(api.asked[1]).toBe(true)
  })
})
