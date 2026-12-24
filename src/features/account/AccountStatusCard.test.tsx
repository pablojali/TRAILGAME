import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { newGame } from '../../test/gameFixtures'
import { renderApp, seedCareer } from '../../test/renderApp'
import { accountStatuses } from './accountStatus'

/** Account status in Settings (owner request, 24 December 2026). */
describe('account status', () => {
  const card = () => screen.getByRole('heading', { name: 'Account status' }).closest('article') as HTMLElement

  it('shows a Regular player', async () => {
    seedCareer(newGame())
    await renderApp('/settings')
    expect(within(card()).getByText('Regular player')).toBeInTheDocument()
    expect(within(card()).queryByText('Reward Freedom')).toBeNull()
  })

  it('shows a Trail Founder who is also a Trail Supporter, with Reward Freedom', async () => {
    seedCareer({ ...newGame(), account: { founder: true, packs: ['trail-supporter'] } })
    await renderApp('/settings')
    const status = within(card())
    expect(status.getByText('Trail Supporter')).toBeInTheDocument()
    expect(status.getByText('Trail Founder')).toBeInTheDocument()
    expect(status.queryByText('Regular player')).toBeNull()
    expect(status.getByText('Reward Freedom')).toBeInTheDocument()
    expect(status.getByText(/You signed up during the beta/)).toBeInTheDocument()
  })

  it('orders a runner card\'s statuses: Supporter, then Founder; Regular when neither', () => {
    expect(accountStatuses({})).toEqual(['regular'])
    expect(accountStatuses({ founder: true, supporter: true })).toEqual(['supporter', 'founder'])
  })
})
