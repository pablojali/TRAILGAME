import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { FinishedRaceEntry, GameState } from '../../game-engine/gameState'
import { raceCurrentDay } from '../../game-engine/races'
import { currentRef, newGame, onSunday, T0, withEntry } from '../../test/gameFixtures'
import { readSave, renderApp, seedCareer } from '../../test/renderApp'

// A real ad, instantly: it moves the clock past the ad's length and completes (or is closed early).
const ad = vi.hoisted(() => ({ completed: true }))
vi.mock('../../app/game/ads', () => ({
  simulatedAdProvider: () => ({
    kind: 'real',
    async show() {
      vi.setSystemTime(Date.now() + 6000)
      return ad.completed ? { completed: true } : { completed: false, reason: 'closed' }
    },
  }),
}))

/** A career that has just raced RACE-001 (an NPC race). */
function justRaced(): { state: GameState; entry: FinishedRaceEntry } {
  const { state, entry } = withEntry(onSunday(newGame()), 'RACE-001')
  const raced = raceCurrentDay(state, currentRef(state), entry.id, T0)
  if (!raced.ok) throw new Error(raced.error)
  const finished = raced.value.state.raceEntries.find((e) => e.id === entry.id) as FinishedRaceEntry
  return { state: raced.value.state, entry: finished }
}

describe('Race ad bonus (owner request, 16 December 2026)', () => {
  it('offers +50% of the race coins and XP for a video, adds them once and shows them in the result', async () => {
    ad.completed = true
    const user = userEvent.setup()
    const { state, entry } = justRaced()
    const { coinsAwarded: coins, xpAwarded: xp } = entry.result
    seedCareer(state)
    await renderApp(`/races/results/${entry.id}`)
    expect(screen.getByRole('heading', { name: '+50% reward' })).toBeInTheDocument()
    expect(screen.getByText(`${coins + Math.floor(coins / 2)}`)).toBeInTheDocument()
    expect(screen.getByText(`${xp + Math.floor(xp / 2)}`)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Watch video' }))
    await waitFor(() =>
      expect(screen.getByText(`Bonus added: +${Math.floor(coins / 2)} coins · +${Math.floor(xp / 2)} XP`)).toBeInTheDocument(),
    )
    const saved = readSave()!.state
    expect(saved.coins).toBe(state.coins + Math.floor(coins / 2))
    expect(saved.athlete.xp).toBe(state.athlete.xp + Math.floor(xp / 2))
    expect(screen.queryByRole('button', { name: 'Watch video' })).not.toBeInTheDocument()
  })

  it('gives nothing when the video is closed early, and offers it again', async () => {
    ad.completed = false
    const user = userEvent.setup()
    const { state, entry } = justRaced()
    seedCareer(state)
    await renderApp(`/races/results/${entry.id}`)
    await user.click(screen.getByRole('button', { name: 'Watch video' }))
    await waitFor(() => expect(screen.getByText(/^No bonus: the video did not play to the end/)).toBeInTheDocument())
    expect(readSave()!.state.coins).toBe(state.coins)
    expect(screen.getByRole('button', { name: 'Watch video' })).toBeInTheDocument()
  })
})
