import { csvInt, parseCsv } from '../../data/csv'
import coachesCsv from '../../data/coaches.csv?raw'
import { isAttributeId, isSex, type AttributeId, type Sex } from '../athlete/athlete'

/**
 * Coaches (owner decision, 22 December 2026): src/data/coaches.csv. A career has one coach at a
 * time. Free coaches (level 0) keep the player company; paid ones cost coins every 4 training weeks
 * and add a bonus to one attribute during races only, never to the runner's own progression.
 */
export interface Coach {
  id: string
  /** 0 = starter (free), 1 = mid, 2 = elite. */
  level: number
  /** Coins for every period of COACH_PERIOD_WEEKS training weeks; 0 = free. */
  salary: number
  /** Points added to `attribute` in races; 0 = none. */
  bonus: number
  attribute: AttributeId | null
  sex: Sex
  /** assets/coach/portraits/<portrait>.webp */
  portrait: string
}

/** Training weeks one salary pays for (owner decision, 22 December 2026). */
export const COACH_PERIOD_WEEKS = 4

const ID = /^[a-z][a-z0-9-]{0,31}$/

export function parseCoaches(text: string): Coach[] {
  const coaches = parseCsv(text).map((row, i): Coach => {
    const where = `coaches.csv row ${i + 2}`
    if (!ID.test(row.id ?? '')) throw new Error(`${where}: id "${row.id}" must be lowercase letters, digits or -`)
    const level = csvInt(row.level, `${where} level`)
    const salary = csvInt(row.salary, `${where} salary`)
    const bonus = csvInt(row.bonus, `${where} bonus`)
    if (level < 0 || salary < 0 || bonus < 0) throw new Error(`${where}: level, salary and bonus must be 0 or more`)
    const attribute = row.attribute ? row.attribute : null
    if (attribute !== null && !isAttributeId(attribute)) throw new Error(`${where}: unknown attribute "${attribute}"`)
    if (bonus > 0 && attribute === null) throw new Error(`${where}: a bonus needs an attribute`)
    if (!isSex(row.sex)) throw new Error(`${where}: sex must be female or male`)
    if (!row.portrait) throw new Error(`${where}: a portrait is needed`)
    return { id: row.id!, level, salary, bonus, attribute, sex: row.sex, portrait: row.portrait }
  })
  const ids = new Set<string>()
  for (const coach of coaches) {
    if (ids.has(coach.id)) throw new Error(`coaches.csv: "${coach.id}" appears twice`)
    ids.add(coach.id)
  }
  if (!coaches.some((c) => c.salary === 0)) throw new Error('coaches.csv: at least one coach must be free (salary 0)')
  return coaches
}

export const COACHES: readonly Coach[] = parseCoaches(coachesCsv)

export function getCoach(id: string | undefined): Coach | undefined {
  return COACHES.find((c) => c.id === id)
}

/** The coach of a new career, and of a player whose paid coach could not be paid: the first free one. */
export const DEFAULT_COACH: Coach = COACHES.find((c) => c.salary === 0)!
