import { useEffect, useRef } from 'react'
import { RaceViewEngine } from './raceView'
import type { Framing } from './projection'
import type { RaceViewSource } from './types'
import styles from './RaceDemo.module.css'

/**
 * The race back view as a component. It reads its state from `source` once per frame (no React
 * render per frame), so the caller can be a simulated generator or the real race.
 */
export function RaceView({
  source,
  onFps,
  label,
  framing,
  video,
  density = 1,
  photoTrail = false,
  eyeTrail = false,
  eyeCycle,
}: {
  source: RaceViewSource
  onFps?: (fps: number) => void
  label: string
  framing?: Framing
  /** A clip to play as the background instead of the drawn scene (URL), and how far to move it up or down. */
  video?: { url: string | null; shift: number }
  /** How dense the forest is: 1 as designed, more or fewer pines, bushes and grass. */
  density?: number
  /** The ground is the owner's photo of a narrow trail, laid flat and repeated. */
  photoTrail?: boolean
  /** The ground is one eye-level picture of the trail, growing and starting again (eyeTrail.ts). */
  eyeTrail?: boolean
  /** Metres run before the eye-level picture starts again. */
  eyeCycle?: number
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<RaceViewEngine | null>(null)
  const framingRef = useRef(framing)
  const videoRef = useRef(video)
  const sourceRef = useRef(source)
  const fpsRef = useRef(onFps)
  useEffect(() => {
    sourceRef.current = source
    fpsRef.current = onFps
  })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const engine = new RaceViewEngine(canvas, () => sourceRef.current(), { onFps: (fps) => fpsRef.current?.(fps), framing: framingRef.current })
    engineRef.current = engine
    const fit = () => engine.resize(canvas.clientWidth || 1, canvas.clientHeight || 1)
    fit()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    observer?.observe(canvas)
    if (videoRef.current) engine.setBackgroundVideo(videoRef.current.url, videoRef.current.shift)
    engine.start()
    return () => {
      observer?.disconnect()
      engine.stop()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    framingRef.current = framing
    if (framing) engineRef.current?.setFraming(framing)
  }, [framing])

  useEffect(() => {
    engineRef.current?.setDensity(density)
  }, [density])

  useEffect(() => {
    engineRef.current?.setPhotoTrail(photoTrail)
  }, [photoTrail])

  useEffect(() => {
    engineRef.current?.setEyeTrail(eyeTrail, eyeCycle)
  }, [eyeTrail, eyeCycle])

  const videoUrl = video?.url ?? null
  const videoShift = video?.shift ?? 0
  useEffect(() => {
    videoRef.current = { url: videoUrl, shift: videoShift }
    engineRef.current?.setBackgroundVideo(videoUrl, videoShift)
  }, [videoUrl, videoShift])

  return <canvas ref={canvasRef} className={styles.canvas} role="img" aria-label={label} />
}
