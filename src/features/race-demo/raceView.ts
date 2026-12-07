import { ArtLibrary } from './assets'
import { backLayers, SpriteCache } from './backSprites'
import { drawAidStation } from './aidStation'
import { DecorArt } from './decorArt'
import { SceneArt } from './sceneArt'
import { drawRunner } from './drawRunner'
import { EYE_CYCLE, EYE_VANISH, eyePlacement, eyeZoom, treelineZoom } from './eyeTrail'
import { DEFAULT_FRAMING, depthAlpha, FAR_Z, gapToZ, makeCamera, NEAR_Z, project, type Camera, type Framing } from './projection'
import { advanceGait, runnerPose, STANDING, type Pose } from './runnerRig'
import type { RaceViewAidStation, RaceViewSource, RunnerAppearance } from './types'
import { syncRunners, type ShownRunner } from './world'

/**
 * The race back view on a 2D canvas (owner brief, 24 November 2026), seen from behind the runner.
 * Since 7 December 2026 (owner: one way only) the scene is the owner's eye-level picture in three
 * layers (eyeTrail.ts): the sky and far hills still, the tree line coming nearer slowly, the trail
 * growing and starting again every few metres. Over it the aid station, the rivals and the player,
 * sorted by depth so nearer ones cover farther ones. The trail runs straight.
 */

/** Half the trail's width (metres), where the aid station stands beside it. */
const TRAIL_HALF = 0.85
/** On the narrow trail the runners keep this share of their usual distance from its middle. */
const LANE_SHARE = 0.35
/** The runner stops this many metres short of the table front, so the whole aid station shows ahead. */
const AID_STOP_SHORT = 1.6
/** The ground's and sky's colours while the pictures load. */
const SKY_COLOR = '#c9d4de'
const GROUND_COLOR = '#7a6a4a'

interface Drawable {
  z: number
  runner: ShownRunner | null
  /** The aid station (not a runner). */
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
  /** The aid station's cut-outs (tent, volunteer, flags, sponsors' logos). */
  private readonly decorArt = new DecorArt(this.art)
  private readonly sceneArt = new SceneArt(this.art)
  /** Metres run before the trail's picture starts again. */
  private eyeCycle = EYE_CYCLE
  private readonly shown = new Map<string, ShownRunner>()
  private readonly drawables: Drawable[] = []
  private readonly playerGait = { phase: 0, intensity: 0 }
  private camera: Camera = makeCamera(1, 1)
  private odometer = 0
  private frameId = 0
  private last = 0
  private fpsFrames = 0
  private fpsSince = 0
  private pixelRatio = 1
  private playerAppearance: RunnerAppearance | null = null
  private aidStation: RaceViewAidStation | null = null
  private readonly framing: Framing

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
    // The horizon is the picture's (owner, 1 December 2026: the sky did not show), so the picture is
    // cut as little as can be.
    this.camera = makeCamera(cssWidth, cssHeight, this.framing, EYE_VANISH.y)
  }

  /** Metres run before the trail's picture starts again (debug panel). */
  setEyeCycle(cycle = EYE_CYCLE): void {
    this.eyeCycle = Math.max(0.5, cycle)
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
    const playerPose: Pose = this.playerGait.intensity > 0.01 ? runnerPose(this.playerGait.phase, this.playerGait.intensity) : STANDING
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0)

    // The camera rides behind the runner's head: the world bobs a little against the stride.
    const cameraBob = playerPose.bob * cam.height * 0.06
    ctx.save()
    ctx.translate(0, cameraBob)

    // 1. The scene: plain colours while the pictures load, then the owner's layers.
    ctx.fillStyle = SKY_COLOR
    ctx.fillRect(0, -40, cam.width, cam.horizonY + 40)
    ctx.fillStyle = GROUND_COLOR
    ctx.fillRect(0, cam.horizonY, cam.width, cam.height - cam.horizonY + 40)
    const trail = this.sceneArt.eyeTrail()
    if (trail) this.drawScene(ctx, cam, trail)

    // 2. The aid station, the rivals and the player, far to near.
    const list = this.drawables
    let n = 0
    const put = (z: number, runner: ShownRunner | null, aid = false) => {
      const slot = list[n] ?? (list[n] = { z: 0, runner: null, aid: false })
      slot.z = z
      slot.runner = runner
      slot.aid = aid
      n++
    }
    // The aid station's table front: the runner stops just short of it, beside the table.
    const aidZ = this.aidStation ? cam.playerZ + this.aidStation.ahead + AID_STOP_SHORT : null
    // Sorted by the middle of the tent, so the runner stopping at the table is drawn over it.
    if (aidZ !== null && aidZ < FAR_Z) put(aidZ + 1, null, true)
    for (const runner of this.shown.values()) {
      const z = gapToZ(runner.gap, cam.playerZ)
      if (z > NEAR_Z && z < FAR_Z) put(z, runner)
    }
    put(cam.playerZ, null)
    list.length = n
    list.sort((a, b) => b.z - a.z)
    for (const d of list) {
      if (d.runner) this.drawRival(ctx, cam, d.runner, d.z)
      else if (d.aid && this.aidStation) {
        const z = d.z - 1
        drawAidStation({ ctx, cam, bend: 0, z, trailHalf: TRAIL_HALF, label: this.aidStation.label, sponsors: this.aidStation.sponsors, art: this.decorArt, pixelRatio: this.pixelRatio, alpha: depthAlpha(z, NEAR_Z * 1.01) })
      } else if (this.playerAppearance) {
        const p = project(cam, 0, cam.playerZ)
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

  /**
   * The owner's layers, laid one over the other with the trail's vanishing point on the horizon: the
   * sky and far hills still, the tree line coming nearer slowly, the trail grown by the distance run,
   * its next start fading in over the end of each cycle (eyeTrail.ts).
   */
  private drawScene(ctx: CanvasRenderingContext2D, cam: Camera, trail: HTMLCanvasElement): void {
    const place = eyePlacement(cam, trail.width, trail.height)
    const { zoom, next, fade } = eyeZoom(this.odometer, this.eyeCycle)
    const at = (grown: number, image: HTMLCanvasElement) => {
      // Every layer is laid over the trail's picture: the same size, shrunk or not.
      const s = place.scale * grown * (trail.width / image.width)
      const k = image.width / trail.width
      ctx.drawImage(image, place.x - place.vanishX * s * k, place.y - place.vanishY * s * k, image.width * s, image.height * s)
    }
    const back = this.sceneArt.eyeLayer('back')
    if (back) at(1, back)
    const treeline = this.sceneArt.eyeLayer('treeline')
    if (treeline) at(treelineZoom(zoom, fade), treeline)
    at(zoom, trail)
    if (fade > 0.01) {
      ctx.globalAlpha = fade
      // The next start is smaller: its edges fade out so they do not show as lines.
      at(next, this.sceneArt.eyeTrail(true) ?? trail)
      ctx.globalAlpha = 1
    }
  }

  private drawRival(ctx: CanvasRenderingContext2D, cam: Camera, runner: ShownRunner, z: number): void {
    const p = project(cam, runner.lane * LANE_SHARE, z)
    // Behind the player a rival fades as it nears the lens, so it never fills the screen.
    const alpha = runner.presence * depthAlpha(z, cam.playerZ * 0.75)
    const pose = runnerPose(runner.gait.phase, runner.gait.intensity)
    drawRunner({ ctx, sprites: this.sprites, layers: this.layersOf(runner.appearance), x: p.x, y: p.y, scale: p.scale, pose, appearance: runner.appearance, alpha })
  }
}
