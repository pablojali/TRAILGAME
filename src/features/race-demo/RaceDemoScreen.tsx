import { useEffect, useRef, useState } from 'react'
import { DEFAULT_FRAMING, type Framing } from './projection'
import { RaceView } from './RaceView'
import { GAP_MAX, GAP_MIN, RaceSimulation, SEGMENT_SECONDS } from './simulation'
import { bundledClips } from './videoBackdrop'
import { EYE_CYCLE } from './eyeTrail'
import styles from './RaceDemo.module.css'

/**
 * Demo of the race back view (owner brief, 24 November 2026), at /race-demo: a made-up race and a
 * debug panel (speed, add and remove rivals, move one rival, frames per second). It does not touch
 * the game's races. See docs/RACE_BACK_VIEW_DEMO.md.
 */
/** Rivals kept on the narrow photo trail. */
const PHOTO_TRAIL_RIVALS = 5

export function RaceDemoScreen() {
  const [sim] = useState(() => new RaceSimulation())
  const [speed, setSpeed] = useState(sim.speed)
  const [ids, setIds] = useState(sim.ids)
  const [selected, setSelected] = useState<string | null>(sim.ids[0] ?? null)
  const [gap, setGap] = useState<number | null>(null)
  const [fps, setFps] = useState(0)
  const [open, setOpen] = useState(true)
  const [framing, setFraming] = useState<Framing>(DEFAULT_FRAMING)
  const lastStep = useRef<number | null>(null)
  const [phase, setPhase] = useState(sim.phase)
  const phaseRef = useRef(sim.phase)
  // The background: the drawn scene, a bundled clip, or a clip picked from this device (to try one).
  const [clips] = useState(bundledClips)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [ownClip, setOwnClip] = useState<{ name: string; url: string } | null>(null)
  const [videoShift, setVideoShift] = useState(0)
  const [density, setDensity] = useState(1)
  const [eyeCycle, setEyeCycle] = useState(EYE_CYCLE)
  const [groundKind, setGroundKind] = useState<'drawn' | 'photo' | 'eye'>('drawn')
  useEffect(() => () => {
    if (ownClip) URL.revokeObjectURL(ownClip.url)
  }, [ownClip])

  // The simulation moves on in step with the view's frames: it is stepped when the view reads it.
  const source = () => {
    const now = performance.now()
    const dt = lastStep.current === null ? 0 : Math.min(0.05, (now - lastStep.current) / 1000)
    lastStep.current = now
    sim.step(dt)
    // The panel follows the segment: running, on the way to the aid station, stopped at it.
    if (sim.phase !== phaseRef.current) {
      phaseRef.current = sim.phase
      setPhase(sim.phase)
    }
    return sim.state()
  }

  useEffect(() => {
    sim.speed = speed
  }, [sim, speed])

  const shownGap = gap ?? (selected ? Math.round(sim.gapOf(selected) ?? 0) : 0)

  return (
    <main className={styles.screen}>
      <RaceView source={source} onFps={setFps} label="Race seen from behind the runner" framing={framing} video={{ url: videoUrl, shift: videoShift }} density={density} photoTrail={groundKind === 'photo'} eyeTrail={groundKind === 'eye'} eyeCycle={eyeCycle} />
      <section className={styles.panel} aria-label="Debug panel">
        <header className={styles.panelHead}>
          <strong>Race view demo</strong>
          <span className={styles.fps} aria-live="off">
            {fps} fps
          </span>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? 'Hide' : 'Show'}
          </button>
        </header>
        {open && (
          <div className={styles.controls}>
            <label>
              Speed {speed.toFixed(1)} m/s
              <input type="range" min={0} max={8} step={0.1} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
            </label>
            <div className={styles.row}>
              {phase === 'aid-station' ? (
                <button
                  type="button"
                  onClick={() => {
                    sim.leaveAidStation()
                    setSpeed(sim.speed)
                  }}
                >
                  Leave the aid station
                </button>
              ) : (
                <button type="button" disabled={phase === 'segment'} onClick={() => sim.startSegment()}>
                  Run to the aid station ({SEGMENT_SECONDS} s)
                </button>
              )}
              <span>{phase === 'segment' ? 'On the way…' : phase === 'aid-station' ? 'At the aid station' : ''}</span>
            </div>
            <label>
              Ground
              <select
                value={groundKind}
                onChange={(e) => {
                  const kind = e.target.value as 'drawn' | 'photo' | 'eye'
                  setGroundKind(kind)
                  // A narrow trail holds fewer runners (owner, 30 November 2026).
                  if (kind !== 'drawn') {
                    while (sim.ids.length > PHOTO_TRAIL_RIVALS) sim.remove()
                    setIds(sim.ids)
                    setSelected(sim.ids[0] ?? null)
                  }
                }}
              >
                <option value="drawn">Meadow and trail textures</option>
                <option value="photo">Photo trail, from above</option>
                <option value="eye">Photo trail, eye level (loops)</option>
              </select>
            </label>
            {groundKind === 'eye' && (
              <label>
                Picture loops every {eyeCycle} m
                <input type="range" min={1} max={15} step={0.5} value={eyeCycle} onChange={(e) => setEyeCycle(Number(e.target.value))} />
              </label>
            )}
            <label>
              Forest density {Math.round(density * 100)}%
              <input type="range" min={25} max={200} step={5} value={Math.round(density * 100)} onChange={(e) => setDensity(Number(e.target.value) / 100)} />
            </label>
            <label>
              Background
              <select value={videoUrl ?? ''} onChange={(e) => setVideoUrl(e.target.value || null)}>
                <option value="">Drawn scene</option>
                {clips.map((clip) => (
                  <option key={clip.url} value={clip.url}>
                    Clip: {clip.name}
                  </option>
                ))}
                {ownClip && <option value={ownClip.url}>Your clip: {ownClip.name}</option>}
              </select>
            </label>
            <label>
              Try a clip from this device (mp4)
              <input
                type="file"
                accept="video/mp4,video/webm"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  const clip = { name: file.name, url: URL.createObjectURL(file) }
                  setOwnClip(clip)
                  setVideoUrl(clip.url)
                }}
              />
            </label>
            {videoUrl && (
              <label>
                Clip horizon {videoShift > 0 ? '+' : ''}
                {Math.round(videoShift * 100)}%
                <input type="range" min={-30} max={30} step={1} value={Math.round(videoShift * 100)} onChange={(e) => setVideoShift(Number(e.target.value) / 100)} />
              </label>
            )}
            <label>
              Runner size {Math.round((1 - framing.headTop) * 100)}% of the screen
              <input
                type="range"
                min={20}
                max={75}
                step={1}
                value={Math.round((1 - framing.headTop) * 100)}
                onChange={(e) => setFraming({ ...framing, headTop: 1 - Number(e.target.value) / 100 })}
              />
            </label>
            <div className={styles.row}>
              <button
                type="button"
                onClick={() => {
                  const id = sim.add()
                  setIds(sim.ids)
                  setSelected(id)
                  setGap(null)
                }}
              >
                + rival
              </button>
              <button
                type="button"
                disabled={ids.length === 0}
                onClick={() => {
                  sim.remove(selected ?? undefined)
                  const next = sim.ids
                  setIds(next)
                  setSelected(next[next.length - 1] ?? null)
                  setGap(null)
                }}
              >
                − rival
              </button>
              <span>{ids.length} rivals</span>
            </div>
            {ids.length > 0 && (
              <>
                <label>
                  Rival
                  <select
                    value={selected ?? ''}
                    onChange={(e) => {
                      setSelected(e.target.value)
                      setGap(null)
                    }}
                  >
                    {ids.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Gap {shownGap} m {gap === null ? '(running)' : '(held)'}
                  <input
                    type="range"
                    min={GAP_MIN}
                    max={GAP_MAX}
                    step={1}
                    value={shownGap}
                    onChange={(e) => {
                      const value = Number(e.target.value)
                      setGap(value)
                      if (selected) sim.setGap(selected, value)
                    }}
                  />
                </label>
                <p className={styles.hint}>Negative gap: ahead of you. Positive: behind.</p>
                {gap !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      if (selected) sim.setGap(selected, null)
                      setGap(null)
                    }}
                  >
                    Let it run
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </section>
    </main>
  )
}
