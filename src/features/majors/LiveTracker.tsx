import { useMemo } from 'react'
import { getRace } from '../../domain/races/races'
import { checkpointShares, liveStandings, LIVE_CHECKPOINTS, majorField } from '../../game-engine/majorRace'
import { useI18n } from '../../i18n/i18n'
import type { LiveRace as LiveRaceView } from '../../server/majorOps'
import type { RaceSegment } from '../../game-engine/raceEngine'
import { durationText } from '../races/raceText'
import { courseMapping, heightAt as profileHeight, segmentProfile } from '../races/profile'
import { CourseMap } from './CourseMap'
import styles from './Majors.module.css'

const WIDTH = 100
const HEIGHT = 34

/**
 * The live tracking of a running Major segment (owner request, 14 November 2026): the segment's
 * profile with its checkpoints, how many runners are at each one and where the player is, and the
 * live top 5 with the player's place. The server ran the segment when it started and sends each
 * runner's departure and arrival; the race is revealed one checkpoint at a time over the running
 * phase, so nothing is asked of the server between checkpoints. At the last checkpoint the order is
 * the official one.
 */
export function LiveTracker({ race, raceId, ends, now }: { race: LiveRaceView; raceId: string; ends: number; now: number }) {
  const segment = useMemo(() => {
    const course = getRace(raceId)
    return course ? (majorField(course).segments[race.category.segment] ?? null) : null
  }, [raceId, race.category.segment])
  if (!segment || race.live.length === 0) return null
  const length = race.runningS * 1000
  const share = Math.min(1, Math.max(0, 1 - (ends - now) / length))
  const step = Math.min(LIVE_CHECKPOINTS, Math.floor(share * LIVE_CHECKPOINTS + 1e-9))
  return <SegmentTracker raceId={raceId} segment={segment} number={race.category.segment + 1} runners={race.live} step={step} />
}

/** A runner on the tracked segment. */
export interface TrackedRunner {
  slot: number
  name: string
  me: boolean
  departS: number
  arriveS: number
}

/**
 * The live tracking of one segment at checkpoint `step` (0 to `LIVE_CHECKPOINTS`): shared by the
 * Majors and, since 30 November 2026 (owner request), the NPC races between aid stations.
 */
export function SegmentTracker({
  raceId,
  segment,
  number,
  runners,
  step,
  follow = false,
  compact = false,
}: {
  raceId: string
  segment: RaceSegment
  /** 1-based, for the map's label. */
  number: number
  runners: readonly TrackedRunner[]
  /** The checkpoint reached, 0 to `LIVE_CHECKPOINTS`; a fraction moves the runners between two. */
  step: number
  /** The clock follows the player (their departure to their arrival) instead of the whole field. */
  follow?: boolean
  /** Without the top 5 (a race against NPCs, owner request 22 December 2026: no scrolling). */
  compact?: boolean
}) {
  const { t } = useI18n()
  const shares = useMemo(() => checkpointShares(segment.pieces), [segment])
  if (runners.length === 0 || shares.length === 0) return null

  const me = runners.find((r) => r.me)
  const clockSpan = follow && me ? { fromS: me.departS, toS: me.arriveS } : undefined
  const rows = liveStandings(runners, shares, step, clockSpan)
  const passed = Math.floor(step + 1e-9)
  const before = passed > 0 ? liveStandings(runners, shares, passed - 1, clockSpan) : rows
  const bySlot = new Map(runners.map((r) => [r.slot, r]))
  const mine = rows.find((r) => bySlot.get(r.slot)?.me)
  const minePrevious = mine && before.find((r) => r.slot === mine.slot)
  const change = mine && minePrevious ? minePrevious.position - mine.position : 0
  const leader = rows[0]!
  const km = (distanceShare: number) => ((segment.startM + distanceShare * segment.distanceM) / 1000).toFixed(1)

  // The profile (the real one from the race's GPX, else the pieces' climbs and descents), the
  // checkpoints along it.
  const points = segmentProfile(raceId, segment)
  const mapping = courseMapping(raceId)
  const x = points[points.length - 1]![0]
  const ys = points.map((p) => p[1])
  const low = Math.min(...ys)
  const span = Math.max(Math.max(...ys) - low, 150)
  const heightAt = (metres: number) => profileHeight(points, metres)
  const toX = (distanceShare: number) => distanceShare * WIDTH
  const toY = (elevation: number) => HEIGHT - 4 - ((elevation - low) / span) * (HEIGHT - 12)
  const line = points.map(([px, py]) => `${toX(px / Math.max(x, 1)).toFixed(1)},${toY(py).toFixed(1)}`).join(' ')
  const counts = new Map<number, number>()
  for (const row of rows) counts.set(row.checkpoint, (counts.get(row.checkpoint) ?? 0) + 1)
  const marks = [0, ...shares.map((c) => c.distanceShare)]

  // Live gaps to the runners just ahead and just behind the player (owner request, 15 November 2026).
  const between = (front: (typeof rows)[number], back: (typeof rows)[number]) => {
    if (front.checkpoint === back.checkpoint && front.passedAtS !== null && back.passedAtS !== null) return durationText(back.passedAtS - front.passedAtS)
    const points = front.checkpoint - back.checkpoint
    return points === 1 ? t('major.live.tracker.behindOne') : t('major.live.tracker.behind', { n: points })
  }
  const ahead = mine && mine.position > 1 ? rows[mine.position - 2] : undefined
  const behind = mine ? rows[mine.position] : undefined

  const gap = (row: (typeof rows)[number]) => {
    if (row.slot === leader.slot) return t('major.live.tracker.leader')
    if (row.checkpoint === leader.checkpoint && row.passedAtS !== null && leader.passedAtS !== null) return `+${durationText(row.passedAtS - leader.passedAtS)}`
    const behind = leader.checkpoint - row.checkpoint
    return behind === 1 ? t('major.live.tracker.behindOne') : t('major.live.tracker.behind', { n: behind })
  }

  return (
    <section className={styles.tracker} aria-label={t('major.live.tracker.title', { n: passed, total: LIVE_CHECKPOINTS })}>
      <div className={styles.trackerHead}>
        <strong>{t('major.live.tracker.title', { n: passed, total: LIVE_CHECKPOINTS })}</strong>
        <span>{t('major.live.tracker.km', { km: km(leader.distanceShare) })}</span>
      </div>
      <svg className={styles.trackerProfile} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
        <polygon points={`0,${HEIGHT} ${line} ${WIDTH},${HEIGHT}`} />
        <polyline points={line} />
        {marks.map((m, i) => (
          <line key={i} className={i <= passed ? styles.markPassed : styles.mark} x1={toX(m)} x2={toX(m)} y1={0} y2={HEIGHT} />
        ))}
      </svg>
      {/* Runners at each checkpoint, and the player's pin, over the profile. */}
      <div className={styles.trackerDots} aria-hidden="true">
        {marks.map((m, i) => {
          const n = counts.get(i) ?? 0
          if (!n) return null
          const top = (toY(heightAt(m * segment.distanceM)) / HEIGHT) * 100
          return (
            <span key={i} className={styles.dotGroup} style={{ left: `${toX(m)}%`, top: `${top}%` }}>
              {n}
            </span>
          )
        })}
        {mine && (
          <span className={styles.dotMe} style={{ left: `${toX(mine.progress)}%` }}>
            {t('major.live.you')}
          </span>
        )}
      </div>
      {/* Seen from above (owner design, 18 November 2026): the segment over a real map, the runners on it. */}
      {mapping && (
        <CourseMap
          course={mapping.course}
          fromKm={mapping.toCourseKm(segment.startM)}
          toKm={mapping.toCourseKm(segment.startM + segment.distanceM)}
          runners={[...rows].sort((a, b) => a.slot - b.slot).map((row) => ({ km: mapping.toCourseKm(segment.startM + row.progress * segment.distanceM), me: !!bySlot.get(row.slot)?.me }))}
          label={t('major.map.label', { n: number })}
        />
      )}
      <div className={styles.trackerBox}>
        {!compact && (
          <ol className={styles.trackerTop}>
            {rows.slice(0, 5).map((row) => {
              const runner = bySlot.get(row.slot)!
              return (
                <li key={row.slot} aria-current={runner.me || undefined}>
                  <span className={styles.pos}>{row.position}</span>
                  <span className={styles.who}>{runner.name}</span>
                  <span className={styles.gap}>{gap(row)}</span>
                </li>
              )
            })}
          </ol>
        )}
        {/* Ahead, the player, behind: one row of three (owner request, 22 December 2026). */}
        {mine && (
          <dl className={styles.gapCards}>
            <div>
              <dt>{ahead ? t('major.live.ahead', { name: bySlot.get(ahead.slot)!.name }) : t('major.live.leading')}</dt>
              <dd className={styles.gapAhead}>{ahead ? `+${between(ahead, mine)}` : '—'}</dd>
            </div>
            <div className={styles.gapMe}>
              <dt>{t('major.live.you')}</dt>
              <dd>
                <b>{mine.position}º</b> / {rows.length}
              </dd>
              <span className={styles.gapMeKm}>
                {t('major.live.tracker.km', { km: km(mine.progress) })}
                {change !== 0 && (
                  <span className={change > 0 ? styles.positionUp : styles.positionDown}>
                    {change > 0 ? ` ▲ +${change}` : ` ▼ ${change}`}
                  </span>
                )}
              </span>
            </div>
            <div>
              <dt>{behind ? t('major.live.behind', { name: bySlot.get(behind.slot)!.name }) : t('major.live.last')}</dt>
              <dd>{behind ? between(mine, behind) : '—'}</dd>
            </div>
          </dl>
        )}
      </div>
    </section>
  )
}
