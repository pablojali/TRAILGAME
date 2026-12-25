import { useEffect, useRef, useState } from 'react'
import { raceTerrain } from '../../i18n/raceText'
import { difficultyOf, raceFormat } from '../../domain/races/format'
import { Link, useParams, useSearchParams } from 'react-router'
import { useCareer } from '../../app/game/gameContext'
import button from '../../components/Button.module.css'
import { Screen } from '../../components/Screen'
import { Tabs } from '../../components/Tabs'
import { CourseMap } from '../majors/CourseMap'
import { getLevel } from '../../domain/athlete/levels'
import { canEnterAtLevel, getGrossPrizes, getMaximumLevel, getMinimumLevel, getRewardMultiplier } from '../../domain/races/access'
import { PRIZE_BANDS } from '../../domain/races/categories'
import { getRace, type Race } from '../../domain/races/races'
import { useI18n, type MessageKey } from '../../i18n/i18n'

import { weekdayShortKey } from '../../i18n/labels'
import { getRaceWeek, getScheduledEntry } from '../../game-engine/raceSchedule'
import { getFinishedEntries, getPendingEntry, predictShoes, type RaceEntryError } from '../../game-engine/races'
import { raceGearError, type RaceGearError } from '../../game-engine/wear'
import { GearBlock } from '../wear/GearBlock'
import { kmText as wearKm } from '../wear/wearText'
import type { ServerError } from '../../repositories/supabase/careerOpsClient'
import { CourseProfile } from './CourseProfile'
import { courseMapping } from './profile'
import { getRaceSegments } from '../../game-engine/raceEngine'
import { CoachRaceNotice } from '../training/CoachPlanCard'
import { RaceDayPanel } from './RaceDayPanel'
import { Technicality } from './Technicality'
import { bandLabel, courseText, feePaidText, ordinal, percentText, raceTimeText } from './raceText'
import styles from './Races.module.css'

type DetailTab = 'profile' | 'details'

/** A segment's length in km, one decimal. */
function kmText(metres: number, locale: string): string {
  return `${(metres / 1000).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`
}

const ERRORS: Record<RaceEntryError | RaceGearError | ServerError, MessageKey> = {
  'no-shoes-equipped': 'wear.error.noShoes',
  'shoes-worn-out': 'wear.error.shoesWornOut',
  offline: 'races.error.offline',
  'server-error': 'races.error.server-error',
  'unknown-race': 'races.error.unknown-race',
  'already-entered': 'races.error.already-entered',
  'level-too-low': 'races.error.level-too-low',
  'level-too-high': 'races.error.level-too-high',
  'race-scheduled': 'races.error.race-scheduled',
}

export function RaceDetailScreen() {
  const { raceId = '' } = useParams()
  const race = getRace(raceId)
  const { t } = useI18n()
  if (!race) {
    return (
      <Screen title={t('races.notFound')} description={t('races.notFoundDescription')}>
        <Link to="/races" className={`${button.button} ${button.secondary}`}>
          {t('races.backToRaces')}
        </Link>
      </Screen>
    )
  }
  return <RaceDetail race={race} />
}

function RaceDetail({ race }: { race: Race }) {
  const { state } = useCareer()
  const level = getLevel(state.athlete.xp)
  const { t, locale } = useI18n()
  const minimum = getMinimumLevel(race)
  const multiplier = getRewardMultiplier(race, level)
  const prizes = getGrossPrizes(race)
  const mapping = courseMapping(race.id)
  const segments = getRaceSegments(race)
  const [params, setParams] = useSearchParams()
  const tab: DetailTab = params.get('tab') === 'details' ? 'details' : 'profile'

  return (
    <Screen
      eyebrow={t('races.formatRace', { format: t(`format.${raceFormat(race)}`), difficulty: difficultyOf(race) })}
      title={race.name}
      description={courseText(race, t, locale)}
      aside={
        <Link to={`/races?difficulty=${difficultyOf(race)}`} className={styles.back}>
          {t('races.allRaces')}
        </Link>
      }
    >
      {/*
       * Two tabs (owner request, 19 November 2026): the race's profile (map from above, distance and
       * ascent, the course profile, terrain) and its details (level, entry, prizes, results). Entry
       * under both.
       */}
      <div className={styles.tileScreen}>
        <Tabs<DetailTab>
          label={t('races.detailTabs')}
          tabs={[
            { id: 'profile', label: t('races.tab.profile') },
            { id: 'details', label: t('races.tab.details') },
          ]}
          value={tab}
          onChange={(next) => setParams(next === 'profile' ? {} : { tab: next }, { replace: true })}
        >
          {tab === 'profile' ? (
            <dl className={`${styles.tiles} ${styles.grow} ${styles.profileTiles}`}>
              {mapping && (
                <div className={`${styles.tile} ${styles.mapTile}`}>
                  <dt className={styles.srOnly}>{t('races.map')}</dt>
                  <dd>
                    <CourseMap
                      course={mapping.course}
                      runners={[]}
                      label={t('races.mapLabel', { race: race.name })}
                      aidKm={segments.slice(1).map((s) => mapping.toCourseKm(s.startM))}
                      compact
                    />
                  </dd>
                </div>
              )}
              <div className={`${styles.tile} ${mapping ? '' : styles.tileWide}`}>
                <dt>{t('races.distance')}</dt>
                <dd>{race.distanceKm} km</dd>
                <dt className={styles.tileSecondLabel}>{t('races.elevation')}</dt>
                <dd>{race.elevationGainM.toLocaleString(locale)} m</dd>
              </div>
              <div className={`${styles.tile} ${styles.tileWide}`}>
                <dt>{t('races.profileTitle')}</dt>
                <dd>
                  <CourseProfile raceId={race.id} drawn />
                  {/* Each segment's km, ascent and descent (owner request, 19 November 2026). */}
                  <ol className={styles.segmentChips} aria-label={t('races.segmentList')}>
                    {segments.map((s) => (
                      <li key={s.index}>
                        <span className={styles.segmentChipName}>{t('races.segmentShort', { n: s.index + 1 })}</span>
                        <span>{kmText(s.distanceM, locale)}</span>
                        <span className={styles.segmentChipElevation}>
                          ↑{s.gainM.toLocaleString(locale)} ↓{s.lossM.toLocaleString(locale)}
                        </span>
                      </li>
                    ))}
                  </ol>
                </dd>
              </div>
              <div className={`${styles.tile} ${styles.tileWide}`}>
                <dt className={styles.tileHead}>
                  {t('races.terrain')}
                  <Technicality value={race.technicality} />
                </dt>
                <dd>{raceTerrain(race, locale)}</dd>
              </div>
            </dl>
          ) : (
            <dl className={`${styles.tiles} ${styles.grow}`}>
              <div className={styles.tile}>
                <dt>{t('races.recommended')}</dt>
                <dd>
                  {race.recommendedLevel} <span className={styles.tileNote}>{t('races.you', { level })}</span>
                </dd>
              </div>
              <div className={styles.tile}>
                <dt>{t('races.entry')}</dt>
                <dd>
                  {t('races.free')}{' '}
                  <span className={styles.tileNote}>{t('races.levelRange', { min: minimum, max: getMaximumLevel(race) })}</span>
                </dd>
              </div>
              <div className={`${styles.tile} ${styles.tileWide}`}>
                <dt>
                  {t('races.prizes')}
                  {multiplier.coins < 1 && <span className={styles.warning}>{t('races.atYourLevel', { percent: percentText(multiplier.coins) })}</span>}
                </dt>
                <dd>
                  <ul className={styles.prizeRow} aria-label={t('races.prizeList')}>
                    {PRIZE_BANDS.map((band, i) => (
                      <li key={band.label}>
                        <span>{bandLabel(band, locale)}</span>
                        <span>{prizes[i]}</span>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
              <PastResults race={race} />
            </dl>
          )}
        </Tabs>
      </div>

      <div className={styles.entry}>
        <EntryPanel race={race} />
      </div>
    </Screen>
  )
}

/** The best and latest result of this race, as one tile that opens the latest result. */
function PastResults({ race }: { race: Race }) {
  const { state } = useCareer()
  const { t, locale } = useI18n()
  // Finished races only: a DNF (B-6b) has no place to compare.
  const finished = getFinishedEntries(state, race.id).filter((entry) => !entry.result.dnf)
  if (finished.length === 0) return null
  const latest = finished[finished.length - 1]!
  const best = finished.reduce((a, b) => (b.result.position < a.result.position ? b : a))
  return (
    <div className={`${styles.tile} ${styles.tileWide}`}>
      <dt>{t('races.yourResults')}</dt>
      <dd>
        <Link to={`/races/results/${latest.id}`} className={styles.tileLink}>
          <span className={styles.tileValue}>
            {t('races.bestLast', {
              best: ordinal(best.result.position, locale),
              last: ordinal(latest.result.position, locale),
              time: raceTimeText(latest.result.timeS),
            })}
          </span>{' '}
          <span className={styles.tileNote}>
            {t('races.resultsCount', { count: finished.length, week: latest.result.week, day: t(weekdayShortKey(latest.result.day)) })}
          </span>
        </Link>
      </dd>
    </div>
  )
}

/**
 * Entry in one tap (owner request, 7 November 2026: no confirmation step). Free; open within the
 * race's levels.
 */
function EntryPanel({ race }: { race: Race }) {
  const { state, enterRace } = useCareer()
  const level = getLevel(state.athlete.xp)
  const minimum = getMinimumLevel(race)
  const tooLow = level < minimum
  // Above the window (5 below to 2 above the recommended level): the race no longer takes entries.
  const tooHigh = !tooLow && !canEnterAtLevel(race, level)
  const blocked = tooLow || tooHigh
  const entry = getPendingEntry(state, race.id)
  const [message, setMessage] = useState('')
  // The entry waits for the server; a second tap meanwhile does nothing.
  const [entering, setEntering] = useState(false)
  const pending = useRef(false)
  const [justEntered, setJustEntered] = useState(false)
  // The shoes will break during this race (A-5): entering needs an explicit second tap.
  const [warned, setWarned] = useState(false)
  const panel = useRef<HTMLHeadingElement>(null)
  const { t, locale } = useI18n()
  const gearError = raceGearError(state)
  const prediction = predictShoes(state, race)

  // Move focus to the result of entering.
  useEffect(() => {
    if (justEntered) panel.current?.focus()
  }, [justEntered])

  if (entry) {
    return (
      <section className={styles.entryBar} aria-label={t('races.yourEntry')}>
        <h2 ref={panel} tabIndex={-1} className={styles.srOnly}>
          {t('races.entryConfirmed')}
        </h2>
        <p role="status" className={styles.entryTitle}>
          {/* Short (owner request, 25 December 2026). */}
          {t('races.enteredLine', { fee: feePaidText(entry.feePaid, t) })}
        </p>
        {justEntered && <CoachRaceNotice />}
        <RaceDayPanel race={race} entryId={entry.id} />
      </section>
    )
  }

  const scheduled = getScheduledEntry(state)
  const scheduledRace = scheduled && getRace(scheduled.raceId)
  if (scheduled && scheduledRace) {
    return (
      <section className={`${styles.entryBar} ${styles.entryRow}`} aria-label={t('races.enterThis')}>
        <p className={`${styles.entryText} ${styles.warning}`}>{t('races.alreadyEntered', { name: scheduledRace.name })}</p>
        <Link to={`/races/${scheduledRace.id}`} className={`${button.button} ${button.secondary}`}>
          {t('races.goToRace')}
          <span className={styles.srOnly}> {scheduledRace.name}</span>
        </Link>
      </section>
    )
  }

  async function enter(confirmed = false) {
    if (blocked || gearError || pending.current) return
    if (prediction && !prediction.lasts && !confirmed) {
      setWarned(true)
      return
    }
    pending.current = true
    setEntering(true)
    setMessage('')
    const error = await enterRace(race.id)
    pending.current = false
    setEntering(false)
    if (error) {
      setMessage(t(ERRORS[error]))
      return
    }
    setJustEntered(true)
  }

  // A compact bar under the race details (owner request: the entry must not cover them).
  return (
    <section className={`${styles.entryBar} ${styles.entryRow}`} aria-label={t('races.enterThis')}>
      <div className={styles.entryText}>
        <p className={styles.entryTitle}>{t('races.sundayWeek', { week: getRaceWeek(state) })}</p>
        <p>{t('races.free')}</p>
        {message && (
          <p role="alert" className={styles.warning}>
            {message}
          </p>
        )}
        {blocked && (
          <p className={styles.warning} id="race-level">
            {tooLow
              ? t('races.opensAt', { level: minimum, you: level })
              : t('races.closedAbove', { level: getMaximumLevel(race), you: level })}
          </p>
        )}
        {!blocked && gearError && <GearBlock error={gearError} />}
        {!blocked && !gearError && prediction?.lasts && <p className={styles.muted}>{t('wear.lastsRace')}</p>}
        {!blocked && !gearError && prediction && !prediction.lasts && warned && (
          <div role="alert" className={styles.warning} id="shoe-warning">
            <strong>{t('wear.breakTitle')}</strong>
            <p>{t('wear.breakWarning', { station: prediction.aidStation, km: wearKm(prediction.km, locale) })}</p>
          </div>
        )}
      </div>
      {warned && prediction && !prediction.lasts && !gearError ? (
        <button
          type="button"
          className={`${button.button} ${button.danger}`}
          aria-disabled={entering || undefined}
          aria-describedby="shoe-warning"
          onClick={() => void enter(true)}
        >
          {entering ? t('races.entering') : t('wear.enterAnyway')}
        </button>
      ) : (
        <button
          type="button"
          className={`${button.button} ${button.primary}`}
          aria-disabled={blocked || gearError !== null || entering || undefined}
          aria-describedby={blocked ? 'race-level' : gearError ? 'gear-block' : undefined}
          onClick={() => void enter()}
        >
          {entering ? t('races.entering') : t('races.enter')}
        </button>
      )}
    </section>
  )
}

