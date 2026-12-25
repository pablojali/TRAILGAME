import { describe, expect, it, vi } from 'vitest'

// The owner's real table, for this file only (the tests' fixture has no cabin posters).
vi.doMock('../../data/basecamp.csv?raw', async () => ({ default: ((await vi.importActual('../../data/basecamp.csv?raw')) as { default: string }).default }))
vi.resetModules()
const { getCampItem, isDrawnOver } = await import('./catalog')

const item = (id: string) => {
  const found = getCampItem(id)
  if (!found) throw new Error(`no piece ${id}`)
  return found
}

describe('pieces of a cabin family (owner report, 25 December 2026)', () => {
  it('a poster drawn for one cabin goes with that cabin only, at every level of it', () => {
    // interior-41: the Stone cabin's Poster lvl1; interior-43: its Poster lvl2.
    for (const poster of ['interior-41', 'interior-43']) {
      expect(isDrawnOver(item(poster), item('interior-3'))).toBe(true) // Stone Cabin
      expect(isDrawnOver(item(poster), item('interior-9'))).toBe(true) // Stone Fireplace lvl2
      expect(isDrawnOver(item(poster), item('interior-1'))).toBe(false) // Wood Cabin
      expect(isDrawnOver(item(poster), item('interior-2'))).toBe(false) // Beach Cabin
    }
    expect(isDrawnOver(item('interior-40'), item('interior-2'))).toBe(true) // Beach poster, Beach Cabin
    expect(isDrawnOver(item('interior-42'), item('interior-1'))).toBe(true) // Wood poster, Wood Cabin
  })
})
