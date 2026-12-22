import type { Coach } from '../../domain/coaches/coaches'
import type { Translate } from '../../i18n/i18n'

/**
 * The Trail Coach (owner request, 8 November 2026): the player's guide, drawn from the owner's art
 * in assets/coach (prepared by scripts/prepare_coach_art.py). Since 22 December 2026 it is the coach
 * the player chose (src/data/coaches.csv, src/game-engine/coaches.ts), the same whatever the
 * runner looks like.
 */
const PORTRAITS = import.meta.glob<string>('/assets/coach/portraits/*.webp', { eager: true, import: 'default' })

/** The coach's portrait (512 × 512, transparent), or null if the art is missing. */
export function coachPortrait(coach: Coach): string | null {
  return PORTRAITS[`/assets/coach/portraits/${coach.portrait}.webp`] ?? null
}

/** The coach's name in the player's language (src/i18n/locales/{locale}/coach.json, coach.name.<id>). */
export function coachName(t: Translate, coach: Coach): string {
  return t(`coach.name.${coach.id}` as Parameters<Translate>[0])
}

/** "Anna · Entrenadora": the coach's name and role, in the player's language. */
export function coachLabel(t: Translate, coach: Coach): string {
  return t(`coach.label.${coach.sex}`, { name: coachName(t, coach) })
}

/**
 * Screens of the first welcome, in order (owner request, 19 November 2026): `place`, the coach
 * shows the empty Base Camp (desolate) and says what it is; `camp`, the player chooses their
 * refuge, which comes to life. The welcome then goes inside the refuge, where the coach's moments
 * go on (src/data/coach_moments.csv: improving it, the starter gear, then Home).
 */
export const WELCOME_STEPS = ['place', 'camp'] as const
