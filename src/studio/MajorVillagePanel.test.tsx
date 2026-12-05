import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_VILLAGE, parseVillage } from '../features/majors/village/village'
import { parseDoc } from './csvDoc'
import type { Workspace } from './model'
import { logoFile, VILLAGE_DATA_PATH, villageUpload, workspaceVillage } from './village'

vi.mock('./github', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./github')>()),
  listFolder: async () => [],
}))
vi.mock('./media', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./media')>()),
  photoJpeg: async (file: Blob) => file,
  fileBase64: async () => 'AAAA',
}))

const { MajorVillagePanel } = await import('./MajorVillagePanel')

const EQUIPMENT = parseDoc(`id,name,type,level,price,pack
gels-and-bars,Gels & bars,nutrition,,10,3
poles,Poles,poles,10,0,
utmb-shirt,UTMB shirt,shirt,1,40,
`)

function Harness({ onWs }: { onWs(ws: Workspace): void }) {
  const [ws, setWs] = useState({ uploads: {}, docs: { equipment: EQUIPMENT } } as unknown as Workspace)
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
    expect(data.actions).toEqual({ expo: ['shop'], social: ['chat'], podium: ['podium'], info: ['info'] })
    expect(parseVillage({ actions: { social: ['chat', 'shop', 'dance'] } }).actions.social).toEqual(['shop', 'chat'])
    expect(parseVillage({ shop: ['gels-and-bars', 'no-such-item', 'gels-and-bars'] }).shop).toEqual(['gels-and-bars'])
    const ws = { uploads: { [VILLAGE_DATA_PATH]: villageUpload(data) } } as unknown as Workspace
    expect(workspaceVillage(ws)).toEqual(data)
  })

  it("chooses a place's actions and the shop's items, new race shirts included", async () => {
    const user = userEvent.setup()
    let last: Workspace | null = null
    render(<Harness onWs={(ws) => (last = ws)} />)
    // The Expo sells gels and poles (published); a race shirt added in this visit is put on sale, the poles taken off.
    expect(screen.getByRole('checkbox', { name: 'Sell Poles in the village' })).toBeChecked()
    await user.click(screen.getByRole('checkbox', { name: 'Sell UTMB shirt in the village' }))
    await user.click(screen.getByRole('checkbox', { name: 'Sell Poles in the village' }))
    expect(workspaceVillage(last!).shop).toEqual(['gels-and-bars', 'utmb-shirt'])
    // The Social area gets the shop too, after its chat.
    await user.click(screen.getByRole('button', { name: 'Social' }))
    await user.click(screen.getByRole('checkbox', { name: 'Shop (buy items)' }))
    expect(workspaceVillage(last!).actions.social).toEqual(['shop', 'chat'])
    await user.click(screen.getByRole('checkbox', { name: "Chat (the Major's public chat)" }))
    expect(workspaceVillage(last!).actions.social).toEqual(['shop'])
  })

  it('moves a place and adds a sponsor to it, saved as the village file', async () => {
    const user = userEvent.setup()
    let last: Workspace | null = null
    render(<Harness onWs={(ws) => (last = ws)} />)
    await user.click(screen.getByRole('button', { name: 'Podium' }))
    expect(screen.getByRole('button', { name: 'Podium' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText('Podium x'), { target: { value: '0.5' } })
    // Only x changes; y stays where the published village file has it (the owner moves places in Studio).
    expect(workspaceVillage(last!).spots.podium).toEqual({ x: 0.5, y: DEFAULT_VILLAGE.spots.podium.y })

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
    fireEvent.change(screen.getByLabelText('Podium x'), { target: { value: String(DEFAULT_VILLAGE.spots.podium.x) } })
    expect(last!.uploads[VILLAGE_DATA_PATH]).toBeUndefined()
  })

  it('takes a photo for each of the four places, all shown together (owner request, 5 December 2026)', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn()
    const user = userEvent.setup()
    let last: Workspace | null = null
    render(<Harness onWs={(ws) => (last = ws)} />)
    const file = new File(['x'], 'place.jpg', { type: 'image/jpeg' })
    for (const place of ['Expo', 'Social', 'Podium', 'Race info']) {
      await user.upload(screen.getByLabelText(`Upload ${place} photo`), file)
      await screen.findByLabelText(`Change ${place} photo`)
    }
    expect(Object.keys(last!.uploads).sort()).toEqual(['assets/ui/village/expo.jpg', 'assets/ui/village/info.jpg', 'assets/ui/village/podium.jpg', 'assets/ui/village/social.jpg'])
    expect(screen.getByRole('group', { name: 'Podium photo or video' }).querySelector('img')).toHaveAttribute('src', 'blob:preview')
  })
})
