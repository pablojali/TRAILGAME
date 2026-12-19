import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import button from '../../../components/Button.module.css'
import { Chips, Tabs } from '../../../components/Tabs'
import { getEquipmentItem } from '../../../domain/equipment/items'
import { getRace } from '../../../domain/races/races'
import { majorField } from '../../../game-engine/majorRace'
import { useI18n, type MessageKey } from '../../../i18n/i18n'
import { getMajorService } from '../../../repositories/supabase/majorClient'
import type { LiveRace as LiveRaceView, PlayerMajor } from '../../../server/majorOps'
import { ItemCard, ItemDetail } from '../../equipment/EquipmentScreen'
import { CourseProfile } from '../../races/CourseProfile'
import { courseMapping } from '../../races/profile'
import { raceTimeText } from '../../races/raceText'
import { CourseMap } from '../CourseMap'
import { Standings } from '../LiveRace'
import { VillageDrawing } from './VillageDrawing'
import { sponsorLink, sponsorLogo, VILLAGE_ZONES, villageArt, villageOf, zoneMedia, type VillageAction, type VillageScene, type VillageSponsor, type VillageZone } from './village'
import styles from './Village.module.css'

/** How many screens wide a place's picture is at most (as the village's, about the Base Camp's). */
const PLACE_SCREENS_WIDE = 2.8

const ZONE_LABELS: Record<VillageZone, MessageKey> = {
  expo: 'major.village.zone.expo',
  social: 'major.village.zone.social',
  podium: 'major.village.zone.podium',
  info: 'major.village.zone.info',
}

const ACTION_LABELS: Record<VillageAction, MessageKey> = {
  shop: 'major.village.action.shop',
  chat: 'major.village.action.chat',
  podium: 'major.village.action.podium',
  info: 'major.village.action.info',
}

const ACTION_TEXTS: Record<VillageAction, MessageKey> = {
  shop: 'major.village.expo.text',
  chat: 'major.village.social.text',
  podium: 'major.village.podium.text',
  info: 'major.village.info.text',
}

type InfoTab = 'event' | 'plan' | 'course'

/**
 * The Major Village (owner request, 4 December 2026): a big race's village in one still panorama,
 * the same for every Major, with four places to go: the Expo (the brands' tents and the gear shop),
 * the Social area (the tables, the fire and the Major's public chat), the Podium (awards and
 * standings) and Race Info (the event, the plan and the course). Since 5 December 2026 (owner
 * feedback: "like the Base Camp") the Major opens straight on it, edge to edge: its name and clock
 * above, Register / READY below, and each place opens as a sheet over the village. Race Info holds
 * the Event and Plan that were tabs before.
 */
export function MajorVillage({
  major,
  distance,
  chatOpen,
  onChat,
  clock,
  footer,
  event,
  plan,
  onRace,
}: {
  major: PlayerMajor
  /** The distance looked at on the Event tab: the course starts on it. */
  distance: string
  /** Whether the Major's chat room is open (from registration until a day after the finish). */
  chatOpen: boolean
  onChat(): void
  /** The countdown to the start, at the top. */
  clock?: ReactNode
  /** Register, Withdraw, READY and their messages: at the end of Race info's Event. */
  footer: ReactNode
  /** Race Info's Event and Plan. */
  event: ReactNode
  plan: ReactNode
  /** On the grid of a finished Major: back to its race and results. */
  onRace?: () => void
}) {
  const { t } = useI18n()
  const scene = villageOf()
  const [zone, setZone] = useState<VillageZone | null>(null)
  // A place first shows its picture or video on the whole screen; a tap on it goes in (owner
  // request, 5 December 2026). A place without one opens at once.
  const [inside, setInside] = useState(false)
  const media = zone ? zoneMedia(zone) : null
  const close = () => {
    setZone(null)
    setInside(false)
  }
  const [infoTab, setInfoTab] = useState<InfoTab>('event')
  return (
    <section className={styles.stage} aria-labelledby="major-title">
      <title>{`${major.name} · Trail Running Manager`}</title>
      <VillagePanorama scene={scene} label={t('major.village.label', { name: major.name })}>
        {VILLAGE_ZONES.map((id) => (
          <button
            key={id}
            type="button"
            className={styles.spot}
            style={{ left: `${scene.spots[id].x * 100}%`, top: `${scene.spots[id].y * 100}%` }}
            onClick={() => {
              setInfoTab('event')
              setInside(!zoneMedia(id))
              setZone(id)
            }}
          >
            <span className={styles.ring} aria-hidden="true" />
            <span className={styles.spotLabel}>{t(ZONE_LABELS[id])}</span>
          </button>
        ))}
      </VillagePanorama>
      <header className={styles.top}>
        <Link to="/races" className={styles.pill} aria-label={t('races.title')}>
          ‹
        </Link>
        <div className={styles.heading}>
          <p className={styles.eyebrow}>{t('major.eyebrow')}</p>
          <h1 id="major-title" className={styles.title}>
            {major.name}
          </h1>
        </div>
        {clock}
      </header>
      <div className={styles.topActions}>
        {onRace && (
          <button type="button" className={styles.pill} onClick={onRace}>
            {t('major.village.toRace')}
          </button>
        )}
        {chatOpen && (
          <button type="button" className={styles.pill} onClick={onChat}>
            {t('chat.majorButton')}
          </button>
        )}
      </div>
      <p className={styles.swipe} aria-hidden="true">
        {t('basecamp.swipe')}
      </p>
      {zone && media && (
        <div className={styles.place}>
          {/* The place's picture as tall as the screen, swiped sideways (owner request, 5 December 2026); a tap goes in. */}
          <PlaceScroller zone={zone} label={t(ZONE_LABELS[zone])} onTap={() => setInside(true)} />
          {!inside && (
            <>
              <div className={styles.placeEnter}>
                <span className={styles.placeName}>{t(ZONE_LABELS[zone])}</span>
                <button type="button" className={styles.placeHint} aria-label={t('major.village.enter', { place: t(ZONE_LABELS[zone]) })} onClick={() => setInside(true)}>
                  {t('major.village.tapToEnter')}
                </button>
              </div>
              <button type="button" className={`${styles.pill} ${styles.placeBack}`} onClick={close}>
                ← {t('major.village.back')}
              </button>
            </>
          )}
        </div>
      )}
      {zone && inside && (
        <div className={styles.sheetBack} role="presentation" onClick={(e) => e.target === e.currentTarget && (media ? setInside(false) : close())}>
          <section className={styles.zone} style={{ transformOrigin: `${scene.spots[zone].x * 100}% ${scene.spots[zone].y * 100}%` }} aria-labelledby="village-zone-title">
            <header className={styles.zoneHead}>
              <button type="button" className={styles.back} onClick={close}>
                ← {t('major.village.back')}
              </button>
              <h2 id="village-zone-title" className={styles.zoneTitle}>
                {t(ZONE_LABELS[zone])}
              </h2>
            </header>
            <div className={styles.zoneBody}>
              {/* What the place offers, as the owner chose it in Trail Studio (owner request, 4 December 2026). */}
              {scene.actions[zone].map((action) => (
                <section key={action} className={styles.action} aria-label={t(ACTION_LABELS[action])}>
                  {scene.actions[zone].length > 1 && <h3 className={styles.subTitle}>{t(ACTION_LABELS[action])}</h3>}
                  {action !== 'info' && <p className={styles.hint}>{t(ACTION_TEXTS[action])}</p>}
                  {action === 'shop' ? (
                    <ShopAction items={scene.shop} />
                  ) : action === 'chat' ? (
                    <SocialZone chatOpen={chatOpen} onChat={onChat} />
                  ) : action === 'podium' ? (
                    <PodiumZone major={major} />
                  ) : (
                    <Tabs<InfoTab>
                      label={t('major.village.zone.info')}
                      tabs={[
                        { id: 'event', label: t('major.tab.event') },
                        { id: 'plan', label: t('major.tab.plan') },
                        { id: 'course', label: t('major.village.action.info') },
                      ]}
                      value={infoTab}
                      onChange={setInfoTab}
                    >
                      {infoTab === 'event' ? (
                        <>
                          {event}
                          <div className={styles.sheetFooter}>{footer}</div>
                        </>
                      ) : infoTab === 'plan' ? (
                        plan
                      ) : (
                        <InfoZone major={major} distance={distance} />
                      )}
                    </Tabs>
                  )}
                </section>
              ))}
              <Sponsors sponsors={scene.sponsors[zone] ?? []} />
            </div>
          </section>
        </div>
      )}
    </section>
  )
}

/**
 * The village picture, wider than the screen and swiped sideways, at most `screensWide` screens
 * wide; the places sit on it at their share of its width and height. Without the owner's picture,
 * the village drawn in code.
 */
function VillagePanorama({ scene, label, children }: { scene: VillageScene; label: string; children: ReactNode }) {
  const art = villageArt(scene)
  const [ratio, setRatio] = useState(scene.ratio)
  const scroller = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ width: number; height: number } | null>(null)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const measure = () => setBox({ width: el.clientWidth, height: el.clientHeight })
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const height = box && box.width > 0 && box.height > 0 ? Math.min(box.height, (box.width * scene.screensWide) / ratio) : null
  // It opens on the middle of the village.
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && height !== null) el.scrollLeft = Math.max(0, (height * ratio - el.clientWidth) / 2)
  }, [height, ratio])
  const size: CSSProperties = height === null ? { aspectRatio: String(ratio), height: '100%' } : { height, width: height * ratio }
  return (
    <div className={styles.village}>
      {art && <div className={styles.blur} style={{ backgroundImage: `url(${art})` }} aria-hidden="true" />}
      <div ref={scroller} className={styles.scroller} tabIndex={0} role="group" aria-label={label}>
        <div className={styles.scene} style={size}>
          {art ? (
            <img
              className={styles.picture}
              src={art}
              alt=""
              draggable={false}
              onLoad={(e) => {
                const { naturalWidth: w, naturalHeight: h } = e.currentTarget
                if (w > 0 && h > 0 && Math.abs(w / h - ratio) > 0.01) setRatio(w / h)
              }}
            />
          ) : (
            <VillageDrawing className={styles.picture} />
          )}
          {children}
        </div>
      </div>
    </div>
  )
}

function Sponsors({ sponsors }: { sponsors: readonly VillageSponsor[] }) {
  const { t } = useI18n()
  return (
    <section className={styles.sponsors} aria-label={t('major.village.sponsors')}>
      <h3>{t('major.village.sponsors')}</h3>
      {sponsors.length === 0 ? (
        <p className={styles.hint}>{t('major.village.sponsors.none')}</p>
      ) : (
        <ul>
          {sponsors.map((s) => {
            const logo = sponsorLogo(s.logo)
            const face = logo ? <img src={logo} alt={s.name} /> : <span>{s.name}</span>
            return (
              <li key={s.name}>
                {sponsorLink(s) ? (
                  <a href={sponsorLink(s)} target="_blank" rel="noreferrer noopener">
                    {face}
                  </a>
                ) : (
                  face
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/**
 * A place's picture or video, wider than the screen and swiped left and right (owner request,
 * 5 December 2026), opening on its middle. Like the village and the Base Camp it is at most
 * `PLACE_SCREENS_WIDE` screens wide (owner request, 6 December 2026: zoomed out, everything looked
 * too close); what is left above and below shows the picture blurred. A tap (not a swipe) goes in.
 */
function PlaceScroller({ zone, label, onTap }: { zone: VillageZone; label: string; onTap(): void }) {
  const media = zoneMedia(zone)
  const scroller = useRef<HTMLDivElement>(null)
  const [ratio, setRatio] = useState(16 / 9)
  const [box, setBox] = useState<{ width: number; height: number } | null>(null)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const measure = () => setBox({ width: el.clientWidth, height: el.clientHeight })
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const height = box && box.width > 0 && box.height > 0 ? Math.min(box.height, (box.width * PLACE_SCREENS_WIDE) / ratio) : null
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && height !== null) el.scrollLeft = Math.max(0, (height * ratio - el.clientWidth) / 2)
  }, [height, ratio, zone])
  if (!media) return null
  const size: CSSProperties = height === null ? { height: '100%' } : { height, width: height * ratio }
  const still = media.kind === 'video' ? media.poster : media.src
  const shape = (w: number, h: number) => {
    if (w > 0 && h > 0 && Math.abs(w / h - ratio) > 0.01) setRatio(w / h)
  }
  return (
    <>
      {still && <div className={styles.blur} style={{ backgroundImage: `url(${still})` }} aria-hidden="true" />}
      <div ref={scroller} className={styles.placeScroller} tabIndex={0} role="group" aria-label={label} onClick={onTap}>
        {media.kind === 'video' ? (
          <video
            className={styles.placeMedia}
            style={size}
            src={media.src}
            poster={media.poster}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-hidden="true"
            onLoadedMetadata={(e) => shape(e.currentTarget.videoWidth, e.currentTarget.videoHeight)}
          />
        ) : (
          <img className={styles.placeMedia} style={size} src={media.src} alt="" draggable={false} onLoad={(e) => shape(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} />
        )}
      </div>
    </>
  )
}

/**
 * The village's shop (owner request, 4 December 2026): the items the owner put on sale here (gels
 * and bars, poles, packs, shoes, race shirts…), bought exactly as in the shop or Look, with the same
 * cards; the same items are sold there too.
 */
function ShopAction({ items }: { items: readonly string[] }) {
  const { t } = useI18n()
  const [open, setOpen] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const list = items.flatMap((id) => {
    const item = getEquipmentItem(id)
    return item ? [item] : []
  })
  const item = open ? list.find((i) => i.id === open) : undefined
  const note = message && (
    <p role="status" className={styles.note}>
      {message}
    </p>
  )
  if (item) {
    return (
      <>
        <ItemDetail item={item} backLabel={t('major.village.zone.expo')} onBack={() => setOpen(null)} onMessage={setMessage} />
        {note}
      </>
    )
  }
  return (
    <>
      {note}
      {list.length === 0 ? (
        <p className={styles.note}>{t('major.village.shop.empty')}</p>
      ) : (
        <ul className={styles.shop} aria-label={t('major.village.action.shop')}>
          {list.map((i) => (
            <li key={i.id}>
              <ItemCard
                item={i}
                onOpen={(id) => {
                  setMessage('')
                  setOpen(id)
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function SocialZone({ chatOpen, onChat }: { chatOpen: boolean; onChat(): void }) {
  const { t } = useI18n()
  return chatOpen ? (
    <button type="button" className={`${button.button} ${button.primary}`} onClick={onChat}>
      {t('major.village.social.open')}
    </button>
  ) : (
    <p className={styles.note}>{t('major.village.social.closed')}</p>
  )
}

/**
 * The podium: the top three of the player's category and its standings, once the race has run.
 * The server shows a race to the runners on its grid only, so others are told so.
 */
function PodiumZone({ major }: { major: PlayerMajor }) {
  const { t } = useI18n()
  const raced = major.registration?.status === 'RACING'
  const [race, setRace] = useState<LiveRaceView | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!raced) return
    let alive = true
    const service = getMajorService()
    if (!service) {
      setError('offline')
      return
    }
    void service.race({ action: 'race-state', id: major.id }).then((answer) => {
      if (!alive) return
      if (answer.ok) setRace(answer.race)
      else setError(answer.error)
    })
    return () => {
      alive = false
    }
  }, [raced, major.id])
  if (!raced) return <p className={styles.note}>{t(major.status === 'FINISHED' ? 'major.village.podium.notRaced' : 'major.village.podium.later')}</p>
  if (!race) return <p className={styles.note}>{error ? t(`major.error.${error}` as MessageKey) : t('major.loading')}</p>
  if (race.category.phase !== 'FINISHED') return <p className={styles.note}>{t('major.village.podium.later')}</p>
  const top = race.standings.filter((row) => !row.dnf).slice(0, 3)
  return (
    <>
      <h3 className={styles.subTitle}>{t('major.village.podium.title', { category: race.category.name })}</h3>
      <ol className={styles.podium} aria-label={t('major.village.zone.podium')}>
        {top.map((row) => (
          <li key={row.slot} className={styles[`step${row.position}`]} aria-current={row.me || undefined}>
            <span className={styles.stepPlace}>{row.position}</span>
            <strong>{row.name}</strong>
            <span>{raceTimeText(row.timeS)}</span>
          </li>
        ))}
      </ol>
      <Standings race={race} />
    </>
  )
}

/** The course of one of the Major's distances: its figures, profile, map and aid stations. */
function InfoZone({ major, distance }: { major: PlayerMajor; distance: string }) {
  const { t, locale } = useI18n()
  const [picked, setPicked] = useState(distance)
  const races = major.raceIds.flatMap((id) => {
    const race = getRace(id)
    return race ? [race] : []
  })
  const race = getRace(picked) ?? races[0]
  if (!race) return null
  const segments = majorField(race).segments
  // Where each aid station is, in km from the start; the last cut is the finish.
  const cuts = segments.reduce<number[]>((at, s) => [...at, (at.at(-1) ?? 0) + s.distanceM], [])
  const aidM = cuts.slice(0, -1)
  const mapping = courseMapping(race.id)
  const km = (m: number) => (m / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })
  return (
    <>
      {races.length > 1 && (
        <Chips
          label={t('major.distances')}
          options={[...races].sort((a, b) => a.distanceKm - b.distanceKm).map((r) => ({ id: r.id, label: r.name }))}
          value={race.id}
          onChange={setPicked}
        />
      )}
      <h3 className={styles.subTitle}>{race.name}</h3>
      <dl className={styles.facts}>
        <div>
          <dt>{t('major.village.info.distance')}</dt>
          <dd>{race.distanceKm.toLocaleString(locale)} km</dd>
        </div>
        <div>
          <dt>{t('major.village.info.gain')}</dt>
          <dd>+{race.elevationGainM.toLocaleString(locale)} m</dd>
        </div>
        <div>
          <dt>{t('major.village.info.technicality')}</dt>
          <dd>{race.technicality} / 5</dd>
        </div>
        <div>
          <dt>{t('major.village.info.aid')}</dt>
          <dd>{aidM.length}</dd>
        </div>
      </dl>
      <CourseProfile raceId={race.id} drawn />
      {mapping && <CourseMap course={mapping.course} runners={[]} label={t('major.village.info.map', { race: race.name })} aidKm={aidM.map((m) => mapping.toCourseKm(m))} />}
      <h3 className={styles.subTitle}>{t('major.village.info.aidList')}</h3>
      <ol className={styles.aidList}>
        {aidM.map((m, i) => (
          <li key={m}>
            <span>{t('major.village.info.aidAt', { n: i + 1 })}</span>
            <span>km {km(m)}</span>
          </li>
        ))}
        <li>
          <span>{t('major.village.info.finish')}</span>
          <span>km {km(cuts.at(-1) ?? 0)}</span>
        </li>
      </ol>
    </>
  )
}
