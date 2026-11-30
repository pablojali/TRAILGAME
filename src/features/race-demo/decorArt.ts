import { artIn, artUrl, type ArtLibrary } from './assets'
import type { DecorKind } from './world'

/**
 * The owner's decor art (pines, bushes, rocks: `decor/{kind}-{n}`), ready to draw by the hundred
 * each frame. Each picture is cut to its opaque part, so its foot stands on the ground and its height
 * is the decor's height whatever empty margin the file has, and shrunk once to a size the screen
 * can show, so a 2752 px wide bush costs no more than a small one.
 */

/** Pixels more opaque than this count as the picture (the soft fringe of a cut-out does not). */
const OPAQUE = 20

/**
 * The tallest a decor picture is kept at (owner, 28 November 2026: a little less sharp, for speed
 * with twice the pines and bushes).
 */
export const DECOR_MAX_HEIGHT = 512
/** The smallest halving kept: a far pine needs no less. */
const DECOR_MIN_HEIGHT = 24

/** Of pictures halved from tallest to smallest, the smallest still at least `height` tall (the tallest if none is). */
export function levelFor<T extends { height: number }>(levels: readonly T[], height: number): T | undefined {
  let pick = levels[0]
  for (const level of levels) {
    if (level.height >= height) pick = level
    else break
  }
  return pick
}

/**
 * Where a cut-out meets the ground, in rows from the top of its box: above a clump of soil and roots
 * drawn at its foot (owner, 30 November 2026: the roots sat on top of the grass). In the bottom fifth
 * of the picture, the lowest of the narrowest rows is the trunk; when the rows below it spread out to more than
 * 1.6 times as wide, they are the clump and are cut off. Otherwise the box's full height.
 */
export function groundLine(data: ArrayLike<number>, width: number, box: { x: number; y: number; width: number; height: number }): number {
  const rowWidth = (row: number) => {
    let left = -1
    let right = -1
    const y = box.y + row
    for (let x = box.x; x < box.x + box.width; x++) {
      if (data[(y * width + x) * 4 + 3]! > 20) {
        if (left < 0) left = x
        right = x
      }
    }
    return left < 0 ? 0 : right - left + 1
  }
  const from = Math.floor(box.height * 0.8)
  const to = Math.floor(box.height * 0.97)
  let narrowest = -1
  let narrowestWidth = Infinity
  for (let row = from; row < to; row++) {
    const w = rowWidth(row)
    if (w > 0 && w <= narrowestWidth) {
      narrowest = row
      narrowestWidth = w
    }
  }
  if (narrowest < 0) return box.height
  let widest = 0
  for (let row = narrowest + 1; row < box.height; row++) widest = Math.max(widest, rowWidth(row))
  return widest > narrowestWidth * 1.6 ? narrowest + 1 : box.height
}

/** True when some pixel of a picture is see-through: it is a cut-out, not a photo. `data` is RGBA. */
export function hasTransparency(data: ArrayLike<number>): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 128) return true
  return false
}

/** The box of a picture's opaque pixels; `data` is RGBA, `width` × `height`. Null when it is empty. */
export function opaqueBounds(data: ArrayLike<number>, width: number, height: number): { x: number; y: number; width: number; height: number } | null {
  let left = width
  let right = -1
  let top = height
  let bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! > OPAQUE) {
        if (x < left) left = x
        if (x > right) right = x
        if (y < top) top = y
        bottom = y
      }
    }
  }
  if (right < 0) return null
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

/**
 * The art key drawn for a decor item: its own variant if the owner drew it, else one of the drawn
 * variants of its kind (so a single pine fills the whole forest), else null (the coded placeholder).
 */
export function decorKey(kind: DecorKind, variant: number, keys: (prefix: string) => string[] = artIn): string | null {
  const drawn = keys(`decor/${kind}-`)
  if (drawn.length === 0) return null
  const own = `decor/${kind}-${variant}`
  return drawn.includes(own) ? own : drawn[variant % drawn.length]!
}

/** The decor pictures, cut and shrunk once each. */
export class DecorArt {
  private readonly ready = new Map<string, HTMLCanvasElement[] | null>()
  private readonly art: ArtLibrary

  constructor(art: ArtLibrary) {
    this.art = art
  }

  /**
   * The picture for a decor item drawn `height` pixels tall, or null while it loads or when the owner
   * has not drawn its kind. Each picture is kept halved down to a small size, and the one just taller
   * than asked is given, so a far bush is a smooth little picture instead of a grainy shrunk one.
   */
  sprite(kind: DecorKind, variant: number, height = DECOR_MAX_HEIGHT): HTMLCanvasElement | null {
    // A picture with no transparency is not a cut-out (owner, 30 November 2026: two ground photos
    // uploaded as grass): it is skipped for the next drawing of its kind.
    const drawn = artIn(`decor/${kind}-`)
    for (let i = 0; i < drawn.length; i++) {
      const key = decorKey(kind, variant + i)
      if (!key) return null
      const levels = this.levels(key, true)
      if (levels === undefined) return null
      if (levels) return levelFor(levels, height) ?? null
    }
    return null
  }

  /** Any cut-out of the owner's (e.g. `scene/aid-tent`) the same way, or null while it loads or when there is none. */
  picture(key: string, height = DECOR_MAX_HEIGHT): HTMLCanvasElement | null {
    const levels = this.levels(key, false)
    return levels ? (levelFor(levels, height) ?? null) : null
  }

  /** A picture's halvings; null when it has none to give, undefined while it loads. */
  private levels(key: string, cutOut: boolean): HTMLCanvasElement[] | null | undefined {
    const known = this.ready.get(cutOut ? `${key}|cut` : key)
    if (known !== undefined) return known
    const image = this.art.image(key)
    if (!image || typeof document === 'undefined') return artUrl(key) ? undefined : null
    const sprite = prepare(image, cutOut)
    const levels = sprite ? halvings(sprite) : null
    this.ready.set(cutOut ? `${key}|cut` : key, levels)
    return levels
  }
}

function halvings(sprite: HTMLCanvasElement): HTMLCanvasElement[] {
  const levels = [sprite]
  let last = sprite
  while (last.height / 2 >= DECOR_MIN_HEIGHT) {
    const half = document.createElement('canvas')
    half.width = Math.max(1, Math.round(last.width / 2))
    half.height = Math.max(1, Math.round(last.height / 2))
    const ctx = half.getContext('2d')
    if (!ctx) break
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(last, 0, 0, half.width, half.height)
    levels.push(half)
    last = half
  }
  return levels
}

/** Prepares a picture; with `cutOut`, a picture with no transparency at all gives nothing. */
function prepare(image: HTMLImageElement, cutOut = false): HTMLCanvasElement | null {
  const full = document.createElement('canvas')
  full.width = image.naturalWidth
  full.height = image.naturalHeight
  const fullCtx = full.getContext('2d', { willReadFrequently: true })
  if (!fullCtx) return null
  fullCtx.drawImage(image, 0, 0)
  let box = { x: 0, y: 0, width: full.width, height: full.height }
  try {
    const data = fullCtx.getImageData(0, 0, full.width, full.height).data
    if (cutOut && !hasTransparency(data)) return null
    box = opaqueBounds(data, full.width, full.height) ?? box
    // A tree drawn on a clump of soil and roots stands on the ground's own texture instead.
    if (cutOut) box.height = groundLine(data, full.width, box)
  } catch {
    // A picture that cannot be read is drawn whole.
  }
  const scale = Math.min(1, DECOR_MAX_HEIGHT / box.height)
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.round(box.width * scale))
  out.height = Math.max(1, Math.round(box.height * scale))
  const ctx = out.getContext('2d')
  if (!ctx) return null
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(full, box.x, box.y, box.width, box.height, 0, 0, out.width, out.height)
  return out
}
