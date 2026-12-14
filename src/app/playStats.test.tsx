import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnalyticsService } from '../repositories/supabase/analyticsClient'
import { setSharingStats, usePlayStats } from './playStats'

function fakeService(answer: boolean | 'offline' = true) {
  const calls: { session: string; activeS: number; platform: string }[] = []
  const service: AnalyticsService = {
    track: async (session, activeS, platform) => {
      calls.push({ session, activeS, platform })
      return answer
    },
  }
  return { service, calls }
}

describe('play statistics', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    setSharingStats(true)
  })

  it('sends the session at once and every minute, counting active time only', async () => {
    const { service, calls } = fakeService()
    renderHook(() => usePlayStats(true, service, true))
    expect(calls).toHaveLength(1)
    expect(calls[0]!.platform).toBe('web')
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(calls).toHaveLength(2)
    expect(calls[1]!.activeS).toBeGreaterThanOrEqual(55)
    expect(calls[1]!.session).toBe(calls[0]!.session)
    // Idle for more than 3 minutes: the time stops counting.
    await act(() => vi.advanceTimersByTimeAsync(5 * 60_000))
    const idle = calls.at(-1)!.activeS
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(calls.at(-1)!.activeS).toBe(idle)
    window.dispatchEvent(new Event('pointerdown'))
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(calls.at(-1)!.activeS).toBeGreaterThan(idle)
  })

  it('stops when the account is left out', async () => {
    const { service, calls } = fakeService(false)
    renderHook(() => usePlayStats(true, service, true))
    await act(() => vi.advanceTimersByTimeAsync(3 * 60_000))
    expect(calls).toHaveLength(1)
  })

  it('sends nothing when the player turned it off, when not playing, or when not allowed', async () => {
    const { service, calls } = fakeService()
    renderHook(() => usePlayStats(false, service, true))
    renderHook(() => usePlayStats(true, service, false))
    setSharingStats(false)
    renderHook(() => usePlayStats(true, service, true))
    await act(() => vi.advanceTimersByTimeAsync(2 * 60_000))
    expect(calls).toHaveLength(0)
  })
})
