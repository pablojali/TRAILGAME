/**
 * A filmed or generated clip as the race's background, in place of the drawn sky, hills, ground and
 * scenery (owner, 30 November 2026: to compare with the drawn scene). The runners and the aid
 * station are still drawn on top. The clip loops, and plays faster or slower with the runner's speed;
 * at a standstill it stops.
 */

/** Clips bundled with the game: `assets/race/back-view/video/{name}.mp4` (or .webm). */
const CLIPS = import.meta.glob<string>('/assets/race/back-view/video/*.{mp4,webm}', { eager: true, query: '?url', import: 'default' })

/** The bundled clips, by name (the file name without its extension), sorted. */
export function bundledClips(): { name: string; url: string }[] {
  return Object.entries(CLIPS)
    .map(([path, url]) => ({ name: path.replace(/^.*\//, '').replace(/\.(mp4|webm)$/, ''), url }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** The runner's speed the clips are taken at, metres per second: at this speed a clip plays as filmed. */
export const CLIP_SPEED = 3.2

/** How far a clip's playback rate may move from 1: browsers play smoothly in this range. */
const RATE_RANGE = { min: 0.25, max: 2.5 }

/** The playback rate for a runner's speed, or 0 to stop the clip. */
export function playbackRate(speed: number, clipSpeed = CLIP_SPEED): number {
  if (speed < 0.05) return 0
  return Math.min(RATE_RANGE.max, Math.max(RATE_RANGE.min, speed / clipSpeed))
}

/**
 * Where a clip goes to cover a screen without stretching (cut at the sides or the top and bottom),
 * moved up or down by `shift` (a fraction of the screen's height) to line its horizon up with the
 * view's.
 */
export function coverRect(clipWidth: number, clipHeight: number, width: number, height: number, shift = 0): { x: number; y: number; width: number; height: number } {
  // Enlarged by twice the shift, so moving it never uncovers an edge.
  const scale = Math.max(width / clipWidth, height / clipHeight) * (1 + 2 * Math.abs(shift))
  const w = clipWidth * scale
  const h = clipHeight * scale
  return { x: (width - w) / 2, y: (height - h) / 2 + shift * height, width: w, height: h }
}

export class VideoBackdrop {
  private video: HTMLVideoElement | null = null
  private source: string | null = null

  /** Plays a clip as the background, or none (null) to go back to the drawn scene. */
  setSource(url: string | null): void {
    if (url === this.source) return
    this.source = url
    if (this.video) {
      this.video.pause()
      this.video.removeAttribute('src')
      this.video.load()
      this.video = null
    }
    if (!url || typeof document === 'undefined') return
    const video = document.createElement('video')
    video.muted = true
    video.loop = true
    video.playsInline = true
    video.preload = 'auto'
    video.src = url
    void video.play().catch(() => undefined)
    this.video = video
  }

  /** True while a clip has a frame to show. */
  get ready(): boolean {
    return !!this.video && this.video.readyState >= 2 && this.video.videoWidth > 0
  }

  /** Follows the runner's speed: faster, slower, or stopped. */
  setSpeed(speed: number): void {
    const video = this.video
    if (!video) return
    const rate = playbackRate(speed)
    if (rate === 0) {
      if (!video.paused) video.pause()
      return
    }
    if (Math.abs(video.playbackRate - rate) > 0.02) video.playbackRate = rate
    if (video.paused) void video.play().catch(() => undefined)
  }

  /** Draws the clip's current frame over the whole screen; false when there is none to draw. */
  draw(ctx: CanvasRenderingContext2D, width: number, height: number, shift: number): boolean {
    const video = this.video
    if (!video || !this.ready) return false
    const r = coverRect(video.videoWidth, video.videoHeight, width, height, shift)
    ctx.drawImage(video, r.x, r.y, r.width, r.height)
    return true
  }
}
