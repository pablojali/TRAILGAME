import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RaceDemoScreen } from './RaceDemoScreen'

describe('RaceDemoScreen', () => {
  beforeEach(() => {
    // The test browser has no canvas drawing: the view simply does not start.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  })

  it('shows the view and a small debug panel: speed, the aid station and how often the picture loops', async () => {
    const user = userEvent.setup()
    render(<RaceDemoScreen />)
    expect(screen.getByRole('img', { name: 'Race seen from behind the runner' })).toBeInTheDocument()
    expect(screen.getByText(/Speed/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Run to the aid station/ })).toBeInTheDocument()
    expect(screen.getByText(/Picture loops every 5 m/)).toBeInTheDocument()
    for (const gone of [/Ground/, /Forest density/, /Runner size/, /Rival/, /Background/]) expect(screen.queryByText(gone)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Hide' }))
    expect(screen.queryByText(/Picture loops every/)).not.toBeInTheDocument()
  })
})
