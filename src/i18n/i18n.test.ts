import { describe, expect, it } from 'vitest'
import { ordinal } from '../features/races/raceText'
import { detectLocale, MESSAGES, translate, type Locale } from './i18n'

const placeholders = (message: unknown): string[] =>
  [...JSON.stringify(message).matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).filter((v, i, a) => a.indexOf(v) === i).sort()

describe('languages (owner request, 4 November 2026)', () => {
  it('every language has every English text, with the same placeholders, and nothing extra', () => {
    for (const locale of Object.keys(MESSAGES) as Locale[]) {
      const messages = MESSAGES[locale]
      expect(Object.keys(messages).sort(), locale).toEqual(Object.keys(MESSAGES.en).sort())
      for (const [key, english] of Object.entries(MESSAGES.en)) {
        expect(placeholders(messages[key]), `${locale} ${key}`).toEqual(placeholders(english))
        expect(typeof messages[key], `${locale} ${key}`).toBe(typeof english)
      }
    }
  })

  it('fills placeholders, picks plural forms and formats numbers per language', () => {
    expect(translate('en', 'common.coins', { count: 1 })).toBe('1 coin')
    expect(translate('en', 'common.coins', { count: 1240 })).toBe('1,240 coins')
    expect(translate('es', 'common.coins', { count: 1240 })).toBe('1240 monedas')
    expect(translate('de', 'common.coins', { count: 12400 })).toBe('12.400 Münzen')
    expect(translate('fr', 'equipment.youNeed', { coins: translate('fr', 'common.coins', { count: 5 }) })).toContain('5 pièces')
  })

  it('takes the first browser language the game has, else English', () => {
    expect(detectLocale(['es-AR', 'en'])).toBe('es')
    expect(detectLocale(['pt-BR', 'it-IT'])).toBe('it')
    expect(detectLocale(['pt-BR', 'ru'])).toBe('en')
  })

  it('has Traditional Chinese and Japanese (owner request, 21 December 2026), for every Chinese browser', () => {
    expect(detectLocale(['ja-JP'])).toBe('ja')
    expect(detectLocale(['zh-TW'])).toBe('zh-Hant')
    expect(detectLocale(['zh-CN', 'en'])).toBe('zh-Hant')
    expect(translate('zh-Hant', 'common.coins', { count: 1240 })).toBe('1,240 金幣')
    expect(translate('ja', 'inbox.race.body', { position: ordinal(3, 'ja'), field: 30, points: 12 })).toBe('30 人中 3 位 · ランキング 12 ポイント')
    expect(translate('zh-Hant', 'inbox.race.body', { position: ordinal(3, 'zh-Hant'), field: 30, points: 12 })).toBe('30 人中第 3 名 · 12 排名積分')
  })
})

describe('years in texts (owner report, 24 December 2026)', () => {
  it('are written without a thousands separator, other numbers keep theirs', () => {
    expect(translate('en', 'ranking.season', { season: 12, year: 2026 })).toBe('Season 12 · 2026')
    expect(translate('es', 'ranking.season', { season: 12, year: 2026 })).toBe('Temporada 12 · 2026')
    expect(translate('de', 'result.rankingValue', { points: 1500, season: 12, year: 2026 })).toContain('2026')
    expect(translate('en', 'result.rankingValue', { points: 1500, season: 12, year: 2026 })).toContain('1,500')
  })
})
