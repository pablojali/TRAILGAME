/**
 * Screen backgrounds (owner request, 31 October 2026). Each section of the app has a scene; the
 * owner's illustration is used when it exists in `assets/ui/backgrounds/{scene}.{webp,jpg,png}`,
 * otherwise a scene drawn in code (Backdrop.tsx). Race cards use `assets/ui/races/{race id}.*` the
 * same way. Cosmetic only.
 */
export type BackdropScene =
  | 'dashboard'
  | 'training'
  | 'equipment'
  | 'races'
  /** A race in progress: the aid station (owner image, 1 November 2026). */
  | 'aid-station'
  /** A race result: the finish arch (owner image, 1 November 2026). */
  | 'finish'
  | 'career'
  | 'settings'
  /** The coach's welcome: the bare, empty refuge before the player chooses theirs (owner request, 19 November 2026). */
  | 'empty-camp'

const BACKGROUNDS = import.meta.glob<string>('/assets/ui/backgrounds/*.{webp,jpg,jpeg,png}', {
  eager: true,
  query: '?url',
  import: 'default',
})

const RACE_PHOTOS = import.meta.glob<string>('/assets/ui/races/*.{webp,jpg,jpeg,png}', {
  eager: true,
  query: '?url',
  import: 'default',
})

function byName(files: Record<string, string>, name: string): string | undefined {
  const key = Object.keys(files).find((path) => path.slice(path.lastIndexOf('/') + 1).replace(/\.\w+$/, '') === name)
  return key === undefined ? undefined : files[key]
}

/** The owner's background for a scene, if there is one. */
export function backgroundImage(scene: BackdropScene): string | undefined {
  return byName(BACKGROUNDS, scene)
}

/**
 * Any of the owner's backgrounds by file name (e.g. `major-village`): for scenes that are not a
 * section of the app, such as the Major Village (owner request, 4 December 2026).
 */
export function backgroundNamed(name: string): string | undefined {
  return byName(BACKGROUNDS, name)
}

/** The owner's photo of a race, if there is one (e.g. `RACE-001.webp`). */
export function racePhoto(raceId: string): string | undefined {
  return byName(RACE_PHOTOS, raceId)
}

/**
 * The scene of a route: each screen takes the scene of the section it belongs to. `raceInProgress`:
 * on the race screen, the aid station once the race has started; before it (the preparation) the
 * start/finish arch (owner request, 1 November 2026).
 */
export function sceneForPath(pathname: string, raceInProgress = false): BackdropScene {
  const section = pathname.split('/')[1] ?? ''
  switch (section) {
    case '':
    case 'attributes':
      return 'dashboard'
    case 'training':
      return 'training'
    case 'base-camp':
    case 'equipment':
    case 'appearance':
      return 'equipment'
    case 'majors':
      // A Sunday Major: the start-line picture (its own banner shows inside the screen).
      return 'finish'
    case 'races':
      if (pathname.startsWith('/races/run/')) return raceInProgress ? 'aid-station' : 'finish'
      if (pathname.startsWith('/races/results/')) return 'finish'
      return 'races'
    case 'career':
      return 'career'
    default:
      return 'settings'
  }
}
