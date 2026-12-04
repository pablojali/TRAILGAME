import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { parseVillage } from '../features/majors/village/village'
import type { Workspace } from './model'
import { logoFile, VILLAGE_DATA_PATH, villageUpload, workspaceVillage } from './village'

vi.mock('./github', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./github')>()),
  listFolder: async () => [],
}))

const { MajorVillagePanel } = await import('./MajorVillagePanel')

function Harness({ onWs }: { onWs(ws: Workspace): void }) {
  const [ws, setWs] = useState({ uploads: {} } as unknown as Workspace)
  return (
    <MajorVillagePanel
      token="t"
      ws={ws}
      setWs={(next) => {
        setWs(next)
        onWs(next)
      }}
    />
  )
}

describe('Trail Studio · Major Village (owner request, 4 December 2026)', () => {
  it('reads what the owner saved, keeping the defaults for anything missing or wrong', () => {
    const data = parseVillage({ spots: { expo: { x: 2, y: 0.5 }, social: 'x' }, sponsors: { podium: [{ name: 'Trail Co', url: 'https://trail.co', logo: 'trail-co.png' }, { name: '' }, 3] } })
    expect(data.spots.expo).toEqual({ x: 1, y: 0.5 })
    expect(data.spots.social).toEqual({ x: 0.38, y: 0.68 })
    expect(data.sponsors).toEqual({ podium: [{ name: 'Trail Co', url: 'https://trail.co', logo: 'trail-co.png' }] })
    expect(logoFile('Montaña Pro!')).toBe('montana-pro.png')
    const ws = { uploads: { [VILLAGE_DATA_PATH]: villageUpload(data) } } as unknown as Workspace
    expect(workspaceVillage(ws)).toEqual(data)
  })

  it('moves a place and adds a sponsor to it, saved as the village file', async () => {
    const user = userEvent.setup()
    let last: Workspace | null = null
    render(<Harness onWs={(ws) => (last = ws)} />)
    await user.click(screen.getByRole('button', { name: 'Podium' }))
    expect(screen.getByRole('button', { name: 'Podium' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText('Podium x'), { target: { value: '0.5' } })
    expect(workspaceVillage(last!).spots.podium).toEqual({ x: 0.5, y: 0.56 })

    await user.click(screen.getByRole('button', { name: '+ Add sponsor' }))
    const row = within(screen.getByRole('table'))
    fireEvent.change(row.getByLabelText('Sponsor name'), { target: { value: 'Trail Co' } })
    fireEvent.change(row.getByLabelText('Sponsor link'), { target: { value: 'trail.co' } })
    expect(screen.getByText(/Not a full https:\/\/ address/)).toBeInTheDocument()
    fireEvent.change(row.getByLabelText('Sponsor link'), { target: { value: 'https://trail.co' } })
    expect(workspaceVillage(last!).sponsors).toEqual({ podium: [{ name: 'Trail Co', url: 'https://trail.co' }] })
    expect(last!.uploads[VILLAGE_DATA_PATH]!.label).toBe('Major Village: places and sponsors')

    // Back as published: nothing left to propose.
    await user.click(row.getByRole('button', { name: 'Remove' }))
    fireEvent.change(screen.getByLabelText('Podium x'), { target: { value: '0.62' } })
    expect(last!.uploads[VILLAGE_DATA_PATH]).toBeUndefined()
  })
})
