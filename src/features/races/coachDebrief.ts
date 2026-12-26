import type { RaceResult } from '../../game-engine/gameState'
import type { ExplanationFactorId } from '../../game-engine/raceSimulation'

/**
 * The coach's word after a race (owner request, 26 December 2026): a few short lines on the
 * Fatigue at the start, the places won or lost during the race, the biggest single effect and,
 * when there is one, a tip for the next race. Read from the saved result only.
 */
export type DebriefLine =
  | { id: 'start'; band: 'fresh' | 'ok' | 'tired'; fatigue: number }
  | { id: 'flow'; trend: 'gained' | 'lost' | 'steady'; from: number; to: number }
  | { id: 'factor'; factor: ExplanationFactorId; effectS: number }
  | { id: 'tip'; tip: 'rest' | 'pace' | 'push' }

/** Fatigue at the start: below this is fresh, from `TIRED` on is tired. */
export const DEBRIEF_FRESH = 35
export const DEBRIEF_TIRED = 60
/** Places won or lost from the first aid station to the finish that count as a trend. */
export const DEBRIEF_PLACES = 2

export function coachDebrief(result: RaceResult): DebriefLine[] {
  const lines: DebriefLine[] = []
  const fatigue = Math.round(result.fatigue)
  const band = fatigue < DEBRIEF_FRESH ? 'fresh' : fatigue >= DEBRIEF_TIRED ? 'tired' : 'ok'
  lines.push({ id: 'start', band, fatigue })

  let trend: 'gained' | 'lost' | 'steady' | undefined
  const first = result.splits?.[0]
  if (!result.dnf && first && result.splits!.length > 1) {
    const change = first.position - result.position
    trend = change >= DEBRIEF_PLACES ? 'gained' : change <= -DEBRIEF_PLACES ? 'lost' : 'steady'
    lines.push({ id: 'flow', trend, from: first.position, to: result.position })
  }

  // The start line covers Fatigue; the largest other effect, if any.
  const factor = result.factors.filter((f) => f.id !== 'fatigue' && f.effectS !== 0).sort((a, b) => Math.abs(b.effectS) - Math.abs(a.effectS))[0]
  if (factor) lines.push({ id: 'factor', factor: factor.id, effectS: factor.effectS })

  const tip = band === 'tired' ? 'rest' : trend === 'lost' ? 'pace' : band === 'fresh' && trend !== 'gained' ? 'push' : undefined
  if (tip) lines.push({ id: 'tip', tip })
  return lines
}
