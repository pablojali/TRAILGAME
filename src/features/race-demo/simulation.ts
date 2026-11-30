import { artIn } from './assets'
import type { RaceViewAidStation, RaceViewState, RunnerAppearance } from './types'
import { seededRandom } from './world'

/**
 * A made-up race for the demo: rivals whose speed wanders around the player's, so they come and go.
 * The real race simulation replaces this later by giving the view the same RaceViewState.
 */

const SHORTS = ['black', 'navy', 'grey']
const HAIRS = ['short-dark', 'short-brown', 'short-blond', 'ponytail-dark', 'ponytail-red', 'cap-white']
/**
 * The kits of a sex with back-view art in a folder of runner/ (`clothing` → `lvl1_men_shirt`…,
 * `footwear` → `lvl0_men_shoes`…), by level: every one the owner uploads in Trail Studio shows in the
 * demo. Empty while there is none.
 */
export function kitsFor(folder: 'clothing' | 'footwear', sex: 'men' | 'women'): string[] {
  const prefix = `runner/${folder}/`
  const names = [...new Set(artIn(prefix).map((key) => key.slice(prefix.length).replace(/_f\d+$/, '')))]
  const item = folder === 'clothing' ? 'shirt' : 'shoes'
  // By level, lvl2 before lvl10.
  const level = (name: string) => Number(/^lvl(\d+)/.exec(name)?.[1] ?? 0)
  return names.filter((name) => name.includes(`_${sex}_${item}`)).sort((a, b) => level(a) - level(b) || a.localeCompare(b))
}

/**
 * How many rivals the demo starts with: eight (one for each sex and skin tone), or more when a sex
 * has more shirts or shoes than four runners can wear, so every kit is on someone (owner,
 * 28 November 2026). Men and women alternate, so it is twice the most kits of one sex.
 */
export function startingCast(): number {
  const most = Math.max(...(['men', 'women'] as const).flatMap((sex) => [kitsFor('clothing', sex).length, kitsFor('footwear', sex).length]))
  return Math.max(8, 2 * most)
}

/**
 * The hair seen from behind for a sex and skin tone (`runner/heads/lvl1_women_head_tone3`…), the k-th
 * of those drawn going round them, by level; null while there is none for that tone.
 */
export function headFor(sex: 'men' | 'women', tone: number, k: number): string | null {
  const prefix = 'runner/heads/'
  const level = (name: string) => Number(/^lvl(\d+)/.exec(name)?.[1] ?? 0)
  const heads = artIn(prefix)
    .map((key) => key.slice(prefix.length))
    .filter((name) => name.endsWith(`_${sex}_head_tone${tone}`))
    .sort((a, b) => level(a) - level(b) || a.localeCompare(b))
  return heads.length > 0 ? heads[k % heads.length]! : null
}

/** The shoes of a sex: the first pair the owner uploaded, or a placeholder colour while there is none. */
function shoesFor(sex: 'men' | 'women'): string {
  return kitsFor('footwear', sex)[0] ?? 'orange'
}

/**
 * The k-th kit of a list (owner, 28 November 2026: at least one runner in each shirt and each pair
 * of shoes), going round the list; a fallback while the list is empty.
 */
function kitAt(list: readonly string[], k: number, fallback: string): string {
  return list.length > 0 ? list[k % list.length]! : fallback
}
const PACKS = [null, 'vest-black', 'vest-blue']

/**
 * The packs with back-view art (`runner/accessories/lvl1_men_back`…) for a sex, by level: the
 * owner draws one per sex (29 November 2026: the same picture does not sit right on both). While a
 * sex has none of its own, it borrows the other sex's.
 */
export function packKits(sex: 'men' | 'women'): string[] {
  const prefix = 'runner/accessories/'
  const names = [...new Set(artIn(prefix).map((key) => key.slice(prefix.length).replace(/_f\d+$/, '')))].filter((name) => name.includes('_back'))
  const level = (name: string) => Number(/^lvl(\d+)/.exec(name)?.[1] ?? 0)
  const byLevel = (list: string[]) => list.sort((a, b) => level(a) - level(b) || a.localeCompare(b))
  const own = names.filter((name) => name.includes(`_${sex}_back`))
  return byLevel(own.length > 0 ? own : names)
}

/**
 * Two rivals of each sex in three wear a pack (every third runs without), going round that sex's
 * packs, so with five rivals of a sex three packs are all on someone; none while there is none.
 */
export function packAt(packs: readonly string[], k: number): string | null {
  if (packs.length === 0 || k % 3 === 0) return null
  return packs[(k - Math.floor(k / 3) - 1) % packs.length]!
}

interface SimRival {
  id: string
  /** Metres behind the player (negative = ahead). */
  gap: number
  /** This rival's speed minus a steady 3.2 m/s, metres per second; wanders over time. */
  pace: number
  /** Held at its gap by the debug slider. */
  pinned: boolean
  appearance: RunnerAppearance
}

/**
 * The player: the owner's first full set of back-view layers (26 November 2026): men, tone 3, the
 * level 1 hair and the level 3 tank top.
 */
export const PLAYER_APPEARANCE: RunnerAppearance = { sex: 'men', skin: 'tone-3', hair: 'lvl1_men_head_tone3', shirt: 'lvl3_men_shirt', shorts: 'black', shoes: shoesFor('men'), pack: packKits('men')[0] ?? null, bib: 7 }

/**
 * A segment between aid stations (owner, 28 November 2026): 6 seconds of running with the rivals
 * close by, the last of them braking to a stop beside the aid station's table.
 */
export const SEGMENT_SECONDS = 6
/** The braking at the end of a segment, seconds: the speed falls evenly to 0. */
export const BRAKE_SECONDS = 1.8

/** The player's speed `t` seconds into a segment begun at `speed`. */
export function segmentSpeed(speed: number, t: number): number {
  const brakeFrom = SEGMENT_SECONDS - BRAKE_SECONDS
  if (t <= brakeFrom) return speed
  if (t >= SEGMENT_SECONDS) return 0
  return speed * (1 - (t - brakeFrom) / BRAKE_SECONDS)
}

/** Metres still to run `t` seconds into a segment begun at `speed`, to the stop at the table. */
export function segmentRemaining(speed: number, t: number): number {
  const brakeFrom = SEGMENT_SECONDS - BRAKE_SECONDS
  const brake = (v: number) => (v * v * BRAKE_SECONDS) / (2 * speed)
  if (t >= SEGMENT_SECONDS || speed <= 0) return 0
  if (t <= brakeFrom) return speed * (brakeFrom - t) + (speed * BRAKE_SECONDS) / 2
  return brake(segmentSpeed(speed, t))
}

/** The demo's sponsors: placeholders until Trail Studio sets each race's. */
export const DEMO_SPONSORS = { main: 'Main sponsor', second: '2nd sponsor' }

/** Rival gaps stay between these: far ahead (beyond the horizon) and far behind (out of sight). */
export const GAP_MIN = -170
export const GAP_MAX = 40
const RIVAL_BASE_SPEED = 3.2

export class RaceSimulation {
  speed = 3.2
  /** The segment being run to an aid station, if any: how far into it, and the speed it began at. */
  private segment: { t: number; speed: number; number: number } | null = null
  private segments = 0
  private rivals: SimRival[] = []
  private next = 1
  private readonly random: () => number

  /**
   * The demo starts with the whole cast (owner, 26 November 2026): one rival for each sex and skin
   * tone (and for each kit, `startingCast`), close ahead in a staggered line within 40 m so all show
   * at once, then free to come and go.
   */
  constructor(seed = 11, rivals = startingCast()) {
    this.random = seededRandom(seed)
    for (let i = 0; i < rivals; i++) {
      const id = this.add()
      const rival = this.rivals.find((r) => r.id === id)!
      rival.gap = -(5 + i * Math.min(4.5, 36 / Math.max(1, rivals - 1)))
    }
  }

  get ids(): string[] {
    return this.rivals.map((r) => r.id)
  }

  gapOf(id: string): number | undefined {
    return this.rivals.find((r) => r.id === id)?.gap
  }

  /** Adds a rival far ahead (it appears out of the distance) or, now and then, coming from behind. */
  add(): string {
    const pick = <T>(list: readonly T[]): T => list[Math.floor(this.random() * list.length)]!
    const n = this.next++
    const sex = n % 2 === 0 ? 'women' : 'men'
    /** This rival's place among those of its sex: 0, 1, 2… */
    const k = Math.floor((n - 1) / 2)
    const fromBehind = n % 3 === 0
    const rival: SimRival = {
      id: `rival-${n}`,
      gap: fromBehind ? 12 + this.random() * 10 : -(12 + this.random() * 70),
      pace: fromBehind ? 0.4 + this.random() * 0.3 : (this.random() - 0.5) * 0.6,
      pinned: false,
      appearance: {
        // Men and women in turn, the skin tones 1 to 4 in pairs, so eight rivals are the whole cast
        // (owner art of 26 November 2026). Each wears the next shirt and the next pair of shoes of
        // their sex, so the field shows every kit. Women wear the owner's hair for their skin tone
        // (owner, 30 November 2026); men still run bald.
        sex,
        skin: `tone-${((Math.ceil(n / 2) - 1) % 4) + 1}`,
        hair: ((placeholder) => (sex === 'women' ? (headFor('women', ((Math.ceil(n / 2) - 1) % 4) + 1, k) ?? placeholder) : placeholder))(pick(HAIRS)),
        shirt: kitAt(kitsFor('clothing', sex), k, 'red'),
        shorts: pick(SHORTS),
        shoes: kitAt(kitsFor('footwear', sex), k, 'orange'),
        // The placeholder pick keeps the demo's random draws as they were.
        pack: ((placeholder) => (packKits(sex).length > 0 ? packAt(packKits(sex), k) : placeholder))(pick(PACKS)),
        bib: 10 + n,
      },
    }
    this.rivals.push(rival)
    return rival.id
  }

  /** Removes a rival (the last one when no id is given). */
  remove(id?: string): void {
    const index = id === undefined ? this.rivals.length - 1 : this.rivals.findIndex((r) => r.id === id)
    if (index >= 0) this.rivals.splice(index, 1)
  }

  /** Puts a rival at a gap and holds it there (debug slider), or lets it run again. */
  setGap(id: string, gap: number | null): void {
    const rival = this.rivals.find((r) => r.id === id)
    if (!rival) return
    rival.pinned = gap !== null
    if (gap !== null) rival.gap = Math.max(GAP_MIN, Math.min(GAP_MAX, gap))
  }

  /** Runs a segment to the next aid station at the current speed (at least a jog). */
  startSegment(): void {
    this.segments++
    this.segment = { t: 0, speed: Math.max(this.speed, 2.5), number: this.segments }
  }

  /** Leaves the aid station: back to running at the speed the segment began at. */
  leaveAidStation(): void {
    if (this.segment) this.speed = this.segment.speed
    this.segment = null
  }

  /** Where the runner is: running freely, on a segment to an aid station, or stopped at one. */
  get phase(): 'running' | 'segment' | 'aid-station' {
    if (!this.segment) return 'running'
    return this.segment.t >= SEGMENT_SECONDS ? 'aid-station' : 'segment'
  }

  private aidStation(): RaceViewAidStation | null {
    if (!this.segment) return null
    return { ahead: segmentRemaining(this.segment.speed, this.segment.t), label: `PA ${this.segment.number}`, sponsors: DEMO_SPONSORS }
  }

  step(dt: number): void {
    if (this.segment) {
      this.segment.t = Math.min(SEGMENT_SECONDS, this.segment.t + dt)
      this.speed = segmentSpeed(this.segment.speed, this.segment.t)
    }
    for (const rival of this.rivals) {
      if (rival.pinned) continue
      rival.pace = Math.max(-0.8, Math.min(0.8, rival.pace + (this.random() - 0.5) * 0.6 * dt))
      rival.gap += (this.speed - (RIVAL_BASE_SPEED + rival.pace)) * dt
      // Out of sight at either end, a rival turns around in the field so it comes back.
      if (rival.gap < GAP_MIN) {
        rival.gap = GAP_MIN
        rival.pace = -Math.abs(rival.pace) - 0.1
      } else if (rival.gap > GAP_MAX) {
        rival.gap = GAP_MAX
        rival.pace = Math.abs(rival.pace) + 0.1
      }
    }
  }

  state(): RaceViewState {
    return {
      speed: this.speed,
      runners: this.rivals.map((r) => ({ id: r.id, gapMetros: r.gap, appearance: r.appearance })),
      player: { appearance: PLAYER_APPEARANCE },
      aidStation: this.aidStation(),
    }
  }
}
