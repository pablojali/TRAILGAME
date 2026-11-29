/**
 * The race back view (owner brief, 24 November 2026): the runner seen from behind, the trail running
 * to the horizon, rivals ahead and behind. The view only draws a state; it does not know where the
 * state comes from (a simulated generator in the demo, the real race simulation later).
 */

/**
 * How a runner looks from behind. The shirt, pack and hair name the owner's art like the avatar's
 * files by level (`lvl3_men_shirt`…, see backSprites.ts); an id with no art is a placeholder colour of the
 * coded runner, drawn only while there is no body art.
 */
export interface RunnerAppearance {
  /** Whose body art: `men` (default) or `women`. */
  sex?: 'men' | 'women'

  /** Skin tone, e.g. `tone-2` (same ids as the avatar). */
  skin: string
  hair: string
  shirt: string
  shorts: string
  shoes: string
  /** A pack or running vest worn over the shirt, or none. */
  pack: string | null
  /** Race number on the back. */
  bib?: number
}

export interface RaceViewRunner {
  id: string
  /**
   * Metres between this runner and the player: negative is ahead (towards the horizon), positive is
   * behind (towards the camera, then off screen).
   */
  gapMetros: number
  appearance: RunnerAppearance
}

/**
 * The aid station at the end of a segment (owner, 28 November 2026: each segment between aid stations
 * is a few seconds of running that ends with the runner stopping at the aid station's table).
 */
export interface RaceViewAidStation {
  /** Metres from the player to the table: it shrinks to 0 as the runner stops beside it. */
  ahead: number
  /** The sign's text, e.g. `PA 1`. */
  label: string
  /**
   * The race's sponsors on the tent (owner, 29 November 2026: set in Trail Studio, drawn by the
   * engine): the main sponsor on the tent's valance, the second on the table's cloth. A sponsor with
   * a logo in `scene/sponsors/{slug}` shows the logo, else its name.
   */
  sponsors?: { main?: string | null; second?: string | null }
}

export interface RaceViewState {
  /** The player's speed in metres per second (0 = standing). */
  speed: number
  runners: RaceViewRunner[]
  player: { appearance: RunnerAppearance }
  /** The aid station ahead, while the segment ends at one; none while just running. */
  aidStation?: RaceViewAidStation | null
}

/** Where the view reads its state from, once per frame. */
export type RaceViewSource = () => RaceViewState
