import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { execute, newGame, T0, withAthlete } from '../../test/gameFixtures'
import { readSave, renderApp, seedCareer } from '../../test/renderApp'

const HOUR = 60 * 60 * 1000
type User = ReturnType<typeof userEvent.setup>

function strip() {
  return within(screen.getByRole('list', { name: /plan$/ })).getAllByRole('button')
}

/** The selected day's detail, shown directly under the week strip. */
/** Opens the day's session dropdown (owner design, 23 December 2026) and chooses a session. */
async function pick(day: string, session: string) {
  await userEvent.click(within(detail()).getByRole('button', { name: new RegExp(`^${day}`) }))
  await userEvent.click(within(within(detail()).getByRole('group', { name: day })).getByRole('radio', { name: session }))
}

function detail() {
  // Day by day is the second tab (owner request, 25 December 2026).
  if (!document.getElementById('day-detail')) {
    const tab = screen.queryByRole('tab', { name: 'Day by day' })
    if (tab) fireEvent.click(tab)
  }
  const section = document.getElementById('day-detail')
  if (!section) throw new Error('Day detail not rendered')
  return section
}

/** Returns an effect as "delta | before → after". */
function effect(name: 'XP' | 'Fitness' | 'Fatigue') {
  const term = within(detail()).getByText(name, { selector: 'dt' })
  const [delta, result] = Array.from(term.nextElementSibling!.children).map((el) => el.textContent)
  return `${delta} | ${result}`
}

function feedback() {
  return screen.getAllByRole('status').find((el) => /complete:|Injured!/.test(el.textContent ?? ''))
}

async function completeToday(user: User) {
  // Wait out the double-tap pause left by a previous completion.
  await within(detail()).findByRole('button', { name: /^(Complete|Take rest)/ }, { timeout: 1500 })
  await user.click(within(detail()).getByRole('button', { name: /^(Complete|Take rest)/ }))
  await confirmed()
}

/** The day is confirmed asynchronously (by the server when one is configured). */
async function confirmed() {
  await waitFor(() => expect(screen.queryByText('Saving…')).toBeNull())
}

describe('TrainingScreen — week strip and day detail', () => {
  beforeEach(() => {
    seedCareer()
  })

  it('shows the week Monday–Sunday first, with today highlighted', async () => {
    await renderApp('/training')
    expect(screen.getByRole('heading', { level: 1, name: 'Training' })).toBeInTheDocument()
    expect(strip().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Monday, Easy run, today',
      'Tuesday, Intervals, planned',
      'Wednesday, Rest, planned',
      'Thursday, Hills, planned',
      'Friday, Rest, planned',
      'Saturday, Long run, planned',
      'Sunday, Rest, planned',
    ])
    expect(strip()[0]).toHaveAttribute('aria-current', 'date')
    expect(strip()[0]).toHaveAttribute('aria-pressed', 'true')
    expect(feedback()).toBeUndefined()
  })

  it("shows today's full detail directly, with no Details button or popup", async () => {
    await renderApp('/training')
    expect(detail()).toHaveTextContent('Monday · Today')
    expect(within(detail()).getByRole('heading', { level: 2, name: 'Easy run' })).toBeInTheDocument()
    expect(within(detail()).getByRole('button', { name: 'Session for Monday: Easy run' })).toBeInTheDocument()
    expect(detail()).toHaveTextContent('Relaxed aerobic running.')
    expect(effect('XP')).toBe('+9 | 0 → 9')
    expect(effect('Fitness')).toBe('+0.5 | 20.0 → 20.5')
    expect(detail()).toHaveTextContent('Trains Endurance +0.1 (16.0 → 16.1)')
    expect(effect('Fatigue')).toBe('+5 | 0 → 5')
    expect(within(detail()).getByRole('button', { name: 'Complete Easy run' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Details/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(detail()).not.toHaveTextContent(/km|min|intensity/i)
  })

  it('shows another day when its tab is tapped, which can be planned but not completed', async () => {
    const user = userEvent.setup()
    await renderApp('/training')
    await user.click(strip()[3]!)
    expect(strip()[3]).toHaveAttribute('aria-pressed', 'true')
    expect(within(detail()).getByRole('heading', { level: 2, name: 'Hills' })).toBeInTheDocument()
    expect(detail()).toHaveTextContent('Thursday · Planned')
    expect(detail()).toHaveTextContent('Repeated climbs and descents.')
    expect(detail()).toHaveTextContent('Planned: XP +14 · Fitness +0.5 · Fatigue +12 · Climbing +0.1')
    expect(detail()).toHaveTextContent('only today’s session can be completed')
    // No Complete button: only the session dropdown.
    expect(within(detail()).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Session for Thursday: Hills'])
    // Planned ahead: Thursday becomes Rest, today stays Monday.
    await pick('Session for Thursday', 'Rest')
    expect(readSave()!.state.week.days[3]!.session).toBe('rest')
    expect(readSave()!.state.week.currentDayIndex).toBe(0)
    expect(within(detail()).getByRole('heading', { level: 2, name: 'Rest' })).toBeInTheDocument()

    await user.click(strip()[0]!)
    expect(detail()).toHaveTextContent('Monday · Today')
  })

  it('offers every session type for today and previews the revised effects', async () => {
    await renderApp('/training')
    await userEvent.click(within(detail()).getByRole('button', { name: /^Session for Monday/ }))
    const group = within(detail()).getByRole('group', { name: 'Session for Monday' })
    expect(within(group).getAllByRole('radio').map((r) => document.getElementById(r.getAttribute('aria-labelledby')!)!.textContent)).toEqual([
      'Easy run',
      'Intervals',
      'Hills',
      'Long run',
      'Strength',
      'Trail technique',
      'Rest',
    ])
    await userEvent.click(within(group).getByRole('radio', { name: 'Trail technique' }))
    // Chosen: the list closes and the choice shows with its results.
    expect(within(detail()).queryByRole('group', { name: 'Session for Monday' })).not.toBeInTheDocument()
    expect(effect('XP')).toBe('+11 | 0 → 11')
    expect(strip()[0]).toHaveAccessibleName('Monday, Trail technique, today')
    expect(within(detail()).getByRole('button', { name: 'Complete Trail technique' })).toBeInTheDocument()
  })

  it('previews Rest as −2 Fitness and −8 Fatigue', async () => {
    seedCareer(withAthlete(newGame(), { fatigue: 10 }))
    await renderApp('/training')
    await pick('Session for Monday', 'Rest')
    expect(effect('XP')).toBe('0 | 0 → 0')
    expect(effect('Fitness')).toBe('−2 | 20.0 → 18.0')
    expect(detail()).not.toHaveTextContent('Trains')
    expect(effect('Fatigue')).toBe('−8 | 10 → 2')
    expect(within(detail()).getByRole('button', { name: 'Take rest day (Mon)' })).toBeInTheDocument()
  })
})

describe('TrainingScreen — completing sessions', () => {
  beforeEach(() => {
    seedCareer()
  })

  it('completes today once and advances to the next day', async () => {
    const user = userEvent.setup()
    await renderApp('/training')
    await completeToday(user)

    expect(feedback()).toHaveTextContent('Monday complete: Easy run')
    expect(feedback()).toHaveTextContent('XP +9 · Fitness +0.5 · Fatigue +5')
    expect(strip()[0]).toHaveAccessibleName('Monday, Easy run, completed')
    expect(strip()[1]).toHaveAttribute('aria-current', 'date')
    expect(detail()).toHaveTextContent('Tuesday · Today')
    expect(readSave()!.state.athlete).toMatchObject({ xp: 9, fitness: 20.5, fatigue: 5 })
  })

  it('shows the result of a completed day when its tab is tapped', async () => {
    const user = userEvent.setup()
    await renderApp('/training')
    await completeToday(user)
    await user.click(strip()[0]!)
    expect(detail()).toHaveTextContent('Result: XP +9 · Fitness +0.5 · Fatigue +5')
    expect(within(detail()).queryByRole('button')).not.toBeInTheDocument()
  })

  it('does not complete two days from an accidental double tap', async () => {
    await renderApp('/training')
    const complete = within(detail()).getByRole('button', { name: 'Complete Easy run' })
    fireEvent.click(complete)
    // A second tap while the first is being saved does nothing.
    fireEvent.click(complete)
    // The same button now belongs to the next day, but pauses briefly.
    await waitFor(() => expect(complete).toHaveTextContent('Saved ✓'))
    expect(complete).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(complete)
    await waitFor(() => expect(readSave()!.state.week.currentDayIndex).toBe(1))
    expect(readSave()!.state.athlete.xp).toBe(9)

    // After the pause the next day can be completed normally.
    await act(() => new Promise((resolve) => setTimeout(resolve, 750)))
    expect(within(detail()).getByRole('button', { name: 'Complete Intervals' })).not.toHaveAttribute('aria-disabled')
  })

  it('announces a level up with the attribute points earned', async () => {
    seedCareer(withAthlete(newGame(), { xp: 91 }))
    const user = userEvent.setup()
    await renderApp('/training')
    await completeToday(user)
    // The level-up dialog says it (the day's box is gone, owner request 25 December 2026).
    const dialog = await screen.findByRole('dialog', { name: 'Level up!' })
    expect(dialog).toHaveTextContent('Hairstyle 2')
    expect(feedback()).not.toHaveTextContent('Level up')
  })

  it('celebrates a level up in a dialog with its rewards, closed with Continue', async () => {
    seedCareer(withAthlete(newGame(), { xp: 91 }))
    const user = userEvent.setup()
    await renderApp('/training')
    await completeToday(user)
    const dialog = await screen.findByRole('dialog', { name: 'Level up!' })
    expect(within(dialog).getByRole('heading', { name: 'Level up!' })).toHaveFocus()
    expect(dialog).toHaveTextContent('Level 1 → to Level 2')
    const rewards = within(within(dialog).getByRole('list', { name: 'Rewards' })).getAllByRole('listitem')
    expect(rewards.map((r) => r.textContent)).toEqual([
      '+2 attribute points to spend',
      '★New look: Hairstyle 2, Coral tank top',
    ])
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
    expect(screen.queryByRole('dialog', { name: 'Level up!' })).not.toBeInTheDocument()
  })

  it('takes the player to spend the new points from the level-up dialog', async () => {
    seedCareer(withAthlete(newGame(), { xp: 91 }))
    const user = userEvent.setup()
    await renderApp('/training')
    await completeToday(user)
    await user.click(within(await screen.findByRole('dialog', { name: 'Level up!' })).getByRole('button', { name: 'Spend points' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Attributes' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Level up!' })).not.toBeInTheDocument()
  })

  it('rolls over to a new week after Sunday and keeps progression', async () => {
    const user = userEvent.setup()
    await renderApp('/training')
    for (let day = 0; day < 7; day++) await completeToday(user)
    expect(feedback()).toHaveTextContent('Week 1 complete. Week 2 has started: Monday, Easy run.')
    expect(screen.getByRole('list', { name: 'Week 2 plan' })).toBeInTheDocument()
    expect(strip().filter((b) => b.getAttribute('aria-label')!.endsWith('completed'))).toHaveLength(0)
    expect(readSave()!.state.athlete).toMatchObject({ xp: 57, fitness: 22.75 })
  })

  it('persists edits and executions across a reload', async () => {
    const user = userEvent.setup()
    const first = await renderApp('/training')
    await completeToday(user)
    await pick('Session for Tuesday', 'Hills')
    first.unmount()

    await renderApp('/training')
    expect(strip()[0]).toHaveAccessibleName('Monday, Easy run, completed')
    expect(strip()[1]).toHaveAccessibleName('Tuesday, Hills, today')
  })

  it('resets the inactivity reference on every played day, Rest included', async () => {
    const user = userEvent.setup()
    await renderApp('/training')

    vi.setSystemTime(T0 + 5 * HOUR)
    await completeToday(user)
    expect(readSave()!.state.fitnessDecayReference).toBe(T0 + 5 * HOUR)

    await pick('Session for Tuesday', 'Rest')
    vi.setSystemTime(T0 + 9 * HOUR)
    await user.click(await within(detail()).findByRole('button', { name: 'Take rest day (Tue)' }, { timeout: 1500 }))
    expect(readSave()!.state.fitnessDecayReference).toBe(T0 + 9 * HOUR)
  })

  it('shows recovery Rest: Fitness kept after a training day, −2 for a second Rest in a row', async () => {
    const user = userEvent.setup()
    await renderApp('/training')
    // Default plan: Wednesday Rest after Tuesday Intervals; plan Thursday as Rest too.
    await user.click(screen.getByRole('button', { name: /^Wednesday/ }))
    expect(within(detail()).getByText(/Planned:/).parentElement).toHaveTextContent('Fitness 0')
    await user.click(screen.getByRole('button', { name: /^Monday/ }))
    await completeToday(user)
    await completeToday(user)
    expect(within(detail()).getByText(/Recovery rest after a training day: Fitness kept\./)).toBeInTheDocument()
    await completeToday(user)
    expect(readSave()!.state.athlete.fitness).toBe(20 + 0.5 + 0.75)
    await pick('Session for Thursday', 'Rest')
    expect(await within(detail()).findByText(/A second rest in a row: Fitness −2\./)).toBeInTheDocument()
  })

  it('announces the weekly Consistency when the week is completed', async () => {
    const user = userEvent.setup()
    await renderApp('/training')
    for (let day = 0; day < 6; day++) await completeToday(user)
    expect(feedback()).not.toHaveTextContent('Consistency')
    await completeToday(user)
    expect(feedback()).toHaveTextContent('Consistency +0.1 (week completed)')
    expect(readSave()!.state.athlete.attributes.consistency).toBe(16.1)
  })

  it('applies due decay before executing a session', async () => {
    const user = userEvent.setup()
    await renderApp('/training')
    vi.setSystemTime(T0 + 3 * 24 * HOUR + HOUR)
    await completeToday(user)
    // 20 − 2 (three full days, the first one free) + 0.5 (Easy run).
    expect(readSave()!.state.athlete.fitness).toBe(18.5)
    await user.click(screen.getByRole('button', { name: /^Notifications/ }))
    expect(within(screen.getByRole('dialog', { name: 'Inbox' })).getByText('Fitness −2: 2 days without playing, after the first free day.')).toBeInTheDocument()
  })
})

describe('TrainingScreen — injury', () => {
  it('warns in the day detail before an injuring session', async () => {
    seedCareer(withAthlete(newGame(), { fatigue: 92 }))
    await renderApp('/training')
    expect(effect('XP')).toBe('0 | 0 → 0')
    expect(effect('Fitness')).toBe('−15 | 20.0 → 5.0')
    expect(detail()).not.toHaveTextContent('Trains')
    expect(within(detail()).getByRole('alert')).toHaveTextContent(
      'Injury warning: Fatigue would reach 97 (above 95). Training anyway: no XP, −15 Fitness, 5 forced rest days.',
    )
    expect(within(detail()).getByRole('button', { name: 'Complete anyway — injury' })).toBeInTheDocument()

    // Switching to Rest removes the risk.
    await pick('Session for Monday', 'Rest')
    expect(within(detail()).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not warn when the session ends at exactly 95 Fatigue', async () => {
    seedCareer(withAthlete(newGame(), { fatigue: 90 }))
    await renderApp('/training')
    expect(within(detail()).queryByRole('alert')).not.toBeInTheDocument()
    expect(within(detail()).getByRole('button', { name: 'Complete Easy run' })).toBeInTheDocument()
  })

  it('injures the runner when trained anyway and locks 5 rest days', async () => {
    seedCareer(withAthlete(newGame(), { xp: 91, fitness: 40, fatigue: 92 }))
    const user = userEvent.setup()
    await renderApp('/training')
    await user.click(within(detail()).getByRole('button', { name: 'Complete anyway — injury' }))
    await confirmed()

    expect(feedback()).toHaveTextContent('Injured! Monday: Easy run')
    expect(feedback()).toHaveTextContent('XP 0 · Fitness −15 · Fatigue +5 · 5 forced rest days')
    expect(feedback()).not.toHaveTextContent('Level up')
    expect(strip()[0]).toHaveAccessibleName('Monday, Easy run, injured')
    expect(strip().slice(1, 6).map((b) => b.getAttribute('aria-label'))).toEqual([
      'Tuesday, Rest, today, forced rest',
      'Wednesday, Rest, planned, forced rest',
      'Thursday, Rest, planned, forced rest',
      'Friday, Rest, planned, forced rest',
      'Saturday, Rest, planned, forced rest',
    ])
    expect(readSave()!.state).toMatchObject({ athlete: { xp: 91, fitness: 25, fatigue: 97 }, forcedRestDays: 5 })

    // During forced rest the session is locked and each Rest day counts down (and costs 2 Fitness).
    expect(within(detail()).getByRole('button', { name: /^Session for Tuesday/ })).toBeDisabled()
    expect(detail()).toHaveTextContent('Injured: 5 forced rest days left. Session locked.')
    await completeToday(user)
    expect(detail()).toHaveTextContent('Injured: 4 forced rest days left. Session locked.')
    expect(readSave()!.state.athlete.fitness).toBe(23)
  })
})

describe('TrainingScreen — challenge completed', () => {
  it('celebrates an achievement level reached by the day, then closes with Continue', async () => {
    const user = userEvent.setup()
    // Week 4, Sunday: completing it finishes 4 training weeks (Dedicated, level 1).
    const base = newGame()
    seedCareer({
      ...base,
      week: {
        ...base.week,
        number: 4,
        currentDayIndex: 6,
        days: base.week.days.map((day, index) =>
          index < 6 ? { ...day, outcome: { xpGained: 0, fitnessChange: 0, fatigueChange: 0 } } : day,
        ),
      },
    })
    await renderApp('/training')
    await user.click(within(detail()).getByRole('button', { name: /^(Complete|Take rest day)/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Challenge completed!' })
    expect(dialog).toHaveTextContent('Dedicated · Level 1')
    expect(dialog).toHaveTextContent('You completed 4 training weeks.')
    expect(dialog).toHaveTextContent('Reward claimed')
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
    expect(screen.queryByRole('dialog', { name: 'Challenge completed!' })).not.toBeInTheDocument()
  })
})

describe('TrainingScreen — the coach weekly plan', () => {
  beforeEach(() => {
    seedCareer()
  })

  it('offers three plans, the advised one marked; Accept fills the week, which stays editable', async () => {
    await renderApp('/training')
    await userEvent.click(screen.getByRole('tab', { name: "Coach's plan" }))
    const card = screen.getByRole('region', { name: "Coach's plan" })
    const radios = within(card).getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual(['Load★', 'Pre-race', 'Recovery'])
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
    expect(within(card).getByText(/^Week end: Fitness [\d.]+ · Fatigue [\d.]+$/)).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: 'Accept' }))
    expect(screen.getByText('Plan: Load ✓')).toBeInTheDocument()
    expect(card).not.toHaveTextContent("Coach's plan")
    // Accepted: the week's end and Run the week stay (owner request, 26 December 2026).
    expect(within(card).getByText(/^Week end: Fitness [\d.]+ · Fatigue [\d.]+$/)).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Run the week' })).toBeEnabled()
    expect(strip()[2]!.getAttribute('aria-label')).toBe('Wednesday, Strength, planned')
    expect(readSave()!.state.week.coachPlan).toBe('load')

    // Changing a day by hand leaves the plan; the coach offers it again.
    await userEvent.click(strip()[2]!)
    await pick('Session for Wednesday', 'Rest')
    await userEvent.click(screen.getByRole('tab', { name: "Coach's plan" }))
    expect(screen.getByRole('region', { name: "Coach's plan" })).toBeInTheDocument()
  })
})

describe('TrainingScreen — accept and run the week', () => {
  beforeEach(() => {
    seedCareer()
  })

  it('runs every day left of the plan, ending as the card said', async () => {
    await renderApp('/training')
    await userEvent.click(screen.getByRole('tab', { name: "Coach's plan" }))
    const card = screen.getByRole('region', { name: "Coach's plan" })
    const end = within(card).getByText(/^Week end:/).textContent
    await userEvent.click(within(card).getByRole('button', { name: 'Accept and run' }))
    // Day by day, the days done get their checkmark and the card comes back for the new week.
    await waitFor(() => expect(strip()[0]!.getAttribute('aria-label')).toMatch(/completed$/), { timeout: 4000 })
    await waitFor(() => expect(readSave()!.state.week.number).toBe(2), { timeout: 12000 })
    const { athlete } = readSave()!.state
    expect(end).toContain(`Fatigue ${Math.round(athlete.fatigue)}`)
    await screen.findByRole('region', { name: "Coach's plan" }, { timeout: 4000 })
  }, 20000)

  it('opens on the plan from the second week, and a tap on a day goes to day by day', async () => {
    let state = newGame()
    for (let i = 0; i < 7; i++) state = execute(state).state
    seedCareer(state)
    await renderApp('/training')
    expect(screen.getByRole('tab', { name: "Coach's plan" })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('region', { name: "Coach's plan" })).toBeInTheDocument()
    await userEvent.click(strip()[2]!)
    expect(screen.getByRole('tab', { name: 'Day by day' })).toHaveAttribute('aria-selected', 'true')
    expect(document.getElementById('day-detail')).toHaveTextContent('Wednesday')
  }, 20000)
})

describe('TrainingScreen — the coach in the plan', () => {
  beforeEach(() => {
    seedCareer()
  })

  it('shows the coach next to the plan; tapping it opens the coaches, and the arrow comes back', async () => {
    const user = userEvent.setup()
    await renderApp('/training')
    await userEvent.click(screen.getByRole('tab', { name: "Coach's plan" }))
    const card = screen.getByRole('region', { name: "Coach's plan" })
    await user.click(within(card).getByRole('link', { name: /Chloé/ }))
    expect(screen.getByRole('heading', { level: 1, name: 'Coaches' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Training' })).toBeInTheDocument()
  })
})
