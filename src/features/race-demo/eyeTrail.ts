import type { Camera } from './projection'

/**
 * The eye-level trail (owner, 30 November 2026): the ground is one picture of a straight trail seen
 * from a runner's eyes, its vanishing point on the horizon, instead of textures laid in perspective.
 * The engine adds only the sky, the hills, a few trees and the runners. To run, the picture grows
 * from its vanishing point, as the ground does when one walks toward it, and every few strides it
 * starts again, the next start fading in over the end. See docs/RACE_BACK_VIEW_DEMO.md.
 */

/**
 * The picture's vanishing point, on its horizon, as shares of its width and height (the owner's
 * layers of 1 December 2026, 1080 × 1920: the trail meets the horizon at 580, 830).
 */
export const EYE_VANISH = { x: 580 / 1080, y: 830 / 1920 }
/**
 * How much of the trail's growth the tree line (`scene/eye-treeline`) takes: it is farther, so it
 * comes nearer more slowly (owner, 1 December 2026: a quarter was dizzying; about three times
 * slower). It eases back while the trail's next start fades in, so it never jumps.
 */
export const EYE_TREELINE_SHARE = 0.08

/** The tree line's growth for the trail's: a share of it, easing back to none as the next start fades in. */
export function treelineZoom(zoom: number, fade: number): number {
  return 1 + (zoom - 1) * EYE_TREELINE_SHARE * (1 - fade)
}
/**
 * Metres run before the picture starts again (owner, 30 November 2026: several metres, not two
 * strides); the debug panel can change it.
 */
export const EYE_CYCLE = 5
/**
 * How much the picture grows over one cycle. With a cycle of `c` metres, the ground `c / (1 − 1/1.5)`
 * metres ahead (15 m for 5 m) moves exactly as far as the runner runs; nearer ground a little less.
 */
export const EYE_GROWTH = 1.5
/** The last share of each cycle, during which the next start fades in. */
export const EYE_FADE = 0.3

/** How much the picture has grown at a distance run: `zoom` now, `next` the next start's, faded in by `fade` (0–1). */
export function eyeZoom(odometer: number, cycle = EYE_CYCLE): { zoom: number; next: number; fade: number } {
  const most = EYE_GROWTH
  const phase = (((odometer % cycle) + cycle) % cycle) / cycle
  // Growing by the same factor each step looks like running at an even speed.
  const zoom = Math.pow(most, phase)
  const t = Math.min(1, Math.max(0, (phase - (1 - EYE_FADE)) / EYE_FADE))
  return { zoom, next: zoom / most, fade: t * t * (3 - 2 * t) }
}

/**
 * True when the picture is the whole view, its sky and far hills above its horizon (owner,
 * 1 December 2026): its horizon is lower than its top edge. The engine then draws no sky, hills or far
 * forest of its own; the whole picture grows and starts again.
 */
export function eyePictureIsFull(vanish: { x: number; y: number } = EYE_VANISH): boolean {
  return vanish.y > 0.05
}

/** Pixels the picture reaches beyond the screen's top, for the camera's bob. */
const TOP_MARGIN = 12
/** Pixels the picture reaches beyond the screen's bottom, for the camera's bob. */
const BOTTOM_MARGIN = 16

/**
 * Where the picture goes on screen: its vanishing point on the horizon in the middle, as small as
 * covers the screen below the horizon (and, for a whole view, above it too), only scaled, never
 * stretched (owner, 30 November 2026: it should look the same as the picture).
 */
export function eyePlacement(cam: Camera, width: number, height: number, vanish: { x: number; y: number } = EYE_VANISH): { scale: number; vanishX: number; vanishY: number; x: number; y: number } {
  const vx = vanish.x * width
  const vy = vanish.y * height
  let cover = Math.max(cam.width / 2 / Math.max(1, vx), cam.width / 2 / Math.max(1, width - vx), (cam.height + BOTTOM_MARGIN - cam.horizonY) / Math.max(1, height - vy))
  if (eyePictureIsFull(vanish)) cover = Math.max(cover, (cam.horizonY + TOP_MARGIN) / vy)
  return { scale: cover, vanishX: vx, vanishY: vy, x: cam.width / 2, y: cam.horizonY }
}
