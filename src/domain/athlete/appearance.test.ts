import { describe, expect, it } from 'vitest'
import {
  appearanceForSex,
  appearanceUnlocks,
  generatedAppearance,
  isAppearanceUnlocked,
  outfitLabel,
  outfits,
  outfitUnlockLevel,
  bodyId,
  defaultAppearance,
  hairStyleLabel,
  hairStyles,
  hairUnlockLevel,
  parseAppearance,
  SKIN_TONES,
} from './appearance'

describe('appearance', () => {
  it('offers one body per skin tone (3 women, 4 men), the basic head, and no shirt or the sex\'s shirts', () => {
    expect(SKIN_TONES.female).toEqual(['tone-1', 'tone-2', 'tone-3', 'tone-4'])
    expect(SKIN_TONES.male).toEqual(['tone-1', 'tone-2', 'tone-3', 'tone-4'])
    for (const sex of ['female', 'male'] as const) {
      for (const skin of SKIN_TONES[sex]) expect(hairStyles(sex, skin)[0]).toBe('natural')
    }
    expect(hairStyleLabel('female', 'natural')).toBe('Basic')
    expect(outfits('male')).toEqual(['none', 'shirt-l1-01', 'shirt-l2-01', 'shirt-l3-01', 'shirt-l3-02'])
    expect(outfits('female')).toEqual(['none', 'shirt-l1-01', 'shirt-l2-01', 'shirt-l3-01'])
    expect(outfitLabel('male', 'none')).toBe('No shirt')
    expect(outfitLabel('male', 'shirt-l1-01')).toBe('Charcoal T-shirt')
    expect(outfitLabel('female', 'shirt-l1-01')).toBe('Blue tank top')
  })

  it('unlocks shirts at the level in their file name (owner art, 31 October 2026)', () => {
    expect(outfitUnlockLevel('male', 'none')).toBe(1)
    expect(outfitUnlockLevel('male', 'shirt-l1-01')).toBe(1)
    expect(outfitUnlockLevel('male', 'shirt-l2-01')).toBe(2)
    expect(outfitUnlockLevel('female', 'shirt-l3-01')).toBe(3)
    expect(isAppearanceUnlocked({ hair: 'natural', skin: 'tone-1', outfit: 'shirt-l3-02' }, 2, 'male')).toBe(false)
    expect(isAppearanceUnlocked({ hair: 'natural', skin: 'tone-1', outfit: 'shirt-l3-02' }, 3, 'male')).toBe(true)
    expect(appearanceUnlocks(1, 3, 'male', 'tone-4')).toEqual(['Hairstyle 2', 'Hairstyle 3', 'Navy T-shirt', 'Burgundy T-shirt', 'Green T-shirt'])
    expect(appearanceUnlocks(1, 2, 'female', 'tone-1')).toEqual(['Hairstyle 2', 'Coral tank top'])
    expect(appearanceUnlocks(3, 20, 'male', 'tone-4')).toEqual(['Hairstyle 4', 'Hairstyle 5'])
  })

  it('keeps a saved shirt of the runner\'s sex and gives retired T-shirts the level-1 shirt', () => {
    expect(parseAppearance({ hair: 'natural', skin: 'tone-1', outfit: 'shirt-l3-02' }, 'male').outfit).toBe('shirt-l3-02')
    // Women have no second level-3 shirt.
    expect(parseAppearance({ hair: 'natural', skin: 'tone-1', outfit: 'shirt-l3-02' }, 'female').outfit).toBe('none')
    // The white and dyed T-shirts were replaced by the owner's shirts (31 October 2026).
    for (const outfit of ['white-tshirt', 'tshirt-red', 'tshirt-black']) {
      expect(parseAppearance({ hair: 'natural', skin: 'tone-1', outfit }, 'male').outfit).toBe('shirt-l1-01')
      expect(parseAppearance({ hair: 'natural', skin: 'tone-1', outfit }, 'female').outfit).toBe('shirt-l1-01')
    }
    expect(parseAppearance({ hair: 'natural', skin: 'tone-1', outfit: 'cape' }, 'male').outfit).toBe('none')
  })

  it('defaults to the basic head, tone 2, no shirt', () => {
    expect(defaultAppearance()).toEqual({ hair: 'natural', skin: 'tone-2', outfit: 'none' })
    expect(defaultAppearance()).toEqual({ hair: 'natural', skin: 'tone-2', outfit: 'none' })
  })

  it('names the body artwork by sex and tone', () => {
    expect(bodyId('female', 'tone-3')).toBe('female-3')
    expect(bodyId('male', 'tone-4')).toBe('male-4')
  })

  it('offers the current head art (owner art, October and November 2026)', () => {
    // The women's heads of 13 November 2026 (second Studio batch): levels 2, 3, 5 and 8, not in every tone.
    expect(hairStyles('female', 'tone-1')).toEqual(['natural', 'head-l1-01', 'head-l2-01', 'head-l3-01', 'head-l5-01', 'head-l8-01'])
    expect(hairStyles('female', 'tone-2')).toEqual(['natural', 'head-l1-01', 'head-l2-01', 'head-l3-01', 'head-l5-01', 'head-l8-01'])
    expect(hairStyles('female', 'tone-3')).toEqual(['natural', 'head-l1-01', 'head-l2-01', 'head-l3-01', 'head-l5-01', 'head-l8-01'])
    expect(hairStyles('female', 'tone-4')).toEqual(['natural', 'head-l1-01', 'head-l2-01', 'head-l3-01', 'head-l5-01', 'head-l8-01'])
    // The men's heads of 13 November 2026 (levels 2, 3, 5 and 8), in all four tones.
    for (const skin of SKIN_TONES.male) expect(hairStyles('male', skin)).toEqual(['natural', 'head-l1-01', 'head-l2-01', 'head-l3-01', 'head-l5-01', 'head-l8-01'])
    expect(hairStyleLabel('male', 'head-l8-01')).toBe('Hairstyle 5')
    expect(hairUnlockLevel('male', 'head-l8-01')).toBe(8)
    expect(hairStyleLabel('female', 'head-l1-01')).toBe('Hairstyle 1')
    expect(hairStyleLabel('female', 'head-l5-01')).toBe('Hairstyle 4')
    expect(hairStyleLabel('female', 'head-l8-01')).toBe('Hairstyle 5')
    expect(hairUnlockLevel('female', 'head-l5-01')).toBe(5)
    expect(isAppearanceUnlocked({ hair: 'head-l1-01', skin: 'tone-1', outfit: 'none' }, 1, 'female')).toBe(true)
    expect(isAppearanceUnlocked({ hair: 'head-l5-01', skin: 'tone-3', outfit: 'none' }, 4, 'female')).toBe(false)
    expect(appearanceUnlocks(4, 5, 'female', 'tone-3')).toEqual(['Hairstyle 4'])
    expect(appearanceUnlocks(4, 5, 'female', 'tone-2')).toEqual(['Hairstyle 4'])
    // Every women's hairstyle now has art in the four tones (14 November 2026).
    expect(appearanceUnlocks(7, 8, 'female', 'tone-3')).toEqual(['Hairstyle 5'])
    expect(appearanceUnlocks(7, 8, 'female', 'tone-2')).toEqual(['Hairstyle 5'])
  })

  it('loads saves with heads that no longer exist as the basic head', () => {
    // Heads removed by the owner on 30 October 2026, possibly chosen in existing careers.
    for (const hair of ['head-l1-03', 'head-l1-05', 'head-l2-02', 'head-l2-03']) {
      expect(parseAppearance({ hair, skin: 'tone-2', outfit: 'none' }, 'female').hair).toBe('natural')
    }
    expect(parseAppearance({ hair: 'head-l1-02', skin: 'tone-2', outfit: 'none' }, 'male').hair).toBe('natural')
    // Hairstyle 2 of Level 1 became Levels 2 and 8 art (owner, 14 November 2026): a save keeping it gets the basic head.
    expect(parseAppearance({ hair: 'head-l1-02', skin: 'tone-2', outfit: 'none' }, 'female').hair).toBe('natural')
    expect(parseAppearance({ hair: 'head-l2-01', skin: 'tone-2', outfit: 'none' }, 'female').hair).toBe('head-l2-01')
    expect(appearanceForSex({ hair: 'head-l2-01', skin: 'tone-4', outfit: 'none' }, 'female').hair).toBe('head-l2-01')
  })

  it('keeps a valid tone when the sex changes', () => {
    // Both sexes have tones 1–4 since 13 November 2026 (the women's tone 4 body).
    expect(appearanceForSex({ hair: 'natural', skin: 'tone-4', outfit: 'shirt-l1-01' }, 'female')).toEqual({
      hair: 'natural',
      skin: 'tone-4',
      outfit: 'shirt-l1-01',
    })
    expect(appearanceForSex({ hair: 'natural', skin: 'tone-1', outfit: 'none' }, 'male').skin).toBe('tone-1')
  })

  it('reads older or invalid saved appearances field by field, never failing', () => {
    // Stage A placeholder values (hairstyles and the "basic" kit) no longer exist.
    expect(parseAppearance({ hair: 'ponytail', skin: 'tone-4', outfit: 'basic' }, 'female')).toEqual({
      hair: 'natural',
      skin: 'tone-4',
      outfit: 'none',
    })
    expect(parseAppearance({ hair: 'natural', skin: 'tone-4', outfit: 'shirt-l2-01' }, 'male')).toEqual({
      hair: 'natural',
      skin: 'tone-4',
      outfit: 'shirt-l2-01',
    })
    expect(parseAppearance(undefined, 'male')).toEqual(defaultAppearance())
    expect(parseAppearance({ skin: 'blue' }, 'female')).toEqual(defaultAppearance())
  })

  it('has no shoes: shoes are equipment, not appearance', () => {
    expect(Object.keys(defaultAppearance()).sort()).toEqual(['hair', 'outfit', 'skin'])
  })
})

describe('generatedAppearance (owner request, 30 November 2026)', () => {
  it('gives a made-up runner a look of its sex, always the same for the same seed', () => {
    for (const sex of ['male', 'female'] as const) {
      const look = generatedAppearance('npc-12', sex, 5)
      expect(generatedAppearance('npc-12', sex, 5)).toEqual(look)
      expect(SKIN_TONES[sex]).toContain(look.skin)
      expect(hairStyles(sex, look.skin)).toContain(look.hair)
      expect(outfits(sex)).toContain(look.outfit)
    }
  })
})
