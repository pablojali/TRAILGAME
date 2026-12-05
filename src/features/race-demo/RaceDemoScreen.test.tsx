import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RaceDemoScreen } from './RaceDemoScreen'
import { startingCast } from './simulation'

describe('RaceDemoScreen', () => {
  beforeEach(() => {
    // The test browser has no canvas drawing: the view simply does not start.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  })

  it('shows the view and a debug panel without clip or add-rival controls; the photo grounds keep five rivals', async () => {
    const user = userEvent.setup()
    render(<RaceDemoScreen />)
    expect(screen.getByRole('img', { name: 'Race seen from behind the runner' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ rival' })).not.toBeInTheDocument()
    expect(screen.queryByText('Background')).not.toBeInTheDocument()
    const rivals = () => screen.getAllByRole('option').filter((o) => o.closest('label')?.textContent?.startsWith('Rival')).length
    expect(rivals()).toBe(startingCast())
    await user.selectOptions(screen.getByRole('combobox', { name: /Ground/ }), 'eye')
    expect(screen.getByText(/Picture loops every 5 m/)).toBeInTheDocument()
    expect(rivals()).toBe(5)
    await user.click(screen.getByRole('button', { name: 'Hide' }))
    expect(screen.queryByText(/Picture loops every/)).not.toBeInTheDocument()
  })
})
