import { describe, expect, it } from 'vitest'
import type { RaceResult } from '../../game-engine/gameState'
import { coachDebrief } from './coachDebrief'

const split = (position: number) => ({ intensity: 'target' as const, segmentS: 600, arrivalS: 600, fatigue: 50, position })
const result = (over: Partial<RaceResult>): RaceResult =>
  ({ fatigue: 50, position: 20, fieldSize: 30, factors: [], splits: [split(20), split(20)], ...over }) as RaceResult

describe('coachDebrief', () => {
  it('says the start Fatigue band', () => {
    expect(coachDebrief(result({ fatigue: 20 }))[0]).toEqual({ id: 'start', band: 'fresh', fatigue: 20 })
    expect(coachDebrief(result({ fatigue: 50 }))[0]).toEqual({ id: 'start', band: 'ok', fatigue: 50 })
    expect(coachDebrief(result({ fatigue: 72.4 }))[0]).toEqual({ id: 'start', band: 'tired', fatigue: 72 })
  })

  it('reads the places won or lost from the first aid station to the finish', () => {
    expect(coachDebrief(result({ splits: [split(25), split(21)], position: 21 }))[1]).toEqual({ id: 'flow', trend: 'gained', from: 25, to: 21 })
    expect(coachDebrief(result({ splits: [split(15), split(20)], position: 20 }))[1]).toEqual({ id: 'flow', trend: 'lost', from: 15, to: 20 })
    expect(coachDebrief(result({ splits: [split(19), split(20)], position: 20 }))[1]).toEqual({ id: 'flow', trend: 'steady', from: 19, to: 20 })
  })

  it('names the largest effect other than Fatigue, and gives a tip', () => {
    const lines = coachDebrief(
      result({
        fatigue: 70,
        factors: [
          { id: 'fatigue', value: 70, reference: 20, effectS: 400 },
          { id: 'climbing', value: 20, reference: 30, effectS: 120 },
          { id: 'equipment', value: 1, reference: 0, effectS: -60 },
        ],
      }),
    )
    expect(lines.slice(2)).toEqual([
      { id: 'factor', factor: 'climbing', effectS: 120 },
      { id: 'tip', tip: 'rest' },
    ])
  })

  it('tells to pace better after losing places, and to push when fresh', () => {
    expect(coachDebrief(result({ splits: [split(15), split(20)] })).at(-1)).toEqual({ id: 'tip', tip: 'pace' })
    expect(coachDebrief(result({ fatigue: 20 })).at(-1)).toEqual({ id: 'tip', tip: 'push' })
    expect(coachDebrief(result({})).some((l) => l.id === 'tip')).toBe(false)
  })

  it('skips the race flow on a DNF or without splits', () => {
    expect(coachDebrief(result({ dnf: { segment: 1, km: 3, aidStation: 1 } })).some((l) => l.id === 'flow')).toBe(false)
    expect(coachDebrief(result({ splits: undefined })).some((l) => l.id === 'flow')).toBe(false)
  })
})
