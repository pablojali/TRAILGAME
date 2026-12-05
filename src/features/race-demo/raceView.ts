import { ArtLibrary, artUrl, makeBackdrop, makeDecorSprites, makeForestBand } from './assets'
import { backLayers, SpriteCache } from './backSprites'
import { AID_CLEAR, drawAidStation } from './aidStation'
import { DecorArt } from './decorArt'
import { EYE_CYCLE, EYE_VANISH, eyePictureIsFull, eyePlacement, eyeZoom, treelineZoom } from './eyeTrail'
import { SceneArt } from './sceneArt'
import { VideoBackdrop } from './videoBackdrop'
import { drawRunner } from './drawRunner'
import { bendAt, clamp01, DEFAULT_FRAMING, depthAlpha, FAR_Z, gapToZ, makeCamera, NEAR_Z, project, trailCenter, type Camera, type Framing } from './projection'
import { advanceGait, runnerPose, STANDING, type Pose } from './runnerRig'
import type { RaceViewAidStation, RaceViewSource, RunnerAppearance } from './types'
import { DecorPool, syncRunners, VARIANTS, type Decor, type ShownRunner } from './world'

/**
 * The race back view on a 2D canvas (owner brief, 24 November 2026). Layers, back to front: sky and
 * mountains (fixed, a little drift on bends), the far forest (slow drift), the ground and the trail
 * running to the vanishing point, then scenery, rivals and the player sorted by depth so nearer
 * things cover farther ones. Nothing is created per frame: the scenery is a fixed pool, the sort
 * reuses one list.
 */

const TRAIL_HALF = 0.85
const TRAIL_STEPS = 36
/** Every this many metres a faint band crosses the trail, so the eye feels it moving. */
const BAND_EVERY = 2.5
/** Metres of ground one width of the owner's meadow tile covers (the photo and its mirror image). */
const MEADOW_TILE = 6
/**
 * Metres the photo trail spans across: the photo, seen from above, 14 m wide, the trail (about
 * 1.2 m wide) in its middle; it repeats along the trail, and side by side beyond 7 m each way.
 */
const PHOTO_TILE = 14
/** On the photo trail the runners keep this share of their usual distance from the trail's middle. */
const PHOTO_LANE_SHARE = 0.35
/** Metres one width of the owner's trail tile covers: the photo spans a little more than the trail. */
const TRAIL_TILE = 4.8
/** The ground textures fade from full (nearer than this) to the plain colour (beyond the far one), metres. */
const GROUND_FADE_NEAR = 25
const GROUND_FADE_FAR = 70
/** Grass tufts drawn at each tree's foot, when the owner has drawn grass. */
const TUFTS_PER_TREE = 3
/** Beyond this depth (metres) a tree's tufts are too small to see, and are not drawn. */
const TUFTS_UP_TO = 25

/** Trees are gone by this depth (metres), fading in from a little further. */
const DECOR_TREE_FADE = 4.5

/**
 * On the eye-level picture, trees stand at least this far (m) from the trail and are gone by the
 * second depth: near the camera they would stand on the picture's own grass and rocks.
 */
const EYE_TREE_SIDE = 5
const EYE_TREE_FADE = 9

/** The shadow under each kind of scenery: its width (a share of the piece's) and darkness. */
const DECOR_SHADOW: Partial<Record<Decor['kind'], { width: number; alpha: number }>> = {
  pine: { width: 0.6, alpha: 0.75 },
  bush: { width: 1, alpha: 0.75 },
  rock: { width: 1.1, alpha: 0.8 },
}

/** A soft round shadow: dark in the middle, fading to nothing at the edge. */
function makeShadow(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const g = c.getContext('2d')
  if (!g) return null
  const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(20, 16, 10, 0.8)')
  gradient.addColorStop(0.55, 'rgba(20, 16, 10, 0.45)')
  gradient.addColorStop(1, 'rgba(20, 16, 10, 0)')
  g.fillStyle = gradient
  g.fillRect(0, 0, 128, 128)
  return c
}

/** The runner stops this many metres short of the table front, so the whole aid station shows ahead. */
const AID_STOP_SHORT = 1.6
/** The ground textures are drawn at this share of the screen's resolution, then stretched. */
const GROUND_RESOLUTION = 0.5
/** The owner's hills are at most this share of the sky's height. */
const HILLS_MAX_SHARE = 0.75

interface Drawable {
  z: number
  decor: Decor | null
  runner: ShownRunner | null
  /** The aid station (neither decor nor a runner). */
  aid: boolean
}

export interface RaceViewOptions {
  /** Called about twice a second with the frames per second. */
  onFps?: (fps: number) => void
  /** Largest device pixel ratio drawn (more is sharper but slower). */
  maxPixelRatio?: number
  /** Where the player sits on screen (projection.ts). */
  framing?: Framing
}

export class RaceViewEngine {
  private readonly ctx: CanvasRenderingContext2D | null
  private readonly art = new ArtLibrary()
  private readonly sprites = new SpriteCache(this.art)
  /** The art layers of each look, worked out once per appearance object. */
  private readonly looks = new WeakMap<RunnerAppearance, readonly string[] | null>()
  private readonly decorSprites = makeDecorSprites()
  private readonly decorArt = new DecorArt(this.art)
  private readonly sceneArt = new SceneArt(this.art)
  /** A clip in place of the drawn scene, when one is set (videoBackdrop.ts). */
  private readonly video = new VideoBackdrop()
  /** The ground is the owner's photo of a narrow trail (`ground/photo-trail`), when set. */
  private photoTrail = false
  /** The ground is one eye-level picture of the trail (`ground/eye-trail`, eyeTrail.ts), when set. */
  private eyeTrail = false
  /** Metres run before the eye-level picture starts again. */
  private eyeCycle = EYE_CYCLE
  /** A soft round shadow, drawn squashed under each piece of scenery. */
  private readonly shadow = makeShadow()
  /** How far the clip is moved up (−) or down (+), a fraction of the screen, to line up its horizon. */
  private videoShift = 0
  /** The owner has drawn the far hills: the coded ridges and far forest step aside. */
  private readonly hillsDrawn = artUrl('scene/mountains') !== undefined
  /** The canvas the ground textures are drawn into, at GROUND_RESOLUTION. */
  private groundLayer: HTMLCanvasElement | null = null
  private readonly mips = new WeakMap<HTMLCanvasElement, { canvas: HTMLCanvasElement; pattern: CanvasPattern }[]>()
  private readonly groundMatrix = typeof DOMMatrix === 'undefined' ? null : new DOMMatrix()
  private pool = new DecorPool()
  private readonly shown = new Map<string, ShownRunner>()
  private readonly drawables: Drawable[] = []
  private readonly playerGait = { phase: 0, intensity: 0 }
  private camera: Camera = makeCamera(1, 1)
  private backdrop: HTMLCanvasElement | null = null
  private forest: HTMLCanvasElement | null = null
  private odometer = 0
  private frameId = 0
  private last = 0
  private fpsFrames = 0
  private fpsSince = 0
  private pixelRatio = 1
  private playerAppearance: RunnerAppearance | null = null
  private aidStation: RaceViewAidStation | null = null
  private framing: Framing
  private cssWidth = 1
  private cssHeight = 1

  private readonly canvas: HTMLCanvasElement
  private readonly source: RaceViewSource
  private readonly options: RaceViewOptions

  constructor(canvas: HTMLCanvasElement, source: RaceViewSource, options: RaceViewOptions = {}) {
    this.canvas = canvas
    this.source = source
    this.options = options
    this.framing = options.framing ?? DEFAULT_FRAMING
    let ctx: CanvasRenderingContext2D | null = null
    try {
      ctx = canvas.getContext('2d', { alpha: false })
    } catch {
      ctx = null
    }
    this.ctx = ctx
  }

  /** Fits the canvas to its box on screen (call when the box changes size). */
  resize(cssWidth: number, cssHeight: number): void {
    const ratio = Math.min(this.options.maxPixelRatio ?? 1.5, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)
    this.pixelRatio = ratio
    this.canvas.width = Math.max(1, Math.round(cssWidth * ratio))
    this.canvas.height = Math.max(1, Math.round(cssHeight * ratio))
    this.cssWidth = cssWidth
    this.cssHeight = cssHeight
    this.remakeCamera()
    this.backdrop = makeBackdrop(cssWidth, this.camera.horizonY, !this.hillsDrawn)
    this.forest = this.hillsDrawn ? null : makeForestBand(cssWidth, cssHeight * 0.05)
  }

  /** Moves the camera for a new framing of the player (debug panel). */
  /**
   * The photo trail (owner, 30 November 2026: a photo of a narrow trail, laid flat and repeated,
   * instead of the meadow and trail textures): the runners keep close to the narrow trail's middle.
   */
  setPhotoTrail(on: boolean): void {
    this.photoTrail = on
  }

  /**
   * The eye-level trail (owner, 30 November 2026: one picture of the trail from a runner's eyes,
   * growing and starting again every few strides; the engine adds only the sky, a few trees and the
   * runners). The trail runs straight.
   */
  setEyeTrail(on: boolean, cycle = EYE_CYCLE): void {
    this.eyeTrail = on
    this.eyeCycle = Math.max(0.5, cycle)
    this.remakeCamera()
  }

  /**
   * The camera for the screen and framing. On the eye-level picture its horizon is the picture's
   * (owner, 1 December 2026: the sky did not show): the picture is then cut as little as can be.
   */
  private remakeCamera(): void {
    this.camera = makeCamera(this.cssWidth, this.cssHeight, this.framing, this.eyeTrail ? EYE_VANISH.y : undefined)
  }

  /** More or fewer pines, bushes and grass (1 = as designed); the pool is laid out afresh. */
  setDensity(density: number): void {
    this.pool = new DecorPool(7, density)
    // The new pool is laid out from where the runner is now.
    for (const item of this.pool.items) item.at += this.odometer
  }

  /** Plays a clip as the background (a URL), or goes back to the drawn scene (null). */
  setBackgroundVideo(url: string | null, shift = 0): void {
    this.video.setSource(url)
    this.videoShift = shift
  }

  setFraming(framing: Framing): void {
    this.framing = framing
    this.remakeCamera()
  }

  /** The art layers of a look, or null for the coded runner. */
  private layersOf(appearance: RunnerAppearance): readonly string[] | null {
    let layers = this.looks.get(appearance)
    if (layers === undefined) {
      layers = backLayers(appearance)
      this.looks.set(appearance, layers)
    }
    return layers
  }

  start(): void {
    if (!this.ctx || this.frameId) return
    this.last = performance.now()
    this.fpsSince = this.last
    this.frameId = requestAnimationFrame(this.frame)
  }

  stop(): void {
    if (this.frameId) cancelAnimationFrame(this.frameId)
    this.frameId = 0
  }

  private readonly frame = (now: number) => {
    this.frameId = requestAnimationFrame(this.frame)
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000))
    this.last = now
    this.update(dt)
    this.draw()
    this.fpsFrames++
    if (now - this.fpsSince >= 500) {
      this.options.onFps?.(Math.round((this.fpsFrames * 1000) / (now - this.fpsSince)))
      this.fpsFrames = 0
      this.fpsSince = now
    }
  }

  private update(dt: number): void {
    const state = this.source()
    this.odometer += Math.max(0, state.speed) * dt
    this.video.setSpeed(state.speed)
    this.pool.update(this.odometer)
    const before = new Map<string, number>()
    for (const [id, runner] of this.shown) before.set(id, runner.gap)
    syncRunners(this.shown, state.runners, dt)
    advanceGait(this.playerGait, state.speed, dt)
    for (const runner of this.shown.values()) {
      // A rival's own speed: the player's, less how fast its gap grows.
      const previous = before.get(runner.id) ?? runner.gap
      const speed = dt > 0 ? Math.max(0, state.speed - (runner.gap - previous) / dt) : state.speed
      advanceGait(runner.gait, Math.max(speed, 2.2), dt)
    }
    this.playerAppearance = state.player.appearance
    this.aidStation = state.aidStation ?? null
  }

  private draw(): void {
    const ctx = this.ctx
    if (!ctx) return
    const cam = this.camera
    // Over a clip the trail runs straight: the clip's own bends are its own.
    const onVideo = this.video.ready
    // So does the eye-level picture's: its trail runs straight to its vanishing point.
    const eye = this.eyeTrail && !onVideo ? this.sceneArt.eyeTrail() : null
    const bend = onVideo || eye ? 0 : bendAt(this.odometer)
    // A picture of the whole view brings its own sky and hills.
    const eyeFull = !!eye && (eyePictureIsFull() || !!this.sceneArt.eyeLayer('back'))
    const playerPose: Pose = this.playerGait.intensity > 0.01 ? runnerPose(this.playerGait.phase, this.playerGait.intensity) : STANDING
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0)

    // The camera rides behind the runner's head: the world bobs a little against the stride.
    const cameraBob = playerPose.bob * cam.height * 0.06
    ctx.save()
    ctx.translate(0, cameraBob)

    if (!onVideo || !this.video.draw(ctx, cam.width, cam.height + 40, this.videoShift)) {
      // 1. Sky and mountains: almost fixed, drifting a little on bends.
      const sky = eyeFull ? null : this.sceneArt.sky()
      if (eyeFull) {
        // Drawn with the ground below.
      } else if (sky) {
        // The owner's sky covers the sky down to a little below the horizon, a fifth wider than the
        // screen so it can drift on bends.
        const width = cam.width * 1.2
        const height = Math.max(cam.horizonY + 8, (width * sky.height) / sky.width)
        const w = Math.max(width, (height * sky.width) / sky.height)
        ctx.drawImage(sky, -cam.width * 0.1 - bend * cam.width * 0.03 - (w - width) / 2, cam.horizonY + 8 - height, w, height)
      } else if (this.backdrop) ctx.drawImage(this.backdrop, -cam.width * 0.1 - bend * cam.width * 0.03, 0)
      else {
        ctx.fillStyle = '#c9b6a8'
        ctx.fillRect(0, 0, cam.width, cam.horizonY)
      }
      // The owner's far hills, standing on the horizon.
      if (!eyeFull) this.drawHills(ctx, cam, bend)
      // Ground under everything.
      const ground = ctx.createLinearGradient(0, cam.horizonY, 0, cam.height)
      ground.addColorStop(0, '#6f7a52')
      ground.addColorStop(0.25, '#5d6a3e')
      ground.addColorStop(1, '#4b5531')
      if (eye) this.drawEyeTrail(ctx, cam, eye)
      const photo = this.photoTrail ? this.sceneArt.ground('photo-trail') : null
      // The photo trail is the whole ground, trail and sides (owner: one picture, not a trail and a
      // meadow); else the owner's meadow.
      const meadow = photo ?? this.sceneArt.ground('meadow')
      // Under the ground's picture, its own average colour, so the far ground it fades into matches.
      if (!eye) {
        ctx.fillStyle = meadow ? this.sceneArt.tone(photo ? 'photo-trail' : 'meadow') : ground
        ctx.fillRect(0, cam.horizonY, cam.width, cam.height - cam.horizonY + 40)
        const trailTexture = photo ? null : this.sceneArt.ground('trail')
        if (meadow || trailTexture) this.drawGround(ctx, cam, bend, meadow, trailTexture, photo ? PHOTO_TILE : MEADOW_TILE)
      }
      // 2. Far forest: slow drift, more than the mountains.
      if (this.forest && !eyeFull) ctx.drawImage(this.forest, -cam.width * 0.3 - bend * cam.width * 0.12, cam.horizonY - this.forest.height + 2)

      // 3. The trail (the eye-level picture has its own).
      if (!eye) this.drawTrail(ctx, cam, bend)
    }

    // 4. Scenery, rivals and the player, far to near.
    const list = this.drawables
    let n = 0
    const put = (z: number, decor: Decor | null, runner: ShownRunner | null, aid = false) => {
      const slot = list[n] ?? (list[n] = { z: 0, decor: null, runner: null, aid: false })
      slot.z = z
      slot.decor = decor
      slot.runner = runner
      slot.aid = aid
      n++
    }
    // The aid station's table front: the runner stops just short of it, beside the table.
    const aidZ = this.aidStation ? cam.playerZ + this.aidStation.ahead + AID_STOP_SHORT : null
    for (const item of onVideo ? [] : this.pool.items) {
      const z = item.at - this.odometer
      // The aid station keeps its ground clear of trees, bushes and rocks.
      // On the eye-level picture, only trees: its grass, bushes and rocks are the picture's own.
      if (eye && (item.kind !== 'pine' || Math.abs(item.x) < EYE_TREE_SIDE)) continue
      if (aidZ !== null && item.kind !== 'pebble' && z > aidZ - AID_CLEAR.before && z < aidZ + AID_CLEAR.after && Math.abs(item.x) < 8) continue
      if (z > NEAR_Z && z < FAR_Z) put(z, item, null)
    }
    // Sorted by the middle of the tent, so the runner stopping at the table is drawn over it.
    if (aidZ !== null && aidZ < FAR_Z) put(aidZ + 1, null, null, true)
    for (const runner of this.shown.values()) {
      const z = gapToZ(runner.gap, cam.playerZ)
      if (z > NEAR_Z && z < FAR_Z) put(z, null, runner)
    }
    put(cam.playerZ, null, null)
    list.length = n
    list.sort((a, b) => b.z - a.z)
    for (const d of list) {
      if (d.decor) this.drawDecor(ctx, cam, bend, d.decor, d.z, !!eye)
      else if (d.runner) this.drawRival(ctx, cam, bend, d.runner, d.z)
      else if (d.aid && this.aidStation) {
        const z = d.z - 1
        drawAidStation({ ctx, cam, bend, z, trailHalf: TRAIL_HALF, label: this.aidStation.label, sponsors: this.aidStation.sponsors, art: this.decorArt, pixelRatio: this.pixelRatio, alpha: depthAlpha(z, NEAR_Z * 1.01) })
      }
      else if (this.playerAppearance) {
        const p = project(cam, trailCenter(bend, cam.playerZ), cam.playerZ)
        const appearance = this.playerAppearance
        drawRunner({ ctx, sprites: this.sprites, layers: this.layersOf(appearance), x: p.x, y: p.y - cameraBob, scale: p.scale, pose: playerPose, appearance, alpha: 1 })
      }
    }
    ctx.restore()

    // Warm evening light over everything, strongest at the top right.
    const light = ctx.createLinearGradient(cam.width, 0, 0, cam.height)
    light.addColorStop(0, 'rgba(255, 190, 120, 0.16)')
    light.addColorStop(0.6, 'rgba(255, 190, 120, 0)')
    ctx.fillStyle = light
    ctx.fillRect(0, 0, cam.width, cam.height)
  }

  private drawTrail(ctx: CanvasRenderingContext2D, cam: Camera, bend: number): void {
    if (this.photoTrail && this.sceneArt.ground('photo-trail')) return
    // The owner's trail texture is drawn with the ground (drawGround), and runs at the camera itself.
    if (this.sceneArt.ground('trail')) return
    const near = NEAR_Z
    const ratio = FAR_Z / near
    ctx.beginPath()
    for (let i = 0; i <= TRAIL_STEPS; i++) {
      const z = near * Math.pow(ratio, i / TRAIL_STEPS)
      const p = project(cam, trailCenter(bend, z) - TRAIL_HALF, z)
      if (i === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    }
    for (let i = TRAIL_STEPS; i >= 0; i--) {
      const z = near * Math.pow(ratio, i / TRAIL_STEPS)
      const p = project(cam, trailCenter(bend, z) + TRAIL_HALF, z)
      ctx.lineTo(p.x, p.y)
    }
    ctx.closePath()
    const dirt = ctx.createLinearGradient(0, cam.horizonY, 0, cam.height)
    dirt.addColorStop(0, '#b9a689')
    dirt.addColorStop(0.3, '#a38b6a')
    dirt.addColorStop(1, '#8a7052')
    ctx.fillStyle = dirt
    ctx.fill()

    // Faint bands across the trail at fixed places along the course: they run at the camera.
    const offset = BAND_EVERY - (this.odometer % BAND_EVERY)
    for (let z = offset + NEAR_Z; z < 45; z += BAND_EVERY) {
      const alpha = 0.12 * clamp01((45 - z) / 20)
      const a = project(cam, trailCenter(bend, z) - TRAIL_HALF, z)
      const b = project(cam, trailCenter(bend, z) + TRAIL_HALF, z)
      const depth = Math.max(1, 0.25 * a.scale)
      ctx.fillStyle = `rgba(70, 50, 30, ${alpha})`
      ctx.fillRect(a.x, a.y - depth / 2, b.x - a.x, depth)
    }
  }

  /**
   * A ground texture laid on the ground in perspective, one screen row at a time: each row is a depth,
   * the texture tiles every `tile` metres across and along, and it slides with the distance run so
   * the ground runs at the camera. With `half`, only the trail (that many metres each side of its
   * centre); without, the whole ground. It fades into the plain ground colour toward the horizon,
   * where a photo would only flicker.
   */
  /**
   * The owner's meadow and trail textures, drawn at GROUND_RESOLUTION of the screen's size into a
   * canvas of their own and stretched onto the screen: a photo of dirt and grass looks the same, and
   * the ground costs a quarter of the pixels (owner, 28 November 2026: it took the demo to 48 fps).
   */
  private drawGround(ctx: CanvasRenderingContext2D, cam: Camera, bend: number, meadow: HTMLCanvasElement | null, trail: HTMLCanvasElement | null, meadowTile = MEADOW_TILE): void {
    if (typeof document === 'undefined') return
    const width = Math.ceil(cam.width * GROUND_RESOLUTION)
    const height = Math.ceil((cam.height + 40) * GROUND_RESOLUTION)
    let layer = this.groundLayer
    if (!layer) layer = this.groundLayer = document.createElement('canvas')
    if (layer.width !== width || layer.height !== height) {
      layer.width = width
      layer.height = height
    }
    const g = layer.getContext('2d')
    if (!g) return
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, width, height)
    g.setTransform(GROUND_RESOLUTION, 0, 0, GROUND_RESOLUTION, 0, 0)
    if (meadow) this.drawGroundTexture(g, cam, bend, meadow, meadowTile, null)
    if (trail) this.drawGroundTexture(g, cam, bend, trail, TRAIL_TILE, TRAIL_HALF)
    ctx.drawImage(layer, 0, 0, width / GROUND_RESOLUTION, height / GROUND_RESOLUTION)
  }

  /** A texture and its halvings, down to 64 px wide, each as a pattern of the ground's canvas. */
  private mipsOf(ctx: CanvasRenderingContext2D, texture: HTMLCanvasElement): { canvas: HTMLCanvasElement; pattern: CanvasPattern }[] {
    const known = this.mips.get(texture)
    if (known) return known
    const levels: { canvas: HTMLCanvasElement; pattern: CanvasPattern }[] = []
    let source = texture
    for (;;) {
      const pattern = ctx.createPattern(source, 'repeat')
      if (!pattern) break
      levels.push({ canvas: source, pattern })
      if (source.width <= 64 || typeof document === 'undefined') break
      const half = document.createElement('canvas')
      half.width = Math.max(1, Math.round(source.width / 2))
      half.height = Math.max(1, Math.round(source.height / 2))
      const h = half.getContext('2d')
      if (!h) break
      h.imageSmoothingQuality = 'high'
      h.drawImage(source, 0, 0, half.width, half.height)
      source = half
    }
    this.mips.set(texture, levels)
    return levels
  }

  private drawGroundTexture(ctx: CanvasRenderingContext2D, cam: Camera, bend: number, texture: HTMLCanvasElement, tile: number, half: number | null): void {
    const levels = this.mipsOf(ctx, texture)
    const matrix = this.groundMatrix
    if (levels.length === 0 || !matrix) return
    const texelsPerMetre = texture.width / tile
    const depthTimesFocal = cam.focal * cam.eyeHeight
    const top = Math.ceil(cam.horizonY + depthTimesFocal / GROUND_FADE_FAR)
    let y = top
    while (y < cam.height + 40) {
      const z = depthTimesFocal / (y + 0.5 - cam.horizonY)
      if (z < NEAR_Z * 0.5) break
      // Texels of the course per screen row here: far rows each show their own, near ones are drawn
      // in strips (the texture is magnified there), so the ground costs a few hundred fills a frame.
      const advance = ((z * z) / depthTimesFocal) * texelsPerMetre
      const strip = Math.max(1 / GROUND_RESOLUTION, Math.min(24, Math.floor(1.5 / advance)))
      const scale = cam.focal / z
      const centre = cam.width / 2 + trailCenter(bend, z) * scale
      let left = 0
      let right = cam.width
      if (half !== null) {
        left = Math.max(0, centre - half * scale)
        right = Math.min(cam.width, centre + half * scale)
      }
      if (right > left) {
        // Across: one metre is `scale` pixels on this row, the texture's centre on the trail's. Along:
        // the strip's first row shows the course at its depth, and the texture runs back from there.
        // The texture halved as many times as it is shrunk on this row (a mipmap), so the far ground
        // is a smooth blend instead of a sparkle of stray pixels.
        const shrink = Math.sqrt((texelsPerMetre / scale) * advance) / GROUND_RESOLUTION
        const level = levels[Math.max(0, Math.min(levels.length - 1, Math.floor(Math.log2(Math.max(1, shrink)))))]!
        const k = level.canvas.width / texture.width
        const along = ((z + this.odometer) * texelsPerMetre * k) % level.canvas.height
        matrix.a = scale / (texelsPerMetre * k)
        matrix.b = 0
        matrix.c = 0
        matrix.d = -1 / (advance * k)
        matrix.e = centre - (level.canvas.width / 2) * matrix.a
        matrix.f = y + along / (advance * k)
        level.pattern.setTransform(matrix)
        ctx.fillStyle = level.pattern
        ctx.globalAlpha = clamp01((GROUND_FADE_FAR - z) / (GROUND_FADE_FAR - GROUND_FADE_NEAR))
        ctx.fillRect(left, y, right - left, strip)
      }
      y += strip
    }
    ctx.globalAlpha = 1
  }

  /**
   * The eye-level picture: its vanishing point on the horizon, grown by the distance run, the next
   * start fading in over the end of each cycle (eyeTrail.ts).
   */
  private drawEyeTrail(ctx: CanvasRenderingContext2D, cam: Camera, picture: HTMLCanvasElement): void {
    const place = eyePlacement(cam, picture.width, picture.height)
    const { zoom, next, fade } = eyeZoom(this.odometer, this.eyeCycle)
    const at = (grown: number, image = picture) => {
      // Every layer is laid over the trail's picture: the same size, shrunk or not.
      const s = place.scale * grown * (picture.width / image.width)
      ctx.drawImage(image, place.x - place.vanishX * s * (image.width / picture.width), place.y - place.vanishY * s * (image.width / picture.width), image.width * s, image.height * s)
    }
    // The layers behind the trail (owner, 1 December 2026): the sky and far hills still, the tree
    // line coming nearer slowly.
    const back = this.sceneArt.eyeLayer('back')
    if (back) at(1, back)
    const treeline = this.sceneArt.eyeLayer('treeline')
    if (treeline) at(treelineZoom(zoom, fade), treeline)
    at(zoom)
    if (fade > 0.01) {
      ctx.globalAlpha = fade
      // The next start is smaller: its edges fade out so they do not show as lines.
      at(next, this.sceneArt.eyeTrail(true) ?? picture)
      ctx.globalAlpha = 1
    }
  }

  /** The owner's far hills: on the horizon, side by side (mirrored every other one) across the screen. */
  private drawHills(ctx: CanvasRenderingContext2D, cam: Camera, bend: number): void {
    const hills = this.sceneArt.mountains()
    if (!hills) return
    const height = Math.min(cam.horizonY * HILLS_MAX_SHARE, (cam.width * 1.3 * hills.height) / hills.width)
    const width = (height * hills.width) / hills.height
    const bottom = cam.horizonY + 2
    let x = -cam.width * 0.15 - bend * cam.width * 0.05
    for (let i = 0; x < cam.width; i++, x += width) {
      if (x + width < 0) continue
      ctx.save()
      if (i % 2 === 1) {
        ctx.translate(x + width, 0)
        ctx.scale(-1, 1)
        ctx.drawImage(hills, 0, bottom - height, width, height)
      } else ctx.drawImage(hills, x, bottom - height, width, height)
      ctx.restore()
    }
  }

  /** Three tufts of grass across a tree's foot, placed and sized by the tree's variant. */
  private drawTufts(ctx: CanvasRenderingContext2D, item: Decor, p: { x: number; y: number; scale: number }, treeWidth: number): void {
    for (let i = 0; i < TUFTS_PER_TREE; i++) {
      const seed = (item.variant * 7 + i * 131) % 997
      const size = (0.35 + (seed % 30) / 100) * p.scale
      if (size < 2) return
      const tuft = this.decorArt.sprite('grass', item.variant + i, size * this.pixelRatio)
      if (!tuft) return
      const across = ((i + 0.5) / TUFTS_PER_TREE - 0.5) * Math.min(treeWidth * 0.5, 1.6 * p.scale) + (((seed % 17) - 8) / 100) * p.scale
      const w = (size * tuft.width) / tuft.height
      ctx.drawImage(tuft, p.x + across - w / 2, p.y - size * 0.92, w, size)
    }
  }

  private drawDecor(ctx: CanvasRenderingContext2D, cam: Camera, bend: number, item: Decor, z: number, eyeLevel = false): void {
    const p = project(cam, trailCenter(bend, z) + item.x, z)
    const h = item.size * p.scale
    if (h < 0.8 || p.x < -h * 2 || p.x > cam.width + h * 2) return
    // Trees fade out a little before the lens, so the nearest ones never fill the screen with a blur
    // (and the forest costs less to draw).
    const near = item.kind === 'grass' ? 0.7 : item.kind === 'pine' ? (eyeLevel ? EYE_TREE_FADE : DECOR_TREE_FADE) : undefined
    const alpha = depthAlpha(z, near) * (item.kind === 'grass' ? 0.75 : 1)
    if (alpha <= 0.01) return
    ctx.globalAlpha = alpha
    if (item.kind === 'pebble') {
      ctx.fillStyle = item.variant % 2 === 0 ? '#7d6a52' : '#c2b296'
      ctx.beginPath()
      ctx.ellipse(p.x, p.y - h * 0.2, h, h * 0.35, 0, 0, Math.PI * 2)
      ctx.fill()
    } else {
      const sprite = this.decorArt.sprite(item.kind, item.variant, h * this.pixelRatio) ?? this.decorSprites.get(`${item.kind}-${item.variant % VARIANTS}`)
      if (sprite) {
        const w = (h * sprite.width) / sprite.height
        // A soft shadow under the piece grounds it: wide under a bush or a rock, narrower under a
        // pine (only its lower branches reach out); grass casts none.
        const shade = DECOR_SHADOW[item.kind]
        if (shade && this.shadow) {
          const sw = w * shade.width
          // A disc on the ground looks as flattened as the ground itself: by the camera's height over
          // the depth.
          const sh = Math.max(1, sw * Math.min(0.5, Math.max(0.05, cam.eyeHeight / z)))
          ctx.globalAlpha = alpha * shade.alpha
          ctx.drawImage(this.shadow, p.x - sw / 2, p.y - sh * 0.6, sw, sh)
          ctx.globalAlpha = alpha
        }
        ctx.drawImage(sprite, p.x - w / 2, p.y - h, w, h)
        // Tufts of the owner's grass at a tree's foot hide where it meets the ground (owner,
        // 30 November 2026: the ground looked flat, the trees set on it).
        if (!eyeLevel && item.kind === 'pine' && z < TUFTS_UP_TO) this.drawTufts(ctx, item, p, w)
      }
    }
    ctx.globalAlpha = 1
  }

  private drawRival(ctx: CanvasRenderingContext2D, cam: Camera, bend: number, runner: ShownRunner, z: number): void {
    const lane = this.photoTrail || this.eyeTrail ? runner.lane * PHOTO_LANE_SHARE : runner.lane
    const p = project(cam, trailCenter(bend, z) + lane, z)
    // Behind the player a rival fades as it nears the lens, so it never fills the screen.
    const alpha = runner.presence * depthAlpha(z, cam.playerZ * 0.75)
    const pose = runnerPose(runner.gait.phase, runner.gait.intensity)
    drawRunner({ ctx, sprites: this.sprites, layers: this.layersOf(runner.appearance), x: p.x, y: p.y, scale: p.scale, pose, appearance: runner.appearance, alpha })
  }
}
