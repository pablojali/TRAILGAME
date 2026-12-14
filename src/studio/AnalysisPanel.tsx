import { Fragment, useCallback, useEffect, useState } from 'react'
import { getLevel } from '../domain/athlete/levels'
import { EQUIPMENT_ITEMS } from '../domain/equipment/items'
import { RACES } from '../domain/races/races'
import { AdminGate } from './MajorsPanel'
import { majorClient } from './majorClient'
import { duration, entrySeeds, raceTime } from './analysis'

/**
 * Analysis (owner request, 14 December 2026): how the public game is played and what happened in
 * each career: visits, retention, play time, training and races, equipment, Majors, and every
 * player with their runner name, account, races (with the engine's seeds) and sessions. Database
 * functions studio_analytics* (administrators in major_admins only). Refreshes every 30 seconds;
 * the only change made here is leaving an account out of the figures (testers, the owner).
 */
export function AnalysisPanel() {
  return (
    <AdminGate title="Analysis">
      <Analysis />
    </AdminGate>
  )
}

interface Totals {
  players: number
  linked: number
  newToday: number
  new7: number
  visits: number
  visitsToday: number
  visits7: number
  activeToday: number
  active7: number
  playingNow: number
  android: number
}

interface Retention {
  base_back: number
  back: number
  base_1: number
  d1: number
  base_7: number
  d7: number
  base_30: number
  d30: number
}

interface Day {
  day: string
  visits: number
  players: number
  newPlayers: number
  trainings: number
  races: number
}

interface RaceRow {
  raceId: string
  finished: number
  avgPosition: number | null
  avgField: number | null
  best: number | null
  wins: number
  avgTimeS: number | null
  injured: number
}

interface MajorRow {
  id: string
  name: string
  status: string
  startAt: string
  registered: number
  ready: number
  withdrawn: number
  finishers: number
  bestPosition: number | null
}

interface PlayerRow {
  id: string
  name: string | null
  country: string | null
  xp: number
  coins: number
  email: string | null
  anonymous: boolean
  excluded: boolean
  created_at: string
  last_seen: string | null
  visits: number
  active_s: number
  days: number
  trainings: number
  races: number
  platform: string | null
}

export interface AnalysisData {
  updatedAt: string
  totals: Totals
  retention: Retention
  returnVisits7: number
  playTime: { totalS: number; sessions: number; medianS: number; players: number; buckets: number[] }
  days: Day[]
  actions: Record<string, number>
  platforms: Record<string, number>
  races: RaceRow[]
  entries: { pending: number; finished: number }
  equipment: { itemId: string; players: number }[]
  majors: MajorRow[]
  players: PlayerRow[]
}

const REFRESH_MS = 30 * 1000

const raceName = (id: string) => RACES.find((r) => r.id === id)?.name ?? id
const itemName = (id: string) => EQUIPMENT_ITEMS.find((i) => i.id === id)?.label ?? id
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'
const pct = (n: number, of: number) => (of > 0 ? `${Math.round((100 * n) / of)}%` : '—')

const ACTION_NAMES: Record<string, string> = {
  train: 'Trainings',
  'enter-race': 'Race entries',
  'race-start': 'Races started',
  'race-step': 'Race steps',
  buy: 'Shop purchases',
  'camp-buy': 'Base Camp purchases',
  'camp-use': 'Base Camp uses',
  equip: 'Equipment changes',
  allocate: 'Attribute points',
  claim: 'Rewards claimed',
}

function Analysis() {
  const [data, setData] = useState<AnalysisData | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data: value, error: problem } = await majorClient().rpc('studio_analytics')
    if (problem) setError(`Could not read the analysis: ${problem.message}`)
    else {
      setError('')
      setData(value as AnalysisData)
    }
  }, [])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [load])

  return (
    <div className="majors analysis">
      <div className="majorsHead">
        <div>
          <p className="eyebrow">Analysis · public game</p>
          <h1>Players &amp; careers</h1>
        </div>
        <button type="button" className="ghost" onClick={() => void load()}>
          Refresh
        </button>
      </div>
      <p className="hint">
        The public game (web and Android app): visits, players, how long they play, what they train and race, and every career in detail.
        Accounts you leave out disappear from the figures. Refreshes every 30 seconds.
      </p>
      {error && <p className="error">{error}</p>}
      {!data ? !error && <p className="loading">Reading the analysis…</p> : <Report data={data} reload={load} />}
    </div>
  )
}

export function Report({ data, reload }: { data: AnalysisData; reload: () => Promise<void> }) {
  const t = data.totals
  const r = data.retention
  const play = data.playTime
  const perSession = play.sessions > 0 ? play.totalS / play.sessions : 0
  const perPlayer = play.players > 0 ? play.totalS / play.players : 0
  const bucketTotal = play.buckets.reduce((a, b) => a + b, 0)
  return (
    <>
      <div className="stats">
        <Stat label="Players" value={t.players} note={`${t.linked} with an account · ${t.players - t.linked} anonymous`} />
        <Stat label="New players" value={t.new7} note={`${t.newToday} today · last 7 days`} />
        <Stat label="Visits" value={t.visits} note={`${t.visitsToday} today · ${t.visits7} in 7 days`} />
        <Stat label="Active players" value={t.active7} note={`${t.activeToday} today · last 7 days`} />
        <Stat label="Playing now" value={t.playingNow} note={`last 5 minutes · ${t.android} on Android`} />
      </div>

      <div className="analysisCols">
        <section className="box">
          <h2>Retention</h2>
          <p className="hint">
            Of the players whose career started long enough ago, how many played again (UTC days). {data.returnVisits7} return visits in the
            last 7 days.
          </p>
          <div className="stats two">
            <Stat label="Came back" value={pct(r.back, r.base_back)} note={`${r.back} of ${r.base_back} on a later day`} />
            <Stat label="Day 1" value={pct(r.d1, r.base_1)} note={`${r.d1} of ${r.base_1} the next day`} />
            <Stat label="Day 7" value={pct(r.d7, r.base_7)} note={`${r.d7} of ${r.base_7} 7 days later`} />
            <Stat label="Day 30" value={pct(r.d30, r.base_30)} note={`${r.d30} of ${r.base_30} 30 days later`} />
          </div>
        </section>

        <section className="box">
          <h2>Play time</h2>
          <p className="hint">Active time: the game on screen and the player tapping, clicking or typing in the last 3 minutes.</p>
          <div className="stats two">
            <Stat label="Total played" value={`${(play.totalS / 3600).toFixed(1)} h`} note={`${play.sessions} sessions`} />
            <Stat label="Per session" value={duration(perSession)} note="average" />
            <Stat label="Typical session" value={duration(play.medianS)} note="median" />
            <Stat label="Per player" value={duration(perPlayer)} note={`${play.players} players`} />
          </div>
          <Bars
            rows={['< 5 min', '5–15 min', '15–30 min', '30–60 min', '> 1 h'].map((label, i) => ({ label, value: play.buckets[i] ?? 0 }))}
            total={bucketTotal}
          />
        </section>
      </div>

      <section className="box">
        <h2>Last 14 days</h2>
        <DaysChart days={data.days} />
      </section>

      <div className="analysisCols">
        <section className="box">
          <h2>What players do</h2>
          <p className="hint">Every action the server ran for them (excluded accounts left out).</p>
          <Bars
            rows={Object.entries(data.actions)
              .sort((a, b) => b[1] - a[1])
              .map(([kind, value]) => ({ label: ACTION_NAMES[kind] ?? kind, value }))}
            total={Object.values(data.actions).reduce((a, b) => a + b, 0)}
          />
          <h3>Equipment owned</h3>
          <Bars rows={data.equipment.slice(0, 12).map((e) => ({ label: itemName(e.itemId), value: e.players }))} total={t.players} />
        </section>

        <section className="box">
          <h2>NPC races</h2>
          <p className="hint">
            {data.entries.finished} finished · {data.entries.pending} entered and not run yet.
          </p>
          <table className="grid compact">
            <thead>
              <tr>
                <th>Race</th>
                <th className="num">Runs</th>
                <th className="num">Avg place</th>
                <th className="num">Best</th>
                <th className="num">Wins</th>
                <th className="num">Avg time</th>
                <th className="num">Injured</th>
              </tr>
            </thead>
            <tbody>
              {data.races.map((race) => (
                <tr key={race.raceId}>
                  <td>{raceName(race.raceId)}</td>
                  <td className="num">{race.finished}</td>
                  <td className="num">
                    {race.avgPosition ?? '—'} / {race.avgField ?? '—'}
                  </td>
                  <td className="num">{race.best ?? '—'}</td>
                  <td className="num">{race.wins}</td>
                  <td className="num">{race.avgTimeS == null ? '—' : raceTime(race.avgTimeS)}</td>
                  <td className="num">{race.injured}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <section className="box">
        <h2>Majors</h2>
        <table className="grid compact">
          <thead>
            <tr>
              <th>Major</th>
              <th>Start</th>
              <th>Status</th>
              <th className="num">Registered</th>
              <th className="num">Ready</th>
              <th className="num">Withdrew</th>
              <th className="num">Finished</th>
              <th className="num">Best place</th>
            </tr>
          </thead>
          <tbody>
            {data.majors.map((m) => (
              <tr key={m.id}>
                <td>{m.name}</td>
                <td>{when(m.startAt)}</td>
                <td>{m.status}</td>
                <td className="num">{m.registered}</td>
                <td className="num">{m.ready}</td>
                <td className="num">{m.withdrawn}</td>
                <td className="num">{m.finishers}</td>
                <td className="num">{m.bestPosition ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <Players players={data.players} reload={reload} />
      <p className="muted small-print">
        Updated {when(data.updatedAt)}. Players can turn the statistics off in Settings; the dev server and automated browsers send nothing.
      </p>
    </>
  )
}

function Stat({ label, value, note }: { label: string; value: string | number; note: string }) {
  return (
    <div className="stat">
      <span className="statLabel">{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  )
}

function Bars({ rows, total }: { rows: { label: string; value: number }[]; total: number }) {
  const max = Math.max(1, ...rows.map((row) => row.value))
  if (rows.length === 0) return <p className="muted">Nothing yet.</p>
  return (
    <table className="bars">
      <tbody>
        {rows.map((row) => (
          <tr key={row.label}>
            <td>{row.label}</td>
            <td className="num">{row.value}</td>
            <td className="barCell">
              <span className="bar" style={{ width: `${(100 * row.value) / max}%` }} />
            </td>
            <td className="num">{pct(row.value, total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const SERIES = [
  { key: 'visits', label: 'Visits', className: 'serieA' },
  { key: 'players', label: 'Active players', className: 'serieB' },
  { key: 'races', label: 'Races', className: 'serieC' },
] as const

function DaysChart({ days }: { days: Day[] }) {
  const max = Math.max(1, ...days.flatMap((d) => SERIES.map((s) => d[s.key])))
  return (
    <div>
      <p className="chartLegend">
        {SERIES.map((s) => (
          <span key={s.key}>
            <i className={s.className} /> {s.label}
          </span>
        ))}
      </p>
      <div className="days" role="img" aria-label="Visits, active players and races per day, last 14 days">
        {days.map((d) => (
          <div
            key={d.day}
            className="dayCol"
            title={`${d.day}: ${d.visits} visits · ${d.players} active players · ${d.newPlayers} new · ${d.trainings} trainings · ${d.races} races`}
          >
            <div className="dayBars">
              {SERIES.map((s) => (
                <span key={s.key} className={s.className} style={{ height: `${(100 * d[s.key]) / max}%` }} />
              ))}
            </div>
            <small>{d.day.slice(5)}</small>
          </div>
        ))}
      </div>
    </div>
  )
}

function Players({ players, reload }: { players: PlayerRow[]; reload: () => Promise<void> }) {
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function exclude(player: PlayerRow) {
    setBusy(true)
    await majorClient().rpc('studio_analytics_exclude', { p_user: player.id, p_out: !player.excluded })
    await reload()
    setBusy(false)
  }

  return (
    <section className="box">
      <h2>Players</h2>
      <p className="hint">Latest seen first. Click a player for their career: races with the engine&apos;s seeds, Majors, actions and sessions.</p>
      <div className="tableScroll">
        <table className="grid compact">
          <thead>
            <tr>
              <th>Runner</th>
              <th>Account</th>
              <th className="num">Level</th>
              <th>Started</th>
              <th>Last seen</th>
              <th className="num">Days</th>
              <th className="num">Visits</th>
              <th className="num">Played</th>
              <th className="num">Trainings</th>
              <th className="num">Races</th>
              <th className="num">Coins</th>
              <th>Device</th>
              <th>Figures</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <Fragment key={p.id}>
                <tr aria-selected={open === p.id} className={p.excluded ? 'excluded' : undefined} onClick={() => setOpen(open === p.id ? null : p.id)}>
                  <td>
                    <strong>{p.name ?? '—'}</strong> {p.country && <small className="muted">{p.country}</small>}
                  </td>
                  <td>{p.email ?? <em className="muted">anonymous</em>}</td>
                  <td className="num">{getLevel(p.xp)}</td>
                  <td>{when(p.created_at)}</td>
                  <td>{when(p.last_seen)}</td>
                  <td className="num">{p.days}</td>
                  <td className="num">{p.visits}</td>
                  <td className="num">{duration(p.active_s)}</td>
                  <td className="num">{p.trainings}</td>
                  <td className="num">{p.races}</td>
                  <td className="num">{p.coins}</td>
                  <td>{p.platform ?? '—'}</td>
                  <td>
                    <button
                      type="button"
                      className="ghost small"
                      disabled={busy}
                      onClick={(event) => {
                        event.stopPropagation()
                        void exclude(p)
                      }}
                    >
                      {p.excluded ? 'Count again' : 'Leave out'}
                    </button>
                  </td>
                </tr>
                {open === p.id && (
                  <tr className="detailRow">
                    <td colSpan={13}>
                      <PlayerDetail id={p.id} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

interface Entry {
  entryId: string
  raceId: string
  status: string
  createdAt: string
  entry: {
    enteredAt?: number
    entryType?: string
    feePaid?: number
    levelAtEntry?: number
    result?: {
      position?: number
      fieldSize?: number
      timeS?: number
      referenceTimeS?: number
      gapS?: number
      dayForm?: number
      startedAt?: number
      injured?: boolean
      coinsAwarded?: number
      xpAwarded?: number
      rankingPoints?: number
      equipment?: string[]
      nutrition?: Record<string, boolean>
      factors?: { id: string; value: number; effectS: number }[]
      splits?: { position: number; intensity: string; stop?: string }[]
    }
  }
}

export interface PlayerDetailData {
  athlete: { name?: string; xp?: number; fitness?: number; fatigue?: number; attributes?: Record<string, number> } | null
  coins: number | null
  premiumCoins: number | null
  week: number | null
  equipment: string[]
  entries: Entry[]
  majors: { event: string; startAt: string; status: string; category: string | null; raceId: string | null; level: number; position: number | null; timeS: number | null }[]
  actions: { kind: string; at: string }[]
  sessions: { startedAt: string; seenAt: string; activeS: number; platform: string; build: string }[]
}

function PlayerDetail({ id }: { id: string }) {
  const [detail, setDetail] = useState<PlayerDetailData | null | undefined>(undefined)
  useEffect(() => {
    void majorClient()
      .rpc('studio_analytics_player', { p_user: id })
      .then(({ data, error }) => setDetail(error ? null : (data as PlayerDetailData | null)))
  }, [id])
  if (detail === undefined) return <p className="loading">Reading the career…</p>
  if (detail === null) return <p className="error">Could not read this career.</p>
  return <PlayerDetailView detail={detail} />
}

export function PlayerDetailView({ detail }: { detail: PlayerDetailData }) {
  const a = detail.athlete ?? {}
  return (
    <div className="playerDetail">
      <p>
        <strong>{a.name}</strong> · level {getLevel(a.xp ?? 0)} ({a.xp ?? 0} XP) · week {detail.week ?? '—'} · {detail.coins ?? 0} coins
        {detail.premiumCoins ? ` · ${detail.premiumCoins} premium` : ''} · fitness {a.fitness ?? '—'} · fatigue {a.fatigue ?? '—'}
      </p>
      {a.attributes && (
        <p className="muted">
          {Object.entries(a.attributes)
            .map(([k, v]) => `${k} ${Math.round(v * 10) / 10}`)
            .join(' · ')}
        </p>
      )}
      <p className="muted">Equipment: {detail.equipment.map(itemName).join(', ') || '—'}</p>

      <h3>Races ({detail.entries.length})</h3>
      <table className="grid compact">
        <thead>
          <tr>
            <th>Entered</th>
            <th>Race</th>
            <th>Status</th>
            <th className="num">Place</th>
            <th className="num">Time</th>
            <th className="num">Day form</th>
            <th>Equipment · nutrition</th>
            <th className="num">Coins · XP · pts</th>
            <th>Seeds (form · field)</th>
          </tr>
        </thead>
        <tbody>
          {detail.entries.map((e) => {
            const r = e.entry.result
            const seeds = entrySeeds(e.raceId, e.entryId, e.entry.enteredAt, r?.startedAt)
            return (
              <tr key={e.entryId}>
                <td>{when(e.createdAt)}</td>
                <td>
                  {raceName(e.raceId)} <small className="muted">{e.entryId}</small>
                </td>
                <td>
                  {e.status}
                  {r?.injured && <small className="muted"> · injured</small>}
                </td>
                <td className="num">{r?.position != null ? `${r.position} / ${r.fieldSize ?? '?'}` : '—'}</td>
                <td className="num">{r?.timeS != null ? raceTime(r.timeS) : '—'}</td>
                <td className="num">{r?.dayForm != null ? `${(r.dayForm * 100).toFixed(1)}%` : '—'}</td>
                <td>
                  {(r?.equipment ?? []).map(itemName).join(', ') || '—'}
                  {r?.nutrition &&
                    Object.entries(r.nutrition)
                      .filter(([, used]) => used)
                      .map(([k]) => ` · ${k}`)
                      .join('')}
                </td>
                <td className="num">{r ? `${r.coinsAwarded ?? 0} · ${r.xpAwarded ?? 0} · ${r.rankingPoints ?? 0}` : '—'}</td>
                <td>
                  <code className="seed">{seeds.form ?? '—'}</code>
                  <br />
                  <code className="seed">{seeds.field ?? '—'}</code>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>

      {detail.majors.length > 0 && (
        <>
          <h3>Majors</h3>
          <table className="grid compact">
            <tbody>
              {detail.majors.map((m) => (
                <tr key={`${m.event}-${m.startAt}`}>
                  <td>{m.event}</td>
                  <td>{when(m.startAt)}</td>
                  <td>
                    {m.category ?? '—'} {m.raceId && <small className="muted">{raceName(m.raceId)}</small>}
                  </td>
                  <td>{m.status}</td>
                  <td className="num">{m.position ?? '—'}</td>
                  <td className="num">{m.timeS != null ? raceTime(m.timeS) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <div className="analysisCols">
        <div>
          <h3>Latest actions</h3>
          <ul className="plainList">
            {detail.actions.slice(0, 40).map((action, i) => (
              <li key={i}>
                <span className="muted">{when(action.at)}</span> {ACTION_NAMES[action.kind] ?? action.kind}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3>Sessions</h3>
          <ul className="plainList">
            {detail.sessions.length === 0 && <li className="muted">None recorded.</li>}
            {detail.sessions.map((s) => (
              <li key={s.startedAt}>
                <span className="muted">{when(s.startedAt)}</span> {duration(s.activeS)} active · {s.platform} · build {s.build || '—'}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
