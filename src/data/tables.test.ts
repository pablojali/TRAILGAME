import { describe, expect, it, vi } from 'vitest'
import { avatarFile, filesForSex } from '../components/avatar/avatarArt'
import { parseLevels } from '../domain/athlete/levels'
import { parseRaceField } from '../domain/races/raceField'
import { parseRankingTable } from '../domain/ranking/ranking'
import { parseRaces } from '../domain/races/races'
import { ACHIEVEMENT_IDS, parseAchievementTable } from '../game-engine/achievements'
import { consumableKinds, parseEquipment } from '../domain/equipment/items'
import { parseCampCatalog } from '../domain/basecamp/catalog'
import { parseEconomy } from '../domain/economy/premium'
import { parseWearBands, parseWearKm } from '../domain/equipment/wear'

// The real tables, not the test copies other tests use (src/test/setup.ts).
vi.unmock('./equipment.csv?raw')
vi.unmock('./levels.csv?raw')
vi.unmock('./race_field.csv?raw')
vi.unmock('./achievements.csv?raw')
vi.unmock('./ranking_points.csv?raw')
vi.unmock('./races.csv?raw')
vi.unmock('./basecamp.csv?raw')
vi.unmock('./basecamp_exclusive.csv?raw')
vi.unmock('./economy.csv?raw')
vi.unmock('./wear_km.csv?raw')
vi.unmock('./wear_bands.csv?raw')
const { default: equipmentCsv } = await import('./equipment.csv?raw')
const { default: levelsCsv } = await import('./levels.csv?raw')
const { default: raceFieldCsv } = await import('./race_field.csv?raw')
const { default: achievementsCsv } = await import('./achievements.csv?raw')
const { default: rankingCsv } = await import('./ranking_points.csv?raw')
const { default: racesCsv } = await import('./races.csv?raw')
const { default: basecampCsv } = await import('./basecamp.csv?raw')
const { default: exclusiveCsv } = await import('./basecamp_exclusive.csv?raw')
const { default: economyCsv } = await import('./economy.csv?raw')
const { default: wearKmCsv } = await import('./wear_km.csv?raw')
const { default: wearBandsCsv } = await import('./wear_bands.csv?raw')
const CAMP_SOURCES = import.meta.glob('/assets/ui/basecamp/source/*/*.{png,jpg,jpeg,webp}')

const THUMBNAILS = import.meta.glob('/assets/ui/{thumbnails,equipment}/*.{webp,png,jpg,jpeg}')
const hasThumbnail = (file: string, sex: 'male' | 'female') =>
  filesForSex(file, sex).some((name) => `/assets/ui/thumbnails/${name}` in THUMBNAILS || `/assets/ui/equipment/${name}` in THUMBNAILS)

/**
 * The owner's tables (src/data/*.csv, 3 November 2026) are free to change: these checks only make
 * sure the game can read them and that every file they name exists.
 */
describe("owner's tables", () => {
  it('levels.csv is a valid levels table', () => {
    expect(parseLevels(levelsCsv).length).toBeGreaterThan(1)
  })

  it('basecamp.csv is a valid Base Camp catalog with every picture uploaded', () => {
    const missing = [...parseCampCatalog(basecampCsv), ...parseCampCatalog(exclusiveCsv, { exclusive: true })].filter(
      (item) => !['png', 'jpg', 'jpeg', 'webp'].some((ext) => `/assets/ui/basecamp/source/${item.scene}/${item.art}.${ext}` in CAMP_SOURCES),
    )
    expect(missing.map((item) => item.id)).toEqual([])
  })

  it('economy.csv sets the Premium Coin rate', () => {
    expect(parseEconomy(economyCsv).coinsPerPremium).toBeGreaterThan(0)
  })

  it('the equipment-wear tables are valid: wear_speed, wear_km.csv and wear_bands.csv (brief B-6a)', () => {
    expect(parseEconomy(economyCsv).wearSpeed).toBeGreaterThanOrEqual(0)
    expect(Object.keys(parseWearKm(wearKmCsv)).length).toBeGreaterThan(0)
    expect(parseWearBands(wearBandsCsv).length).toBeGreaterThan(0)
  })

  it('races.csv is a valid race catalog', () => {
    expect(parseRaces(racesCsv).length).toBeGreaterThan(0)
  })

  it('ranking_points.csv is a valid ranking table with a difficulty for every race of races.csv', () => {
    const ids = parseRaces(racesCsv).map((race) => race.id)
    const table = parseRankingTable(rankingCsv, ids)
    expect(Object.keys(table.raceDifficulty).sort()).toEqual(parseRaces(racesCsv).map((race) => race.id).sort())
  })

  it('achievements.csv has valid levels for every achievement', () => {
    expect([...parseAchievementTable(achievementsCsv).keys()].sort()).toEqual([...ACHIEVEMENT_IDS].sort())
  })

  it('race_field.csv has one valid row per race category', () => {
    expect(Object.keys(parseRaceField(raceFieldCsv)).sort()).toEqual(['elite', 'mountain', 'open', 'trail'])
  })

  it('equipment.csv is a valid equipment table whose files exist, with the starting shoes and gels and bars for sale', () => {
    const items = parseEquipment(equipmentCsv)
    for (const item of items) {
      for (const sex of ['male', 'female'] as const) {
        if (item.avatarLayer) expect(avatarFile(item.avatarLayer, sex), `${item.id}: avatar_layer ${item.avatarLayer} (${sex})`).toBeDefined()
        if (item.thumbnail) expect(hasThumbnail(item.thumbnail, sex), `${item.id}: thumbnail ${item.thumbnail} (${sex})`).toBe(true)
      }
      if (item.price !== null) expect(item.price, item.id).toBeGreaterThanOrEqual(0)
    }
    // The starting shoes (every career owns them), and something that refills gels and bars.
    expect(items.map((item) => item.id)).toContain('starter-shoes')
    const refills = items.flatMap((item) => consumableKinds(item))
    expect(refills).toEqual(expect.arrayContaining(['gel', 'bar']))
    // Texts in other languages (owner request, 5 November 2026) are read from the _es, _fr… columns.
    expect(items.find((item) => item.id === 'starter-shoes')?.translations?.es?.name).toBeTruthy()
  })
})

describe('translations in the owner tables (23 December 2026)', () => {
  // The Studio used to fill a new item's translations with "New item" in each language; after the
  // English name was changed they stayed, so players saw "Artículo nuevo" in the shop.
  const PLACEHOLDER = /^(new item|art[ií]culo nuevo|nouvel article|nuovo articolo|neuer artikel|新物品|新しいアイテム)$/i
  const files = import.meta.glob('./*.csv', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

  it('has no "New item" placeholder left in any language', () => {
    const left: string[] = []
    for (const [file, text] of Object.entries(files)) {
      const lines = text.split(/\r?\n/).filter((line) => line && !line.startsWith('#'))
      const header = lines[0]!.split(',')
      for (const line of lines.slice(1)) {
        line.split(',').forEach((cell, i) => {
          if (PLACEHOLDER.test(cell.trim())) left.push(`${file} ${line.split(',')[0]} ${header[i]}`)
        })
      }
    }
    expect(left).toEqual([])
  })
})
