import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMajorStore, readBody } from './majorRest'

const config = { url: 'https://db.test', anonKey: 'anon', serviceRoleKey: 'service' }

describe('major-ops database access', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reads an empty successful answer as nothing, not as an error', async () => {
    expect(await readBody(new Response(null, { status: 204 }))).toBeUndefined()
    expect(await readBody(new Response('', { status: 201 }))).toBeUndefined()
    expect(await readBody(new Response('[{"id":1}]', { status: 200 }))).toEqual([{ id: 1 }])
  })

  it('logs an admin action (201 with an empty body, return=minimal) without failing', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 201 }))
    vi.stubGlobal('fetch', fetch)
    const store = createSupabaseMajorStore(config)
    await expect(store.log(null, 'admin', 'config-set', {})).resolves.toBeUndefined()
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('gives the podium its faces once the category finished: a player\'s own, an NPC\'s made up (owner request, 30 November 2026)', async () => {
    const urls: string[] = []
    const answers: [RegExp, unknown][] = [
      [/major_participants\?event_id/, [{ id: 'p1', category_id: 'c1', slot: 1, plan: {} }]],
      [/major_categories/, [{ idx: 0, name: 'Band', phase: 'FINISHED', segment: 2, segments: 2, phase_ends_at: null }]],
      [
        /major_participants\?category_id/,
        [
          { slot: 1, kind: 'PLAYER', display_name: 'Me', country: null, level: 3, state: {}, npc_id: null, user_id: 'me' },
          { slot: 2, kind: 'PLAYER', display_name: 'Ana', country: null, level: 3, state: {}, npc_id: null, user_id: 'ana' },
          { slot: 3, kind: 'NPC', display_name: 'Bo.', country: 'FR', level: 4, state: {}, npc_id: 'npc-7', user_id: null },
        ],
      ],
      [/ranking_npcs/, [{ id: 'npc-7', sex: 'male' }]],
      [/careers/, [{ user_id: 'ana', athlete: { sex: 'female', appearance: { hair: 'natural', skin: 'tone-4', outfit: 'none' } } }]],
      [/./, []],
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(decodeURIComponent(url))
        return new Response(JSON.stringify(answers.find(([pattern]) => pattern.test(url))![1]), { status: 200 })
      }),
    )
    const view = await createSupabaseMajorStore(config).raceView('e1', 'me')
    expect(view!.runners.map((r) => r.face?.sex ?? null)).toEqual([null, 'female', 'male'])
    expect(view!.runners[1]!.face!.appearance).toEqual({ hair: 'natural', skin: 'tone-4', outfit: 'none' })
    // The NPC's face is the same every time.
    expect(view!.runners[2]!.face!.appearance).toEqual((await createSupabaseMajorStore(config).raceView('e1', 'me'))!.runners[2]!.face!.appearance)
    // The player's own career is not read for it.
    expect(urls.find((u) => u.includes('careers'))).not.toContain('"me"')
  })
})
