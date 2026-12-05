import { describe, expect, it } from 'vitest'
import { artUrl } from './assets'
import { backLayers, drawnFrames, frameArt, strideFrames, topRow } from './backSprites'
import { coverRect, playbackRate } from './videoBackdrop'
import { EYE_CYCLE, EYE_GROWTH, EYE_TREELINE_SHARE, eyePictureIsFull, eyePlacement, eyeZoom, treelineZoom } from './eyeTrail'
import { sponsorKey } from './aidStation'
import { decorKey, groundLine, hasTransparency, levelFor, opaqueBounds } from './decorArt'
import { whiteToAlpha } from './sceneArt'
import { depthAlpha, FAR_Z, gapToZ, makeCamera, NEAR_Z, PLAYER_Z, project, RUNNER_HEIGHT } from './projection'
import { advanceGait, frameIndex, runnerPose, STANDING, strideAt, strideHz } from './runnerRig'
import { GAP_MAX, GAP_MIN, headFor, kitsFor, packAt, packKits, PLAYER_APPEARANCE, RaceSimulation, startingCast, SEGMENT_SECONDS, segmentRemaining, segmentSpeed } from './simulation'
import type { RaceViewRunner } from './types'
import { DecorPool, laneOf, syncRunners, type ShownRunner } from './world'

const look = { skin: 'tone-1', hair: 'short-dark', shirt: 'red', shorts: 'black', shoes: 'white', pack: null }

describe('race back view: projection', () => {
  const camera = makeCamera(400, 800)

  it('draws farther things smaller and nearer the horizon', () => {
    const near = project(camera, 1, 5)
    const far = project(camera, 1, 50)
    expect(far.scale).toBeLessThan(near.scale)
    expect(far.y).toBeLessThan(near.y)
    expect(far.y).toBeGreaterThan(camera.horizonY)
    // Sideways offsets shrink towards the vanishing point.
    expect(far.x - 200).toBeLessThan(near.x - 200)
  })

  it('puts a rival ahead farther away than the player, and one behind closer to the camera', () => {
    expect(gapToZ(-10)).toBe(PLAYER_Z + 10)
    expect(gapToZ(1)).toBeLessThan(PLAYER_Z)
  })

  it('frames the player with the head where asked and the bottom edge cutting the legs', () => {
    const framing = { headTop: 0.7, cutAt: 0.55 }
    const cam = makeCamera(400, 800, framing)
    expect(project(cam, 0, cam.playerZ, RUNNER_HEIGHT).y).toBeCloseTo(0.7 * 800)
    expect(project(cam, 0, cam.playerZ, 0.55).y).toBeCloseTo(800)
    // A bigger runner on screen means a closer player.
    expect(makeCamera(400, 800, { headTop: 0.5, cutAt: 0.55 }).playerZ).toBeLessThan(cam.playerZ)
    expect(gapToZ(-10, cam.playerZ)).toBe(cam.playerZ + 10)
  })

  it('fades things in from the horizon and out before the lens, so nothing pops', () => {
    expect(depthAlpha(FAR_Z)).toBe(0)
    expect(depthAlpha(FAR_Z * 0.5)).toBe(1)
    expect(depthAlpha(NEAR_Z)).toBe(0)
    expect(depthAlpha(FAR_Z * 0.9)).toBeGreaterThan(0)
  })
})

describe('race back view: scenery pool', () => {
  it('keeps the same pieces and sends the ones passed back towards the horizon', () => {
    const pool = new DecorPool()
    const pieces = [...pool.items]
    for (let odometer = 0; odometer < 500; odometer += 0.7) {
      pool.update(odometer)
      for (const item of pool.items) expect(item.at - odometer).toBeGreaterThan(NEAR_Z * 0.5 - 0.01)
    }
    expect(pool.items).toHaveLength(pieces.length)
    pool.items.forEach((item, i) => expect(item).toBe(pieces[i]))
  })
})

describe('race back view: rivals', () => {
  const runner = (id: string, gapMetros: number): RaceViewRunner => ({ id, gapMetros, appearance: look })

  it('fades a new rival in and a removed one out, then forgets it', () => {
    const shown = new Map<string, ShownRunner>()
    syncRunners(shown, [runner('a', -30)], 0.1)
    expect(shown.get('a')!.presence).toBeGreaterThan(0)
    expect(shown.get('a')!.presence).toBeLessThan(1)
    for (let i = 0; i < 10; i++) syncRunners(shown, [runner('a', -30)], 0.1)
    expect(shown.get('a')!.presence).toBe(1)
    syncRunners(shown, [], 0.1)
    expect(shown.get('a')!.leaving).toBe(true)
    for (let i = 0; i < 10; i++) syncRunners(shown, [], 0.1)
    expect(shown.has('a')).toBe(false)
  })

  it('eases a jump in the gap instead of jumping', () => {
    const shown = new Map<string, ShownRunner>()
    syncRunners(shown, [runner('a', -50)], 1 / 60)
    syncRunners(shown, [runner('a', 0)], 1 / 60)
    const gap = shown.get('a')!.gap
    expect(gap).toBeLessThan(-45)
    for (let i = 0; i < 240; i++) syncRunners(shown, [runner('a', 0)], 1 / 60)
    expect(Math.abs(shown.get('a')!.gap)).toBeLessThan(0.1)
  })

  it('keeps every rival off the centre of the trail, on a steady side', () => {
    for (const id of ['a', 'b', 'rival-1', 'rival-22']) {
      expect(Math.abs(laneOf(id))).toBeGreaterThanOrEqual(0.45)
      expect(laneOf(id)).toBe(laneOf(id))
    }
  })
})

describe('race back view: runner animation', () => {
  it('stands still at speed 0 and swings the arms in opposition when running', () => {
    expect(strideHz(0)).toBe(0)
    const gait = { phase: 0, intensity: 0 }
    for (let i = 0; i < 60; i++) advanceGait(gait, 0, 1 / 60)
    const still = runnerPose(gait.phase, gait.intensity)
    for (const key of ['bob', 'sway', 'roll', 'armL', 'armR'] as const) expect(Math.abs(still[key])).toBe(Math.abs(STANDING[key]))
    expect(still.legL.lift + still.legR.lift).toBe(0)
    const pose = runnerPose(Math.PI / 2, 1)
    expect(pose.armL).toBeCloseTo(-pose.armR)
    expect(pose.legR.lift).toBeGreaterThan(0)
    expect(pose.legL.lift).toBe(0)
  })
})

describe('race back view: runner art', () => {
  const files = new Set(['runner/bodies/men_body_tone2_f1', 'runner/bodies/men_body_tone2_f2', 'runner/clothing/lvl1_women_shirt', 'runner/heads/lvl1_men_head_tone2'])
  const has = (key: string) => files.has(key)

  it('shares the stride evenly among the frames, in order, and shows the fists at the waist when standing', () => {
    const quarter = Math.PI / 2
    expect([1, 2, 3, 4].map((q) => frameIndex(strideAt(q * quarter), 4))).toEqual([0, 1, 2, 3])
    expect([0, 1, 2, 3, 4, 5].map((n) => frameIndex(n / 6, 6))).toEqual([0, 1, 2, 3, 4, 5])
    expect(runnerPose(quarter, 1).stride).toBeCloseTo(0)
    expect(runnerPose(quarter, 0).stride).toBeNull()
    expect(frameIndex(null, 4)).toBe(1)
    expect(frameIndex(null, 6)).toBe(2)
    expect(frameIndex(0.7, 1)).toBe(0)
  })

  it('mirrors a half stride of 2 or 3 drawn frames, and uses 4 or more as the whole stride', () => {
    const body = 'runner/bodies/men_body_tone2'
    expect(drawnFrames(body, has)).toBe(2)
    expect(strideFrames(2)).toBe(4)
    expect(strideFrames(3)).toBe(6)
    expect(strideFrames(4)).toBe(4)
    expect(strideFrames(0)).toBe(1)
    expect(frameArt(body, 0, 4, has)).toEqual({ key: `${body}_f1`, mirror: false })
    expect(frameArt(body, 1, 4, has)).toEqual({ key: `${body}_f2`, mirror: false })
    expect(frameArt(body, 2, 4, has)).toEqual({ key: `${body}_f1`, mirror: true })
    expect(frameArt(body, 3, 4, has)).toEqual({ key: `${body}_f2`, mirror: true })
    const three = (key: string) => /_f[123]$/.test(key)
    expect([3, 4, 5].map((f) => frameArt('b', f, 6, three))).toEqual([1, 2, 3].map((n) => ({ key: `b_f${n}`, mirror: true })))
    expect(frameArt('runner/clothing/lvl1_women_shirt', 3, 4, has)).toEqual({ key: 'runner/clothing/lvl1_women_shirt', mirror: false })
    expect(frameArt('runner/clothing/none', 0, 4, has)).toBeNull()
  })

  it('draws the shoes over the body and under the shirt, one picture per frame, mirrored like the body', () => {
    const files = new Set(['runner/bodies/women_body_tone1_f1', 'runner/footwear/lvl1_women_shoes_f1', 'runner/footwear/lvl1_women_shoes_f2', 'runner/clothing/lvl2_women_shirt_f1'])
    const has = (key: string) => files.has(key)
    const look = { sex: 'women' as const, skin: 'tone-1', hair: 'none', shirt: 'lvl2_women_shirt', shorts: 'black', shoes: 'lvl1_women_shoes', pack: null }
    expect(backLayers(look, has)).toEqual(['runner/bodies/women_body_tone1', 'runner/footwear/lvl1_women_shoes', 'runner/clothing/lvl2_women_shirt'])
    expect(frameArt('runner/footwear/lvl1_women_shoes', 2, 4, has)).toEqual({ key: 'runner/footwear/lvl1_women_shoes_f1', mirror: true })
  })

  it('stacks body, shirt, pack and hair, lends another tone while one has no body, and leaves out what has no art', () => {
    const look = { sex: 'men' as const, skin: 'tone-4', hair: 'lvl1_men_head_tone2', shirt: 'lvl1_women_shirt', shorts: 'black', shoes: 'grey', pack: 'lvl1_men_back' }
    expect(backLayers(look, has)).toEqual(['runner/bodies/men_body_tone2', 'runner/clothing/lvl1_women_shirt', 'runner/heads/lvl1_men_head_tone2'])
    expect(backLayers({ ...look, sex: 'women' }, has)?.[0]).toBe('runner/bodies/men_body_tone2')
    expect(backLayers(look, () => false)).toBeNull()
  })

  it('finds the top of the head as the first row with an opaque pixel', () => {
    const width = 3
    const height = 4
    const data = new Uint8ClampedArray(width * height * 4)
    expect(topRow(data, width, height)).toBe(-1)
    data[(2 * width + 1) * 4 + 3] = 255
    data[(3 * width + 0) * 4 + 3] = 255
    expect(topRow(data, width, height)).toBe(2)
  })

  it('bounces lowest when the heel is up (frame 1) and highest in between', () => {
    expect(runnerPose(Math.PI / 2, 1).bob).toBeCloseTo(0)
    expect(runnerPose(Math.PI, 1).bob).toBeGreaterThan(0.04)
  })

  it('reads the owner\'s three drawn frames as a stride of six', () => {
    for (const tone of [1, 2, 3, 4]) expect(strideFrames(drawnFrames(`runner/bodies/men_body_tone${tone}`, (key) => artUrl(key) !== undefined))).toBe(6)
  })

  it('finds the owner\'s first body in the art folder', () => {
    expect(backLayers({ sex: 'men', skin: 'tone-2', hair: 'natural', shirt: 'none', shorts: 'black', shoes: 'grey', pack: null })).toEqual(['runner/bodies/men_body_tone2'])
    // The player's shoes and pack are the first the owner has uploaded, if any: the test must not
    // depend on which art is in the folder. Back to front: body, shoes, shirt, pack, hair.
    const layers = backLayers(PLAYER_APPEARANCE)!
    expect(layers[0]).toBe('runner/bodies/men_body_tone3')
    expect(layers.at(-1)).toBe('runner/heads/lvl1_men_head_tone3')
    const shirt = layers.indexOf('runner/clothing/lvl3_men_shirt')
    expect(shirt).toBeGreaterThan(0)
    expect(layers.slice(1, shirt).every((layer) => layer.startsWith('runner/footwear/lvl'))).toBe(true)
    expect(layers.slice(shirt + 1, -1).every((layer) => layer.startsWith('runner/accessories/lvl'))).toBe(true)
  })
})

describe('race back view: simulated race', () => {
  it('adds and removes rivals, and keeps their gaps in range', () => {
    const sim = new RaceSimulation(3, 2)
    expect(sim.ids).toHaveLength(2)
    for (let i = 0; i < 8; i++) sim.add()
    expect(sim.state().runners).toHaveLength(10)
    sim.remove()
    sim.remove('rival-1')
    expect(sim.ids).toHaveLength(8)
    expect(sim.ids).not.toContain('rival-1')
    for (let i = 0; i < 60 * 120; i++) sim.step(1 / 60)
    for (const r of sim.state().runners) {
      expect(r.gapMetros).toBeGreaterThanOrEqual(GAP_MIN)
      expect(r.gapMetros).toBeLessThanOrEqual(GAP_MAX)
    }
  })

  it('starts with the whole cast: one rival for each sex and skin tone, all close ahead', () => {
    const runners = new RaceSimulation().state().runners
    expect(runners).toHaveLength(startingCast())
    expect(runners.length).toBeGreaterThanOrEqual(8)
    expect(new Set(runners.map((r) => `${r.appearance.sex}-${r.appearance.skin}`)).size).toBe(8)
    for (const r of runners) {
      expect(r.gapMetros).toBeLessThan(0)
      expect(r.gapMetros).toBeGreaterThan(-45)
    }
  })

  it('sorts kits by level, lvl2 before lvl10', () => {
    const levels = kitsFor('footwear', 'women').map((name) => Number(/^lvl(\d+)/.exec(name)![1]))
    expect(levels).toEqual([...levels].sort((a, b) => a - b))
  })

  it('dresses the starting cast in every shirt and every pair of shoes of each sex', () => {
    const looks = new RaceSimulation().state().runners.map((r) => r.appearance)
    for (const sex of ['men', 'women'] as const) {
      const worn = looks.filter((l) => l.sex === sex).flatMap((l) => backLayers(l) ?? [])
      for (const shirt of kitsFor('clothing', sex)) expect(worn).toContain(`runner/clothing/${shirt}`)
      for (const shoes of kitsFor('footwear', sex)) expect(worn).toContain(`runner/footwear/${shoes}`)
    }
  })

  it('runs a mixed field: half the rivals are women, each in a tank top of their sex', () => {
    const sim = new RaceSimulation(3, 4)
    const looks = sim.state().runners.map((r) => r.appearance)
    expect(looks.map((l) => l.sex)).toEqual(['men', 'women', 'men', 'women'])
    for (const look of looks) {
      const layers = backLayers(look)
      expect(layers?.[0]).toBe(`runner/bodies/${look.sex}_body_${look.skin.replace('-', '')}`)
      expect(layers?.some((layer) => layer.startsWith('runner/clothing/') && layer.includes(`_${look.sex}_shirt`))).toBe(true)
    }
  })

  it('holds a rival at the gap the debug slider sets, until it is let go', () => {
    const sim = new RaceSimulation(3, 1)
    const [id] = sim.ids
    sim.setGap(id!, -4)
    for (let i = 0; i < 120; i++) sim.step(1 / 60)
    expect(sim.gapOf(id!)).toBe(-4)
    sim.setGap(id!, null)
    sim.speed = 6
    for (let i = 0; i < 120; i++) sim.step(1 / 60)
    expect(sim.gapOf(id!)).toBeGreaterThan(-4)
  })
})

describe('race back view: decor art', () => {
  it('cuts a picture to its opaque pixels', () => {
    // 4 × 3 picture with two opaque pixels at (1, 0) and (2, 1) and a faint one at (3, 2).
    const data = new Uint8ClampedArray(4 * 3 * 4)
    data[(0 * 4 + 1) * 4 + 3] = 255
    data[(1 * 4 + 2) * 4 + 3] = 200
    data[(2 * 4 + 3) * 4 + 3] = 10
    expect(opaqueBounds(data, 4, 3)).toEqual({ x: 1, y: 0, width: 2, height: 2 })
    expect(opaqueBounds(new Uint8ClampedArray(16), 2, 2)).toBeNull()
  })

  it('draws a decor picture from the smallest halving still as tall as it is shown', () => {
    const levels = [{ height: 512 }, { height: 256 }, { height: 128 }, { height: 64 }]
    expect(levelFor(levels, 100)?.height).toBe(128)
    expect(levelFor(levels, 128)?.height).toBe(128)
    expect(levelFor(levels, 10)?.height).toBe(64)
    expect(levelFor(levels, 900)?.height).toBe(512)
  })

  it('cuts off a clump of soil drawn at a tree\'s foot, and leaves a plain foot alone', () => {
    // 20 × 100: a trunk 4 px wide down to row 90, then a clump 16 px wide.
    const tree = (clump: boolean) => {
      const data = new Uint8ClampedArray(20 * 100 * 4)
      for (let y = 0; y < 100; y++) {
        const half = y < 90 || !clump ? 2 : 8
        for (let x = 10 - half; x < 10 + half; x++) data[(y * 20 + x) * 4 + 3] = 255
      }
      return data
    }
    const box = { x: 0, y: 0, width: 20, height: 100 }
    expect(groundLine(tree(true), 20, box)).toBe(90)
    expect(groundLine(tree(false), 20, box)).toBe(100)
  })

  it('tells a cut-out (some pixel see-through) from a photo with no transparency', () => {
    expect(hasTransparency([10, 20, 30, 255, 10, 20, 30, 0])).toBe(true)
    expect(hasTransparency([10, 20, 30, 255, 10, 20, 30, 250])).toBe(false)
  })

  it('uses a drawn variant for every item of a kind, and the placeholder for kinds with no art', () => {
    const keys = (prefix: string) => ['decor/pine-0', 'decor/rock-0', 'decor/rock-2'].filter((k) => k.startsWith(prefix))
    expect(decorKey('pine', 0, keys)).toBe('decor/pine-0')
    expect(decorKey('pine', 2, keys)).toBe('decor/pine-0')
    expect(decorKey('rock', 2, keys)).toBe('decor/rock-2')
    expect(decorKey('rock', 1, keys)).toBe('decor/rock-2')
    expect(decorKey('grass', 0, keys)).toBeNull()
  })
})

describe('race back view: scene art', () => {
  it('turns a white background into transparency and keeps what is painted over it', () => {
    // White, a pure dark green, and a mist: half-transparent grey over white.
    const data = [255, 255, 255, 255, 20, 60, 30, 255, 191, 191, 191, 255]
    whiteToAlpha(data)
    expect(data[3]).toBe(0)
    // Laid back over white, every pixel gives the original.
    const overWhite = (i: number) => [0, 1, 2].map((c) => Math.round((data[i + c]! * data[i + 3]!) / 255 + 255 * (1 - data[i + 3]! / 255)))
    expect(overWhite(4).every((v, c) => Math.abs(v - [20, 60, 30][c]!) <= 1)).toBe(true)
    expect(overWhite(8).every((v) => Math.abs(v - 191) <= 1)).toBe(true)
    expect(data[11]).toBe(64)
  })
})

describe('race back view: a segment to the aid station', () => {
  it('runs at the starting speed, then brakes evenly to a stop at the table after 6 seconds', () => {
    expect(SEGMENT_SECONDS).toBe(6)
    expect(segmentSpeed(3, 0)).toBe(3)
    expect(segmentSpeed(3, 4)).toBe(3)
    expect(segmentSpeed(3, 6)).toBe(0)
    // The distance left is what the speed still covers: it falls as the runner runs.
    let left = segmentRemaining(3, 0)
    for (let t = 0; t < 6; t += 0.01) left -= segmentSpeed(3, t) * 0.01
    expect(left).toBeCloseTo(0, 1)
    expect(segmentRemaining(3, 6)).toBe(0)
  })

  it('shows the aid station ahead, stops beside it and leaves it at the old speed', () => {
    const sim = new RaceSimulation(3, 2)
    sim.speed = 3.5
    expect(sim.state().aidStation).toBeNull()
    sim.startSegment()
    expect(sim.phase).toBe('segment')
    const start = sim.state().aidStation!
    expect(start.label).toBe('PA 1')
    expect(start.ahead).toBeGreaterThan(15)
    for (let i = 0; i < 6 * 60 + 5; i++) sim.step(1 / 60)
    expect(sim.phase).toBe('aid-station')
    expect(sim.speed).toBe(0)
    expect(sim.state().aidStation!.ahead).toBe(0)
    sim.leaveAidStation()
    expect(sim.phase).toBe('running')
    expect(sim.speed).toBe(3.5)
    sim.startSegment()
    expect(sim.state().aidStation!.label).toBe('PA 2')
  })
})

describe('race back view: hair and the player\'s pack', () => {
  it('gives the player the first men\'s pack and women rivals the hair of their skin tone', () => {
    expect(PLAYER_APPEARANCE.pack).toBe(packKits('men')[0] ?? null)
    for (const r of new RaceSimulation().state().runners) {
      if (r.appearance.sex !== 'women') continue
      const tone = Number(r.appearance.skin.replace('tone-', ''))
      if (headFor('women', tone, 0)) expect(r.appearance.hair).toMatch(new RegExp(`_women_head_tone${tone}$`))
    }
  })
})

describe('race back view: packs', () => {
  it('puts a pack on two rivals of each sex in three, going round the packs drawn', () => {
    expect(packAt([], 1)).toBeNull()
    expect(packAt(['a'], 0)).toBeNull()
    expect([1, 2, 3, 4, 5].map((k) => packAt(['a', 'b', 'c'], k))).toEqual(['a', 'b', null, 'c', 'a'])
  })

  it('puts every pack of each sex on someone in the starting cast', () => {
    const looks = new RaceSimulation().state().runners.map((r) => r.appearance)
    for (const sex of ['men', 'women'] as const) {
      const worn = new Set(looks.filter((l) => l.sex === sex).map((l) => l.pack))
      for (const pack of packKits(sex)) expect(worn).toContain(pack)
    }
  })

  it('dresses men and women of the starting cast in the owner\'s pack, over the shirt and under the hair', () => {
    expect(packKits('men')).toContain('lvl1_men_back')
    // Each sex wears its own pack, or borrows the other's while it has none.
    for (const sex of ['men', 'women'] as const) for (const pack of packKits(sex)) expect(pack.includes(`_${sex}_back`) || !packKits(sex).some((p) => p.includes(`_${sex}_back`))).toBe(true)
    const looks = new RaceSimulation().state().runners.map((r) => r.appearance)
    for (const sex of ['men', 'women'] as const) {
      const worn = looks.filter((l) => l.sex === sex && l.pack)
      expect(worn.length).toBeGreaterThan(0)
      const layers = backLayers(worn[0]!)!
      expect(layers.indexOf(`runner/accessories/${worn[0]!.pack}`)).toBeGreaterThan(layers.findIndex((l) => l.startsWith('runner/clothing/')))
    }
  })
})

describe('race back view: sponsors at the aid station', () => {
  it('finds a sponsor logo by the sponsor name, in lower case with dashes and no accents', () => {
    expect(sponsorKey('Agua Andina')).toBe('scene/sponsors/agua-andina')
    expect(sponsorKey('  Café  Montaña 2026! ')).toBe('scene/sponsors/cafe-montana-2026')
  })

  it('gives the aid station the race sponsors', () => {
    const sim = new RaceSimulation(3, 1)
    sim.startSegment()
    expect(sim.state().aidStation?.sponsors).toEqual({ main: 'Main sponsor', second: '2nd sponsor' })
  })
})

describe('race back view: layers with fewer frames than the body', () => {
  it('uses a lone _f1 in every frame, unmirrored, and the nearest earlier frame otherwise', () => {
    const one = new Set(['runner/accessories/lvl2_men_back_f1'])
    for (let frame = 0; frame < 6; frame++) {
      expect(frameArt('runner/accessories/lvl2_men_back', frame, 6, (k) => one.has(k))).toEqual({ key: 'runner/accessories/lvl2_men_back_f1', mirror: false })
    }
    const two = new Set(['runner/clothing/x_f1', 'runner/clothing/x_f2'])
    const has = (k: string) => two.has(k)
    expect(frameArt('runner/clothing/x', 2, 6, has)).toEqual({ key: 'runner/clothing/x_f2', mirror: false })
    expect(frameArt('runner/clothing/x', 5, 6, has)).toEqual({ key: 'runner/clothing/x_f2', mirror: true })
    expect(frameArt('runner/clothing/x', 4, 6, has)).toEqual({ key: 'runner/clothing/x_f2', mirror: true })
  })
})

describe('race back view: a clip as the background', () => {
  it('plays the clip faster or slower with the runner, within a smooth range, and stops it at a standstill', () => {
    expect(playbackRate(3.2)).toBe(1)
    expect(playbackRate(1.6)).toBe(0.5)
    expect(playbackRate(20)).toBe(2.5)
    expect(playbackRate(0.3)).toBe(0.25)
    expect(playbackRate(0)).toBe(0)
  })

  it('covers the screen without stretching, and moves up or down to line up the horizon', () => {
    expect(coverRect(1920, 1080, 960, 540)).toEqual({ x: 0, y: 0, width: 960, height: 540 })
    const tall = coverRect(1920, 1080, 400, 800)
    expect(tall.height).toBe(800)
    expect(tall.x).toBeLessThan(0)
    // Moved down by a tenth of the screen, it still covers it from top to bottom.
    const moved = coverRect(1920, 1080, 960, 540, 0.1)
    expect(moved.y).toBeLessThanOrEqual(0)
    expect(moved.y + moved.height).toBeGreaterThanOrEqual(540)
    expect(moved.y).toBeGreaterThan(coverRect(1920, 1080, 960, 540, -0.1).y)
  })
})

describe('eye-level trail', () => {
  it('grows the picture over a cycle and starts again, the next start fading in at the end', () => {
    const most = EYE_GROWTH
    expect(eyeZoom(0)).toEqual({ zoom: 1, next: 1 / most, fade: 0 })
    const mid = eyeZoom(EYE_CYCLE / 2)
    expect(mid.zoom).toBeCloseTo(Math.sqrt(most))
    expect(mid.fade).toBe(0)
    const end = eyeZoom(EYE_CYCLE * 0.999)
    expect(end.zoom).toBeCloseTo(most, 2)
    expect(end.next).toBeCloseTo(1, 2)
    expect(end.fade).toBeCloseTo(1, 2)
    expect(eyeZoom(EYE_CYCLE * 3 + 0.2).zoom).toBeCloseTo(eyeZoom(0.2).zoom)
    // A longer cycle grows as much, over more metres.
    expect(eyeZoom(5, 10).zoom).toBeCloseTo(Math.sqrt(most))
  })

  it('puts the vanishing point on the horizon and covers the screen below it', () => {
    for (const [w, h] of [[1280, 720], [390, 844]] as const) {
      const cam = makeCamera(w, h)
      const place = eyePlacement(cam, 1024, 581)
      expect(place.x).toBe(w / 2)
      expect(place.y).toBe(cam.horizonY)
      expect(place.x - place.vanishX * place.scale).toBeLessThanOrEqual(0)
      expect(place.x + (1024 - place.vanishX) * place.scale).toBeGreaterThanOrEqual(w)
      expect(place.y + (581 - place.vanishY) * place.scale).toBeGreaterThanOrEqual(h)
    }
  })

  it('takes a picture whose horizon is below its top edge as the whole view, and covers the screen above it too', () => {
    expect(eyePictureIsFull({ x: 0.5, y: 0.01 })).toBe(false)
    const vanish = { x: 0.5, y: 0.4 }
    expect(eyePictureIsFull(vanish)).toBe(true)
    for (const [w, h] of [[1280, 720], [390, 844]] as const) {
      const cam = makeCamera(w, h)
      const place = eyePlacement(cam, 1376, 1268, vanish)
      expect(place.y - place.vanishY * place.scale).toBeLessThanOrEqual(0)
      expect(place.y + (1268 - place.vanishY) * place.scale).toBeGreaterThanOrEqual(h)
    }
  })

  it('brings the tree line nearer by a share of the trail, easing back as the next start fades in', () => {
    expect(treelineZoom(1, 0)).toBe(1)
    expect(treelineZoom(1.4, 0)).toBeCloseTo(1 + 0.4 * EYE_TREELINE_SHARE)
    expect(treelineZoom(EYE_GROWTH, 1)).toBe(1)
  })
})
