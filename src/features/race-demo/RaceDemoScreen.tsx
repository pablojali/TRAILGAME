import { useEffect, useRef, useState } from 'react'
import { RaceView } from './RaceView'
import { RaceSimulation, SEGMENT_SECONDS } from './simulation'
import { EYE_CYCLE } from './eyeTrail'
import styles from './RaceDemo.module.css'

/**
 * Demo of the race back view (owner brief, 24 November 2026), at /race-demo: a made-up race with
 * four rivals and a small debug panel (speed, the run to an aid station, how often the trail's
 * picture starts again, frames per second). Since 7 December 2026 the ground, forest, runner size and
 * rival controls are gone: one scene, the runner at 50% of the screen (owner). It does not touch the
 * game's races. See docs/RACE_BACK_VIEW_DEMO.md.
 */
export function RaceDemoScreen() {
  const [sim] = useState(() => new RaceSimulation())
  const [speed, setSpeed] = useState(sim.speed)
  const [fps, setFps] = useState(0)
  const [open, setOpen] = useState(true)
  const lastStep = useRef<number | null>(null)
  const [phase, setPhase] = useState(sim.phase)
  const phaseRef = useRef(sim.phase)
  const [eyeCycle, setEyeCycle] = useState(EYE_CYCLE)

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

  return (
    <main className={styles.screen}>
      <RaceView source={source} onFps={setFps} label="Race seen from behind the runner" eyeCycle={eyeCycle} />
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
              Picture loops every {eyeCycle} m
              <input type="range" min={1} max={15} step={0.5} value={eyeCycle} onChange={(e) => setEyeCycle(Number(e.target.value))} />
            </label>
          </div>
        )}
      </section>
    </main>
  )
}
