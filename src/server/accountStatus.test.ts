import { describe, expect, it, vi } from 'vitest'
import type { AccountStatus, GameState } from '../game-engine/gameState'
import { parseSave, SCHEMA_VERSION } from '../repositories/gameRepository'
import { newGame, T0 } from '../test/gameFixtures'
import type { CareerOpsStore, CareerRecord } from './careerOps'

// Account status (owner request, 24 December 2026): Trail Founder and the packs come from the
// database's profile, never from the client. The daily reward on (owner's values) for Reward Freedom.
vi.doMock('../data/economy.csv?raw', () => ({ default: 'key,value\ncoins_per_premium,100\ndaily_xp,10\ndaily_coins,20\ndaily_ad_coins,10\ndaily_ad_xp,10\n' }))
vi.resetModules()
const { handleCareerOp } = await import('./careerOps')

const NOW = T0 + 3_600_000
const op = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

function memoryStore(state: GameState, account: () => Promise<AccountStatus | null>) {
  let record: CareerRecord = { version: 1, schemaVersion: SCHEMA_VERSION, state: JSON.parse(JSON.stringify(state)) }
  const store: CareerOpsStore = {
    load: async () => structuredClone(record),
    operation: async () => null,
    account,
    async commit({ state: next }) {
      record = { version: record.version + 1, schemaVersion: SCHEMA_VERSION, state: JSON.parse(JSON.stringify(next)) }
      return { status: 'saved', version: record.version, response: {} }
    },
  }
  return { store, state: () => record.state as GameState }
}

const deps = (store: CareerOpsStore) => ({ store, authenticate: async () => 'ana', now: () => NOW })
const daily = (n: number, snapshot?: GameState) => ({ action: 'daily-claim', operationId: op(n), baseVersion: 1, ...(snapshot ? { snapshot } : {}) })

describe('account status on the server', () => {
  it('copies the profile\'s status into the career, and Reward Freedom adds the daily extra without a video', async () => {
    const memory = memoryStore(newGame(), async () => ({ founder: true, packs: ['reward-freedom'] }))
    const response = await handleCareerOp('t', daily(1), deps(memory.store))
    expect(response.body).toMatchObject({ ok: true, result: { xp: 10, coins: 20, freedom: { coins: 10, xp: 10 } } })
    expect(memory.state().account).toEqual({ founder: true, packs: ['reward-freedom'] })
    expect(memory.state().coins).toBe(newGame().coins + 30)
  })

  it('never takes the status from the client', async () => {
    const memory = memoryStore(newGame(), async () => ({}))
    const cheat: GameState = { ...newGame(), account: { founder: true, packs: ['trail-supporter'] } }
    const response = await handleCareerOp('t', daily(2, cheat), deps(memory.store))
    expect(response.body).toMatchObject({ ok: true, result: { xp: 10, coins: 20 } })
    expect(memory.state().account).toBeUndefined()
    expect(memory.state().coins).toBe(newGame().coins + 20)
  })

  it('keeps the saved status when the profile cannot be read', async () => {
    const saved: GameState = { ...newGame(), account: { founder: true } }
    const memory = memoryStore(saved, async () => {
      throw new Error('down')
    })
    await handleCareerOp('t', daily(3), deps(memory.store))
    expect(memory.state().account).toEqual({ founder: true })
  })
})

describe('account status in saves', () => {
  const save = (account: unknown) => JSON.stringify({ schemaVersion: SCHEMA_VERSION, state: { ...newGame(), account } })
  it('keeps it, drops unknown packs, and older saves load without it', () => {
    expect(parseSave(save({ founder: true, packs: ['trail-supporter'] }), T0)).toMatchObject({ state: { account: { founder: true, packs: ['trail-supporter'] } } })
    const odd = parseSave(save({ founder: 'yes', packs: ['gold'] }), T0)
    expect(odd && 'state' in odd ? odd.state.account : 'unreadable').toBeUndefined()
    const old = parseSave(JSON.stringify({ schemaVersion: SCHEMA_VERSION, state: newGame() }), T0)
    expect(old && 'state' in old ? old.state.account : 'unreadable').toBeUndefined()
  })
})
