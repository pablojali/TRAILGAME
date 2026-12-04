import { backgroundNamed } from '../../../components/backdrop/backdrops'

/**
 * The Major Village (owner request, 4 December 2026): one panoramic scene of a big race's village,
 * the same for every Major, with four places to go. The scene is configuration, not code: a
 * different picture or other hotspots for one Major later means another `VillageScene`, and each
 * zone already has room for its sponsors.
 */
export type VillageZone = 'expo' | 'social' | 'podium' | 'info'

/** The zones in reading order (left to right on the default scene). */
export const VILLAGE_ZONES: readonly VillageZone[] = ['expo', 'social', 'podium', 'info']

/** A sponsor shown in a zone: a name, and the owner's logo when there is one. */
export interface VillageSponsor {
  name: string
  /** A picture's URL (e.g. a Major's media). Missing: the name alone. */
  logo?: string
  url?: string
}

export interface VillageSpot {
  /** Position on the picture, 0 to 1 from its left and top edges. */
  x: number
  y: number
}

export interface VillageScene {
  /** The owner's picture, by name, in `assets/ui/backgrounds/` (any of webp, jpg, png). */
  art: string
  /** Width over height of the picture: the scene's size before it loads. */
  ratio: number
  /** How many screens wide the panorama is at most (it never grows past the screen's height). */
  screensWide: number
  spots: Record<VillageZone, VillageSpot>
  /** Sponsors by zone: none yet (a slot that says so is shown). */
  sponsors: Partial<Record<VillageZone, VillageSponsor[]>>
}

/**
 * The scene every Major uses: tents of the expo on the left, the tables and the fire, the podium
 * stage, and the start/finish arch with the course board on the right.
 */
export const DEFAULT_VILLAGE: VillageScene = {
  art: 'major-village',
  ratio: 21 / 9,
  screensWide: 2,
  spots: {
    expo: { x: 0.14, y: 0.6 },
    social: { x: 0.38, y: 0.68 },
    podium: { x: 0.62, y: 0.56 },
    info: { x: 0.86, y: 0.6 },
  },
  sponsors: {},
}

/** The village of the Majors: today the same scene for all (a Major's own scene can be chosen here later). */
export function villageOf(): VillageScene {
  return DEFAULT_VILLAGE
}

/** The scene's picture, if the owner added it; otherwise the village is drawn in code. */
export function villageArt(scene: VillageScene): string | undefined {
  return backgroundNamed(scene.art)
}
