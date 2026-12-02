import { describe, expect, it } from 'vitest'
import { nextLevelName } from './campNames'

describe('nextLevelName', () => {
  it('raises the level number, in any language', () => {
    expect(nextLevelName('Sofa lvl2')).toBe('Sofa lvl3')
    expect(nextLevelName('Chimenea nv. 9')).toBe('Chimenea nv. 10')
  })

  it('a name without a number was level 1', () => {
    expect(nextLevelName('Mailbox')).toBe('Mailbox lvl2')
  })

  it('drops the + of earlier copies and keeps an empty translation empty', () => {
    expect(nextLevelName('Gear lvl2 + +')).toBe('Gear lvl3')
    expect(nextLevelName('Fogón +')).toBe('Fogón lvl2')
    expect(nextLevelName('')).toBe('')
    expect(nextLevelName(undefined)).toBe('')
  })
})
