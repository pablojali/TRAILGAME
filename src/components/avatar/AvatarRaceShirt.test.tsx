import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

// A race shirt of the table, drawn with art the game has (owner request, 4 December 2026).
vi.mock('../../domain/equipment/items', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../domain/equipment/items')>()
  const shirt = { ...original.getEquipmentItem('hydration-backpack')!, id: 'race-shirt', slot: 'shirt' as const, raceEffect: undefined, avatarLayer: 'accessories/lvl1_{sex}_back_01.webp' }
  return { ...original, getEquipmentItem: (id: string) => (id === 'race-shirt' ? shirt : original.getEquipmentItem(id)) }
})

const { Avatar } = await import('./Avatar')

describe('Avatar race shirt', () => {
  it("is worn in place of the runner's own shirt", () => {
    const { container } = render(<Avatar sex="female" appearance={{ hair: 'natural', skin: 'tone-2', outfit: 'shirt-l1-01' }} equipment={['race-shirt']} />)
    const layers = [...container.querySelectorAll('[data-layer]')].map((el) => el.getAttribute('data-layer'))
    expect(layers).toEqual(['body', 'race-shirt'])
  })
})
