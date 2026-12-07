import type { RaceViewRunner, RunnerAppearance } from './types'

/** A small seeded random generator, so the demo's race is the same each time and tests are stable. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A rival as drawn: its gap eases towards the state's, and it fades in and out instead of popping. */
export interface ShownRunner {
  id: string
  gap: number
  target: number
  /** 0..1: fades in when added, out when removed. */
  presence: number
  leaving: boolean
  /** Metres from the trail's centre, so passing runners go by on one side. */
  lane: number
  appearance: RunnerAppearance
  gait: { phase: number; intensity: number }
}

/** A stable number from an id. */
export function hashId(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return h >>> 0
}

/** The side of the trail a rival runs on: always off the centre line, so it never runs through the player. */
export function laneOf(id: string): number {
  const h = hashId(id)
  return (h & 1 ? 1 : -1) * (0.45 + ((h >>> 1) % 1000) / 1000 * 0.35)
}

const GAP_EASE = 3
const FADE_SECONDS = 0.6

/**
 * Brings the shown rivals in line with the state: new ones fade in (at their gap, usually far ahead
 * or behind the camera, so they come in with the distance), removed ones fade out, and every gap
 * eases towards its target so a jump in the data never makes a runner jump on screen.
 */
export function syncRunners(shown: Map<string, ShownRunner>, runners: readonly RaceViewRunner[], dt: number): void {
  const present = new Set<string>()
  for (const runner of runners) {
    present.add(runner.id)
    const current = shown.get(runner.id)
    if (current) {
      current.target = runner.gapMetros
      current.appearance = runner.appearance
      current.leaving = false
    } else {
      const h = hashId(runner.id)
      shown.set(runner.id, {
        id: runner.id,
        gap: runner.gapMetros,
        target: runner.gapMetros,
        presence: 0,
        leaving: false,
        lane: laneOf(runner.id),
        appearance: runner.appearance,
        gait: { phase: (h % 628) / 100, intensity: 0 },
      })
    }
  }
  const ease = 1 - Math.exp(-dt * GAP_EASE)
  const fade = dt / FADE_SECONDS
  for (const [id, runner] of shown) {
    if (!present.has(id)) runner.leaving = true
    runner.gap += (runner.target - runner.gap) * ease
    runner.presence = Math.max(0, Math.min(1, runner.presence + (runner.leaving ? -fade : fade)))
    if (runner.leaving && runner.presence === 0) shown.delete(id)
  }
}
