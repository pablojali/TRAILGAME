import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { newGame } from '../../test/gameFixtures'
import { readSave, renderApp, seedCareer } from '../../test/renderApp'

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

describe('CoachScreen (coaches, 22 December 2026)', () => {
  it('shows the six coaches with level, bonus and salary, the player’s first', async () => {
    seedCareer({ ...newGame(), coins: 100 })
    await renderApp('/coach')
    expect(screen.getByRole('heading', { level: 1, name: 'Coaches' })).toBeInTheDocument()
    const cards = within(screen.getByRole('list', { name: 'Coaches' })).getAllByRole('listitem')
    expect(cards).toHaveLength(6)
    expect(within(cards[0]!).getByRole('heading', { name: 'Chloé' })).toBeInTheDocument()
    expect(within(cards[0]!).getByText('On your team')).toBeInTheDocument()
    const keiko = cards.find((c) => within(c).queryByRole('heading', { name: 'Keiko' }))!
    expect(within(keiko).getByText('Elite')).toBeInTheDocument()
    expect(within(keiko).getByText('+2 Climbing in races')).toBeInTheDocument()
    expect(within(keiko).getByText(/every 4 weeks/)).toBeInTheDocument()
    // 100 coins: Keiko (125) cannot be hired.
    expect(within(keiko).getByRole('button', { name: 'Hire Keiko' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('hires a paid coach, charging once, and shows the next payment', async () => {
    seedCareer({ ...newGame(), coins: 100 })
    const user = userEvent.setup()
    await renderApp('/coach')
    await user.click(screen.getByRole('button', { name: 'Hire Anna' }))
    await settle()
    expect(screen.getByText('Anna is now on your team.')).toBeInTheDocument()
    const first = within(screen.getByRole('list', { name: 'Coaches' })).getAllByRole('listitem')[0]!
    expect(within(first).getByRole('heading', { name: 'Anna' })).toBeInTheDocument()
    expect(within(first).getByText(/next payment in 4 weeks/)).toBeInTheDocument()
    expect(readSave()?.state).toMatchObject({ coins: 25, coachHire: { id: 'anna', paidThroughWeek: 4 } })
  })

  it('tells the player when a coach left for lack of coins', async () => {
    seedCareer({ ...newGame(), coachHire: { id: 'chloe', left: { id: 'javier', week: 5 } } })
    await renderApp('/coach')
    expect(screen.getByText(/Javier left your team/)).toBeInTheDocument()
  })
})
