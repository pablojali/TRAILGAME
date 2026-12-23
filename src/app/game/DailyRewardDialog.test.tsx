import { describe, expect, it, vi } from 'vitest'

// The owner's values (23 December 2026); the shared test table has no daily reward. The test setup
// already loaded the game with that table, so everything is loaded again here with this one.
vi.doMock('../../data/economy.csv?raw', () => ({
  default: 'key,value\ncoins_per_premium,100\nwear_speed,0\ndaily_xp,10\ndaily_coins,20\ndaily_ad_coins,10\ndaily_ad_xp,10\n',
}))
vi.resetModules()
const { screen, within } = await import('@testing-library/react')
const { default: userEvent } = await import('@testing-library/user-event')
const { newGame } = await import('../../test/gameFixtures')
const { readSave, renderApp, seedCareer, settled } = await import('../../test/renderApp')

describe('Daily reward dialog (owner request, 23 December 2026)', () => {
  it('offers today\'s reward on opening, collects it once, then offers the video', async () => {
    const user = userEvent.setup()
    const start = { ...newGame(), coins: 5 }
    seedCareer(start)
    await renderApp('/')
    const dialog = await screen.findByRole('dialog', { name: 'Welcome back!' })
    expect(within(dialog).getByText('+20')).toBeInTheDocument()
    expect(within(dialog).getByText('+10')).toBeInTheDocument()
    // The day and the season, top right.
    expect(within(dialog).getByText(/Season \d+|^[A-Z][a-z]{2} \d+|\d+ [A-Z][a-z]{2}/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Collect reward' })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Collect reward' }))
    await settled()
    expect(readSave()!.state).toMatchObject({ coins: 25, athlete: { xp: start.athlete.xp + 10 } })
    const after = screen.getByRole('dialog', { name: 'Welcome back!' })
    expect(within(after).getByText('Collected! Come back tomorrow for more.')).toBeInTheDocument()
    // The video for +10 coins and +10 XP (web while developing; real ads in the Android app).
    expect(within(after).getByRole('button', { name: /Watch a video: \+10 coins, \+10 XP/ })).toBeInTheDocument()
    await user.click(within(after).getByRole('button', { name: 'Continue' }))
    expect(screen.queryByRole('dialog', { name: 'Welcome back!' })).not.toBeInTheDocument()
  })

  it('does not show again once today\'s reward was collected', async () => {
    seedCareer({ ...newGame(), daily: { day: new Date().toISOString().slice(0, 10) } })
    await renderApp('/')
    await settled()
    expect(screen.queryByRole('dialog', { name: 'Welcome back!' })).not.toBeInTheDocument()
  })
})
