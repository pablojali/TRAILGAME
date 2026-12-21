import type { Sex } from '../../domain/athlete/athlete'
import type { SkinToneId } from '../../domain/athlete/appearance'
import type { Translate } from '../../i18n/i18n'

/**
 * The Trail Coach (owner request, 8 November 2026): the player's guide, drawn from the owner's art
 * in assets/coach (prepared by scripts/prepare_coach_art.py). The coach matches the player's runner,
 * derived from the current look every time, so it follows any change made in Appearance.
 */
export type CoachLook = 'dark' | 'asian' | 'light'

/** Skin tone → coach (owner decision, 8 November 2026: tone 4 is the Asian coach for both sexes). */
const LOOK_BY_TONE: Record<SkinToneId, CoachLook> = {
  'tone-1': 'dark',
  'tone-2': 'asian',
  'tone-3': 'light',
  'tone-4': 'asian',
}

export function coachLook(skin: SkinToneId): CoachLook {
  return LOOK_BY_TONE[skin]
}

const PORTRAITS = import.meta.glob<string>('/assets/coach/portraits/*.webp', { eager: true, import: 'default' })

/** The coach's portrait (512 × 512, transparent) for a runner, or null if the art is missing. */
export function coachPortrait(sex: Sex, skin: SkinToneId): string | null {
  return PORTRAITS[`/assets/coach/portraits/${sex === 'male' ? 'men' : 'women'}_${coachLook(skin)}.webp`] ?? null
}

/**
 * The coaches' names (owner request, 21 December 2026): one per portrait, typical of each language
 * (src/i18n/locales/{locale}/coach.json); the Asian coaches are Keiko and Kaito in every language. Shown with the role ("Lucía · Entrenadora") everywhere
 * the coach speaks.
 */
export function coachName(t: Translate, sex: Sex, skin: SkinToneId): string {
  return t(`coach.name.${sex}.${coachLook(skin)}`)
}

/** "Lucía · Entrenadora": the coach's name and role, in the player's language. */
export function coachLabel(t: Translate, sex: Sex, skin: SkinToneId): string {
  return t(`coach.label.${sex}`, { name: coachName(t, sex, skin) })
}

/**
 * Screens of the first welcome, in order (owner request, 19 November 2026): `place`, the coach
 * shows the empty Base Camp (desolate) and says what it is; `camp`, the player chooses their
 * refuge, which comes to life. The welcome then goes inside the refuge, where the coach's moments
 * go on (src/data/coach_moments.csv: improving it, the starter gear, then Home).
 */
export const WELCOME_STEPS = ['place', 'camp'] as const
