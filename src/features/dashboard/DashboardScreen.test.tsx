import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DECAY_PERIOD_MS } from '../../game-engine/fitnessDecay'
import { SAVE_KEY } from '../../repositories/gameRepository'
import { newGame, T0, withAthlete } from '../../test/gameFixtures'
import { readSave, renderApp, seedCareer } from '../../test/renderApp'

const DAY = DECAY_PERIOD_MS

/** Value shown for a stat in the Condition column (Level, XP, Fitness, Fatigue). */
function stat(label: string) {
  const condition = screen.getByRole('region', { name: 'Condition' })
  return within(condition).getByText(label, { selector: 'dt' }).nextElementSibling!.textContent
}

/** Attribute values from the left column, read from their meters. */
function attributeValues() {
  const column = screen.getByRole('region', { name: 'Attributes' })
  return within(column)
    .getAllByRole('meter')
    .map((m) => `${m.getAttribute('aria-label')} ${m.getAttribute('aria-valuenow')}`)
}

function identity() {
  return screen.getByRole('heading', { level: 2, name: / - / }).textContent
}

describe('DashboardScreen — first screen', () => {
  it('shows the runner with name, profile and level above, attributes left and condition right', async () => {
    seedCareer(newGame('climber'))
    await renderApp('/')
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument()
    expect(identity()).toBe('Demo Runner - Climber')
    expect(screen.getByText('Monday')).toBeInTheDocument()
    // Year progress at the top left (owner choice): week 1 of 52.
    expect(screen.getByText('Year 1')).toBeInTheDocument()
    expect(screen.getByText('Week 1 / 52')).toBeInTheDocument()
    expect(screen.getByRole('meter', { name: 'Year 1 progress' })).toHaveAttribute(
      'aria-valuetext',
      'Week 1 of 52, 2% of the year',
    )
    expect(attributeValues()).toEqual([
      'Endurance 16',
      'Climbing 20',
      'Speed 13',
      'Technical 18',
      'Recovery 14',
      'Consistency 15',
    ])
    expect(stat('Level')).toBe('1')
    // No level beside the name (owner request, 4 November 2026): it is in the top bar.
    expect(identity()).not.toMatch(/Lv/)
    expect(stat('XP')).toBe('0')
    expect(stat('Fitness')).toBe('20.0')
    expect(stat('Fatigue')).toBe('0')
    expect(screen.getByRole('meter', { name: 'Fitness' })).toHaveAttribute('aria-valuenow', '20')
    expect(screen.getByRole('meter', { name: 'Progress to Level 2' })).toHaveAttribute('aria-valuetext', '0 of 100 XP')
  })

  it('shows the Dashboard runner without equipment, in the runner sex, not the creation art', async () => {
    seedCareer(newGame('sprinter', T0, { name: 'Leo', sex: 'male' }))
    await renderApp('/')
    const runner = screen.getByRole('img', { name: /runner/ })
    expect(runner).toHaveAccessibleName('Leo, male runner, no equipment')
    // Creation illustrations are labelled with the profile; the Dashboard never shows them.
    expect(screen.queryByRole('img', { name: /Sprinter, male runner/ })).not.toBeInTheDocument()
  })

  it('draws the saved appearance as layers: body by sex and tone, chosen top, no shoes until equipped', async () => {
    seedCareer(
      newGame('sprinter', T0, { name: 'Leo', sex: 'male', appearance: { hair: 'natural', skin: 'tone-3', outfit: 'shirt-l1-01' } }),
    )
    const view = await renderApp('/')
    const runner = screen.getByRole('img', { name: 'Leo, male runner, no equipment' })
    const avatar = runner.querySelector('svg')!
    expect(avatar).toHaveAttribute('data-skin', 'tone-3')
    expect([...avatar.querySelectorAll('image')].map((i) => i.getAttribute('data-layer'))).toEqual(['body', 'shirt-l1-01'])
    expect(avatar.querySelector('[data-layer="body"]')!.getAttribute('href')).toMatch(/male-3/)
    view.unmount()

    seedCareer({ ...newGame('sprinter', T0, { name: 'Leo', sex: 'male' }), equipment: ['starter-shoes'] })
    await renderApp('/')
    const shod = screen.getByRole('img', { name: 'Leo, male runner, wearing starter shoes' }).querySelector('svg')!
    expect([...shod.querySelectorAll('image')].map((i) => i.getAttribute('data-layer'))).toEqual(['body', 'starter-shoes'])
  })

  it('derives every value from the saved game state', async () => {
    const state = withAthlete(newGame('sprinter', T0, { name: 'Marta', sex: 'female' }), {
      xp: 260,
      fitness: 71,
      fatigue: 33,
      spentAttributePoints: 1,
    })
    state.athlete.attributes.endurance += 1
    state.week.number = 3
    state.week.currentDayIndex = 2
    state.week.days[0]!.outcome = { xpGained: 9, fitnessChange: 2, fatigueChange: 5 }
    state.week.days[1]!.outcome = { xpGained: 16, fitnessChange: 3, fatigueChange: 14 }
    state.week.days[2]!.session = 'hills'
    state.coins = 1240
    seedCareer(state)
    await renderApp('/')

    expect(identity()).toBe('Marta - Sprinter')
    // Coins in the top bar beside the cloud, with the gold coin symbol (owner request, 3 November 2026).
    const coins = within(screen.getAllByRole('banner')[0]!).getByText('1,240')
    expect(coins.parentElement).toHaveTextContent('1,240 coins')
    expect(coins.previousElementSibling!.tagName).toBe('svg')
    expect(within(screen.getByRole('region', { name: 'Condition' })).queryByText('Coins')).not.toBeInTheDocument()
    expect(screen.getByText('Week 3 / 52')).toBeInTheDocument()
    expect(screen.getByText('6%')).toBeInTheDocument()
    expect(stat('Level')).toBe('3')
    expect(stat('XP')).toBe('260')
    expect(stat('Fitness')).toBe('71.0')
    expect(stat('Fatigue')).toBe('33')
    expect(attributeValues()[0]).toBe('Endurance 14')
    expect(screen.getByRole('meter', { name: 'Progress to Level 4' })).toHaveAttribute('aria-valuetext', '260 of 450 XP')
    // Level 3 earned 4 points; 1 is spent.
    expect(screen.getByRole('link', { name: '3 attribute points to spend ›' })).toHaveAttribute('href', '/attributes')
    const today = screen.getByRole('region', { name: 'Today' })
    expect(today).toHaveTextContent('Today · Hills')
    // Short (owner request, 5 November 2026): the session's effects are in Training.
    expect(today).not.toHaveTextContent('XP +')
  })

  it('shows level 50 as the maximum level', async () => {
    seedCareer(withAthlete(newGame(), { xp: 63_700 }))
    await renderApp('/')
    expect(stat('Level')).toBe('50')
    expect(screen.getByText('Max level')).toBeInTheDocument()
    expect(screen.queryByRole('meter', { name: /Progress to Level/ })).not.toBeInTheDocument()
  })

  it.each([
    [69, '69'],
    [70, '70 High'],
    [100, '100 High'],
  ])('marks fatigue %i as %j', async (fatigue, shown) => {
    seedCareer(withAthlete(newGame(), { fatigue }))
    await renderApp('/')
    expect(stat('Fatigue')).toBe(shown)
  })
})

describe('DashboardScreen — Today strip (one screen, no cards)', () => {
  it('shows today’s session, with no attribute-point link when none are unspent, and the active challenge', async () => {
    seedCareer(newGame('climber'))
    await renderApp('/')
    const today = screen.getByRole('region', { name: 'Today' })
    expect(today).toHaveTextContent('Today · Easy run')
    const challenge = screen.getByRole('region', { name: 'Active challenge' })
    expect(within(challenge).getByRole('link', { name: 'View all challenges ›' })).toHaveAttribute('href', '/career?tab=achievements')
    expect(within(today).queryByRole('link', { name: /attribute point/ })).not.toBeInTheDocument()
    // The demo reset lives in Settings now.
    expect(screen.queryByRole('button', { name: 'Reset demo' })).not.toBeInTheDocument()
  })

  it('links to the Training screen', async () => {
    const user = userEvent.setup()
    seedCareer()
    const { router } = await renderApp('/')
    await user.click(screen.getByRole('link', { name: 'Train' }))
    expect(router.state.location.pathname).toBe('/training')
  })

  it('reflects training done on the Training screen', async () => {
    const user = userEvent.setup()
    seedCareer()
    await renderApp('/training')
    await user.click(screen.getByRole('button', { name: 'Complete Easy run' }))
    await waitFor(() => expect(screen.queryByText('Saving…')).toBeNull())
    await user.click(screen.getByRole('link', { name: 'Dashboard' }))
    expect(stat('XP')).toBe('9')
    expect(stat('Fitness')).toBe('20.5')
    expect(stat('Fatigue')).toBe('5')
    expect(screen.getByText('Tuesday')).toBeInTheDocument()
  })

  it('reset demo (in Settings) asks for confirmation, then clears the save and returns to runner creation', async () => {
    const user = userEvent.setup()
    seedCareer(withAthlete(newGame(), { xp: 120 }))
    await renderApp('/')
    await user.click(screen.getByRole('link', { name: 'Settings' }))

    await user.click(screen.getByRole('button', { name: 'Reset demo' }))
    expect(screen.getByRole('button', { name: 'Confirm reset' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Reset demo' })).toHaveFocus()
    expect(localStorage.getItem(SAVE_KEY)).not.toBeNull()

    await user.click(screen.getByRole('button', { name: 'Reset demo' }))
    await user.click(screen.getByRole('button', { name: 'Confirm reset' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Create your runner 1/2' })).toBeInTheDocument()
    expect(localStorage.getItem(SAVE_KEY)).toBeNull()
    expect(document.getElementById('main-content')).toHaveFocus()
  })
})

describe('DashboardScreen — Fitness decay', () => {
  it('applies Fitness decay on load, announces it and saves it once', async () => {
    seedCareer(newGame())
    // Four full days without playing: the first is free (owner decision, 30 October 2026).
    vi.setSystemTime(T0 + 4 * DAY + 5000)
    const first = await renderApp('/')
    expect(stat('Fitness')).toBe('17.0')
    // Announced in the Inbox (owner request, 6 November 2026): the bell shows it as new.
    await userEvent.setup().click(screen.getByRole('button', { name: /^Notifications, \d+ new$/ }))
    expect(within(screen.getByRole('dialog', { name: 'Inbox' })).getByText('Fitness −3: 3 days without playing, after the first free day.')).toBeInTheDocument()
    expect(readSave()!.state).toMatchObject({ athlete: { fitness: 17 }, fitnessDecayReference: T0 + 3 * DAY })
    first.unmount()

    // Reopening later the same day does not apply the same periods again.
    vi.setSystemTime(T0 + 4 * DAY + 60_000)
    await renderApp('/')
    expect(stat('Fitness')).toBe('17.0')
    expect(screen.queryByText(/without playing/)).not.toBeInTheDocument()
  })

  it('does not decay during the first free day', async () => {
    seedCareer(newGame())
    vi.setSystemTime(T0 + 2 * DAY - 1)
    await renderApp('/')
    expect(stat('Fitness')).toBe('20.0')
  })

  it('applies decay when the app becomes visible again', async () => {
    seedCareer(newGame())
    await renderApp('/')
    expect(stat('Fitness')).toBe('20.0')
    vi.setSystemTime(T0 + 3 * DAY)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(stat('Fitness')).toBe('18.0')
    await waitFor(() => expect(readSave()!.state.athlete.fitness).toBe(18))
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /^Notifications/ }))
    expect(within(screen.getByRole('dialog', { name: 'Inbox' })).getByText(/Fitness −2/)).toBeInTheDocument()
    // Closing the Inbox clears the one-visit message.
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: /^Notifications/ }))
    expect(screen.queryByText(/Fitness −2/)).not.toBeInTheDocument()
  })
})

