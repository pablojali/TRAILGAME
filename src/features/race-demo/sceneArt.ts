import type { ArtLibrary } from './assets'

/**
 * The owner's scene art for the race back view (docs/RACE_BACK_VIEW_DEMO.md): the eye-level picture
 * in three layers, all the same size: `ground/eye-trail` (the trail and its sides, see-through
 * above), `scene/eye-treeline` (the forest at the horizon) and `scene/eye-back` (sky and far
 * hills). Each is prepared once, shrunk to at most 2048 px wide.
 */

/** The share of the trail picture's width over which its edges fade, in its feathered copy. */
const FEATHER = 0.06

export class SceneArt {
  private readonly ready = new Map<string, HTMLCanvasElement | null>()
  private readonly art: ArtLibrary

  constructor(art: ArtLibrary) {
    this.art = art
  }

  /**
   * The trail's picture (`ground/eye-trail`, eyeTrail.ts), or null while it loads or when there is
   * none. `feathered`: its left, right and bottom edges fade out, for the next start fading in over a
   * cycle's end, whose edges would otherwise show as lines.
   */
  eyeTrail(feathered = false): HTMLCanvasElement | null {
    if (feathered) {
      const plain = this.eyeTrail()
      if (!plain) return null
      const key = 'ground/eye-trail|feathered'
      const known = this.ready.get(key)
      if (known !== undefined) return known
      const made = (() => {
        const out = canvas(plain.width, plain.height)
        const ctx = out?.getContext('2d')
        if (!out || !ctx) return null
        ctx.drawImage(plain, 0, 0)
        ctx.globalCompositeOperation = 'destination-out'
        const edge = Math.round(plain.width * FEATHER)
        const across = ctx.createLinearGradient(0, 0, plain.width, 0)
        across.addColorStop(0, 'rgba(0,0,0,1)')
        across.addColorStop(edge / plain.width, 'rgba(0,0,0,0)')
        across.addColorStop(1 - edge / plain.width, 'rgba(0,0,0,0)')
        across.addColorStop(1, 'rgba(0,0,0,1)')
        ctx.fillStyle = across
        ctx.fillRect(0, 0, plain.width, plain.height)
        const down = ctx.createLinearGradient(0, plain.height - edge, 0, plain.height)
        down.addColorStop(0, 'rgba(0,0,0,0)')
        down.addColorStop(1, 'rgba(0,0,0,1)')
        ctx.fillStyle = down
        ctx.fillRect(0, plain.height - edge, plain.width, edge)
        return out
      })()
      this.ready.set(key, made)
      return made
    }
    return this.prepared('ground/eye-trail', (image) => {
      const scale = Math.min(1, 2048 / image.naturalWidth)
      const out = canvas(Math.round(image.naturalWidth * scale), Math.round(image.naturalHeight * scale))
      out?.getContext('2d')?.drawImage(image, 0, 0, out.width, out.height)
      return out
    })
  }

  /**
   * A layer behind the trail (owner, 1 December 2026): `back` (sky and far hills, still) or
   * `treeline` (the forest at the horizon, coming nearer slowly). Null while it loads or when there
   * is none.
   */
  eyeLayer(name: 'back' | 'treeline'): HTMLCanvasElement | null {
    return this.prepared(`scene/eye-${name}`, (image) => {
      const scale = Math.min(1, 2048 / image.naturalWidth)
      const out = canvas(Math.round(image.naturalWidth * scale), Math.round(image.naturalHeight * scale))
      out?.getContext('2d')?.drawImage(image, 0, 0, out.width, out.height)
      return out
    })
  }

  private prepared(key: string, make: (image: HTMLImageElement) => HTMLCanvasElement | null): HTMLCanvasElement | null {
    const known = this.ready.get(key)
    if (known !== undefined) return known
    const image = this.art.image(key)
    if (!image || typeof document === 'undefined') return null
    const made = make(image)
    this.ready.set(key, made)
    return made
  }
}

function canvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = Math.max(1, width)
  c.height = Math.max(1, height)
  return c
}
