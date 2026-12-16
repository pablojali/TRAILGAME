/**
 * Art for the race back view, by path (docs/RACE_BACK_VIEW_DEMO.md lists every key). A file dropped
 * at `assets/race/back-view/<key>.webp` (or .png) replaces the coded placeholder with no code
 * change; until then the placeholder is drawn.
 */
const FILES = import.meta.glob<string>('/assets/race/back-view/**/*.{png,webp}', { eager: true, query: '?url', import: 'default' })

const ROOT = '/assets/race/back-view/'

/** The bundled URL of a piece of art, e.g. `scene/aid-tent` or `runner/bodies/men_body_tone3_f1`, if the owner has added it. */
export function artUrl(key: string): string | undefined {
  return FILES[`${ROOT}${key}.webp`] ?? FILES[`${ROOT}${key}.png`]
}

/**
 * The art keys in a folder, e.g. `artIn('runner/footwear/')`, without extension, sorted (each key
 * once, even with both a .png and a .webp).
 */
export function artIn(prefix: string): string[] {
  const keys = new Set<string>()
  for (const path of Object.keys(FILES)) {
    if (path.startsWith(ROOT + prefix)) keys.add(path.slice(ROOT.length).replace(/\.(png|webp)$/, ''))
  }
  return [...keys].sort()
}

/** Every art key the view asks for has a fallback; images load once and are reused. */
export class ArtLibrary {
  private readonly images = new Map<string, HTMLImageElement | null>()

  /** The loaded image for a key, or null (no file, or still loading: draw the placeholder). */
  image(key: string): HTMLImageElement | null {
    let image = this.images.get(key)
    if (image === undefined) {
      const url = artUrl(key)
      image = null
      if (url && typeof Image !== 'undefined') {
        image = new Image()
        image.decoding = 'async'
        image.src = url
      }
      this.images.set(key, image)
    }
    return image && image.complete && image.naturalWidth > 0 ? image : null
  }
}

/** Placeholder colours for appearance ids; an unknown id gets a steady colour of its own. */
const COLORS: Record<string, string> = {
  'tone-1': '#f1c7a5',
  'tone-2': '#d9a27a',
  'tone-3': '#a8704a',
  'tone-4': '#6b4128',
  'short-dark': '#1f1a17',
  'short-brown': '#5a3a22',
  'short-blond': '#c9a15a',
  'ponytail-dark': '#1f1a17',
  'ponytail-red': '#8e3b1f',
  'cap-white': '#efefef',
  black: '#1d1e22',
  navy: '#1e2a4a',
  grey: '#5d6168',
  red: '#c8352c',
  blue: '#2f64c8',
  yellow: '#e8c22f',
  green: '#3d9a4a',
  white: '#ecebe6',
  orange: '#ec7a22',
  purple: '#7a44b5',
  teal: '#1f9a96',
  lime: '#9ed838',
  pink: '#e56aa5',
  'vest-black': '#24262b',
  'vest-blue': '#26406e',
}

export function colorOf(id: string): string {
  const known = COLORS[id]
  if (known) return known
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360
  return `hsl(${h} 55% 45%)`
}
