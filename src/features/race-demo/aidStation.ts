import type { DecorArt } from './decorArt'
import { project, trailCenter, type Camera } from './projection'

/**
 * The aid station at the end of a segment (owner, 28 November 2026): a tent with its table on the
 * right of the trail, a volunteer behind the table and a sign on the left. Each piece is the owner's
 * cut-out when there is one (`scene/aid-tent`, `scene/volunteer-1`, `scene/aid-flags`), else a coded
 * drawing. Distances are metres; `z` is the depth of the table's front edge.
 */

/** How far the aid station keeps the scenery away: depth before and after its table, metres. */
export const AID_CLEAR = { before: 3, after: 7 }

/** Where each piece stands, from the trail's edge (x) and the table's front (z), and how tall it is. */
const LAYOUT = {
  table: { x: 0.35, z: 0, width: 1.8, depth: 0.7, height: 0.8 },
  tent: { x: 0.15, z: -0.4, width: 3.2, depth: 2.8, height: 2.5 },
  volunteer: { x: 1.3, z: 1.1, height: 1.7 },
  sign: { x: -0.5, z: 3, height: 2.2 },
} as const

export interface AidStationDraw {
  ctx: CanvasRenderingContext2D
  cam: Camera
  bend: number
  /** Depth of the table's front edge. */
  z: number
  /** Half the trail's width, metres. */
  trailHalf: number
  label: string
  art: DecorArt
  pixelRatio: number
  alpha: number
}

/** Draws the aid station, far pieces first. */
export function drawAidStation(d: AidStationDraw): void {
  const { ctx, cam, bend, z, trailHalf } = d
  if (z <= 0.3) return
  ctx.save()
  ctx.globalAlpha = d.alpha
  const right = (dx: number, dz: number, y = 0) => project(cam, trailCenter(bend, z + dz) + trailHalf + dx, z + dz, y)
  const left = (dx: number, dz: number, y = 0) => project(cam, trailCenter(bend, z + dz) - trailHalf + dx, z + dz, y)

  drawSign(d, left)
  const tentArt = d.art.picture('scene/aid-tent', Math.abs(right(0, 0).y - right(0, 0, LAYOUT.tent.height).y) * d.pixelRatio)
  if (tentArt) {
    // The owner's tent stands with its middle on the table's middle, at the tent's front.
    const t = LAYOUT.tent
    standing(ctx, tentArt, right(t.x + t.width / 2, t.z + 0.6), right(t.x + t.width / 2, t.z + 0.6, t.height))
  } else {
    drawTent(ctx, right)
  }
  const volunteer = d.art.picture('scene/volunteer-1', 256)
  const v = LAYOUT.volunteer
  if (volunteer) standing(ctx, volunteer, right(v.x, v.z), right(v.x, v.z, v.height))
  else drawVolunteer(ctx, right)
  if (!tentArt) drawTable(ctx, right)
  ctx.restore()
}

type At = (dx: number, dz: number, y?: number) => { x: number; y: number; scale: number }

/** A cut-out standing with its foot at `foot` and its top at `head` (both on screen). */
function standing(ctx: CanvasRenderingContext2D, picture: HTMLCanvasElement, foot: { x: number; y: number }, head: { y: number }): void {
  const h = foot.y - head.y
  if (h < 1) return
  const w = (h * picture.width) / picture.height
  ctx.drawImage(picture, foot.x - w / 2, foot.y - h, w, h)
}

function quad(ctx: CanvasRenderingContext2D, points: { x: number; y: number }[], fill: string): void {
  ctx.beginPath()
  ctx.moveTo(points[0]!.x, points[0]!.y)
  for (const p of points.slice(1)) ctx.lineTo(p.x, p.y)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

function post(ctx: CanvasRenderingContext2D, foot: { x: number; y: number; scale: number }, top: { x: number; y: number }, colour: string): void {
  ctx.strokeStyle = colour
  ctx.lineWidth = Math.max(1, 0.06 * foot.scale)
  ctx.beginPath()
  ctx.moveTo(foot.x, foot.y)
  ctx.lineTo(top.x, top.y)
  ctx.stroke()
}

/** A pop-up race tent: four posts, a canopy and a valance. */
function drawTent(ctx: CanvasRenderingContext2D, at: At): void {
  const t = LAYOUT.tent
  const x0 = t.x
  const x1 = t.x + t.width
  const zf = t.z
  const zb = t.z + t.depth
  const h = t.height
  // Back posts, then the canopy, then the front posts and the valance.
  post(ctx, at(x0, zb), at(x0, zb, h), '#3a3a3a')
  post(ctx, at(x1, zb), at(x1, zb, h), '#3a3a3a')
  quad(ctx, [at(x0, zf, h), at(x1, zf, h), at(x1, zb, h), at(x0, zb, h)], '#c4542b')
  quad(ctx, [at(x0 + 0.1, zf, h + 0.35), at(x1 - 0.1, zf, h + 0.35), at(x1, zf, h), at(x0, zf, h)], '#d8693a')
  post(ctx, at(x0, zf), at(x0, zf, h), '#2b2b2b')
  post(ctx, at(x1, zf), at(x1, zf, h), '#2b2b2b')
  quad(ctx, [at(x0, zf, h), at(x1, zf, h), at(x1, zf, h - 0.3), at(x0, zf, h - 0.3)], '#b4441f')
}

/** The table with a white cloth and a row of cups. */
function drawTable(ctx: CanvasRenderingContext2D, at: At): void {
  const t = LAYOUT.table
  const x0 = t.x
  const x1 = t.x + t.width
  quad(ctx, [at(x0, t.z, t.height), at(x1, t.z, t.height), at(x1, t.z + t.depth, t.height), at(x0, t.z + t.depth, t.height)], '#e9e4da')
  quad(ctx, [at(x0, t.z), at(x1, t.z), at(x1, t.z, t.height), at(x0, t.z, t.height)], '#f4f0e8')
  const cups = 6
  for (let i = 0; i < cups; i++) {
    const foot = at(x0 + 0.15 + (i * (t.width - 0.3)) / (cups - 1), t.z + 0.2, t.height)
    const top = at(x0 + 0.15 + (i * (t.width - 0.3)) / (cups - 1), t.z + 0.2, t.height + 0.12)
    const w = Math.max(1, 0.07 * foot.scale)
    ctx.fillStyle = i % 2 === 0 ? '#d9473f' : '#3f7fd9'
    ctx.fillRect(foot.x - w / 2, top.y, w, foot.y - top.y)
  }
}

/** A volunteer behind the table, in a bright race-crew shirt. */
function drawVolunteer(ctx: CanvasRenderingContext2D, at: At): void {
  const v = LAYOUT.volunteer
  const foot = at(v.x, v.z)
  const head = at(v.x, v.z, v.height)
  const h = foot.y - head.y
  if (h < 2) return
  const w = h * 0.28
  ctx.fillStyle = '#2d3440'
  ctx.fillRect(foot.x - w * 0.35, foot.y - h * 0.48, w * 0.7, h * 0.48)
  ctx.fillStyle = '#f2c230'
  ctx.beginPath()
  ctx.roundRect(foot.x - w / 2, foot.y - h * 0.84, w, h * 0.4, w * 0.2)
  ctx.fill()
  ctx.fillStyle = '#c99a78'
  ctx.beginPath()
  ctx.arc(foot.x, foot.y - h * 0.91, h * 0.08, 0, Math.PI * 2)
  ctx.fill()
}

/** The aid station's sign on the left of the trail, or the owner's flags. */
function drawSign(d: AidStationDraw, at: At): void {
  const { ctx } = d
  const s = LAYOUT.sign
  const foot = at(s.x, s.z)
  const head = at(s.x, s.z, s.height)
  const flags = d.art.picture('scene/aid-flags', (foot.y - head.y) * d.pixelRatio)
  if (flags) {
    standing(ctx, flags, foot, head)
    return
  }
  post(ctx, foot, head, '#4a3a2a')
  const top = at(s.x, s.z, s.height)
  const bottom = at(s.x, s.z, s.height - 0.55)
  const w = 0.9 * foot.scale
  const h = bottom.y - top.y
  if (h < 2) return
  ctx.fillStyle = '#c4542b'
  ctx.fillRect(top.x - w / 2, top.y, w, h)
  ctx.fillStyle = '#ffffff'
  ctx.font = `bold ${Math.round(h * 0.6)}px system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(d.label, top.x, top.y + h / 2)
}
