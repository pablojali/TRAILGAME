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

  it('shows the view and a debug panel that adds and removes rivals', async () => {
    const user = userEvent.setup()
    render(<RaceDemoScreen />)
    expect(screen.getByRole('img', { name: 'Race seen from behind the runner' })).toBeInTheDocument()
    const cast = startingCast()
    expect(screen.getByText(`${cast} rivals`)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '+ rival' }))
    expect(screen.getByText(`${cast + 1} rivals`)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '− rival' }))
    await user.click(screen.getByRole('button', { name: '− rival' }))
    expect(screen.getByText(`${cast - 1} rivals`)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Hide' }))
    expect(screen.queryByRole('button', { name: '+ rival' })).not.toBeInTheDocument()
  })
})
