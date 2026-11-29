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

/** A point on the tent picture, as fractions of the picture cut to its drawing (0,0 top left). */
type Point = readonly [number, number]

/** An area of the tent picture seen in perspective: its four corners. */
export interface Quad {
  tl: Point
  tr: Point
  bl: Point
  br: Point
}

/**
 * Where the sponsors go on the owner's tent picture (`scene/aid-tent`, 29 November 2026): the plain
 * black valance across the roof's front for the main sponsor, the front of the black tablecloth for
 * the second. Measured by Claude on the owner's picture, a little inside each area.
 */
export const TENT_ART_ZONES: { main: Quad; second: Quad } = {
  main: { tl: [0.2914, 0.1913], tr: [0.966, 0.2659], bl: [0.2914, 0.2619], br: [0.966, 0.3134] },
  second: { tl: [0.2721, 0.7015], tr: [0.9603, 0.6459], bl: [0.2721, 0.8915], br: [0.9603, 0.7775] },
}

/** How tall the owner's tent picture stands, metres: from the feet of its posts to the roof's peak. */
export const TENT_ART_HEIGHT = 3.2
/** Where the middle of the owner's tent picture stands: metres right of the trail's edge, and on from the table's front. */
const TENT_ART_AT = { x: 1.3, z: 1.8 }
/**
 * The owner's tent picture is drawn mirrored on the right of the trail (owner, 29 November 2026: as
 * drawn, its table faced away from the trail), so the table's front faces the runners.
 */
export const TENT_ART_MIRRORED = true

/** A quad of the picture as it is drawn mirrored: left and right swap. */
export function mirrorQuad(q: Quad): Quad {
  const m = ([u, v]: Point): Point => [1 - u, v]
  return { tl: m(q.tr), tr: m(q.tl), bl: m(q.br), br: m(q.bl) }
}

/** A sponsor's logo key: `scene/sponsors/` and its name in lower case, words joined by `-`. */
export function sponsorKey(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `scene/sponsors/${slug}`
}

export interface AidStationDraw {
  ctx: CanvasRenderingContext2D
  cam: Camera
  bend: number
  /** Depth of the table's front edge. */
  z: number
  /** Half the trail's width, metres. */
  trailHalf: number
  label: string
  sponsors?: { main?: string | null; second?: string | null }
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
    // The picture's middle a little nearer the trail than the coded tent's, and further on, so the
    // whole tent and its table show beside the runner stopped at the table.
    const box = standing(ctx, tentArt, right(TENT_ART_AT.x, TENT_ART_AT.z), right(TENT_ART_AT.x, TENT_ART_AT.z, TENT_ART_HEIGHT), TENT_ART_MIRRORED)
    if (box) {
      // The sponsors' areas follow the picture; the sponsors themselves read the right way round.
      const zone = (q: Quad) => (TENT_ART_MIRRORED ? mirrorQuad(q) : q)
      const on = (q: Quad): ScreenQuad => {
        const at = ([u, v]: Point) => ({ x: box.x + u * box.width, y: box.y + v * box.height })
        return { tl: at(q.tl), tr: at(q.tr), bl: at(q.bl), br: at(q.br) }
      }
      drawSponsorInQuad(d, d.sponsors?.main, on(zone(TENT_ART_ZONES.main)), '#ffffff')
      drawSponsorInQuad(d, d.sponsors?.second, on(zone(TENT_ART_ZONES.second)), '#ffffff')
    }
  } else {
    drawTent(ctx, right)
    // The main sponsor on the valance, across the tent's front.
    const t = LAYOUT.tent
    const a = right(t.x, t.z, t.height)
    const b = right(t.x + t.width, t.z, t.height - 0.3)
    drawSponsor(d, d.sponsors?.main, { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }, '#ffffff')
  }
  const volunteer = d.art.picture('scene/volunteer-1', 256)
  const v = LAYOUT.volunteer
  // The owner's tent comes with its volunteers; a volunteer of its own is drawn only with the coded tent.
  if (volunteer) standing(ctx, volunteer, right(v.x, v.z), right(v.x, v.z, v.height))
  else if (!tentArt) drawVolunteer(ctx, right)
  if (!tentArt) {
    drawTable(ctx, right)
    // The second sponsor on the table's cloth.
    const t = LAYOUT.table
    const a = right(t.x, t.z, t.height - 0.08)
    const b = right(t.x + t.width, t.z, 0.25)
    drawSponsor(d, d.sponsors?.second, { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }, '#2b2b2b')
  }
  ctx.restore()
}

interface ScreenQuad {
  tl: { x: number; y: number }
  tr: { x: number; y: number }
  bl: { x: number; y: number }
  br: { x: number; y: number }
}

/**
 * A sponsor on an area seen in perspective: drawn flat on a canvas of the area's mean size, then laid
 * on the area in thin vertical strips, each as tall as the area is at that point.
 */
function drawSponsorInQuad(d: AidStationDraw, name: string | null | undefined, q: ScreenQuad, colour: string): void {
  if (!name || typeof document === 'undefined') return
  const width = Math.round((Math.hypot(q.tr.x - q.tl.x, q.tr.y - q.tl.y) + Math.hypot(q.br.x - q.bl.x, q.br.y - q.bl.y)) / 2)
  const height = Math.round((Math.hypot(q.bl.x - q.tl.x, q.bl.y - q.tl.y) + Math.hypot(q.br.x - q.tr.x, q.br.y - q.tr.y)) / 2)
  if (width < 6 || height < 4) return
  const scale = d.pixelRatio
  const flat = document.createElement('canvas')
  flat.width = Math.ceil(width * scale)
  flat.height = Math.ceil(height * scale)
  const f = flat.getContext('2d')
  if (!f) return
  f.scale(scale, scale)
  drawSponsor({ ...d, ctx: f }, name, { x: 0, y: 0, width, height }, colour)
  const strips = Math.max(1, Math.min(48, Math.round(width / 4)))
  const lerp = (a: { x: number; y: number }, b: { x: number; y: number }, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  for (let i = 0; i < strips; i++) {
    const t0 = i / strips
    const t1 = (i + 1) / strips
    const top = lerp(q.tl, q.tr, t0)
    const bottom = lerp(q.bl, q.br, t0)
    const topNext = lerp(q.tl, q.tr, t1)
    const sx = t0 * flat.width
    const sw = Math.max(1, (t1 - t0) * flat.width)
    // Each strip leans with the area's left and right edges (a shear) and is as tall as it is there.
    d.ctx.save()
    d.ctx.transform((topNext.x - top.x) / sw, (topNext.y - top.y) / sw, (bottom.x - top.x) / flat.height, (bottom.y - top.y) / flat.height, top.x, top.y)
    d.ctx.drawImage(flat, sx, 0, sw + 0.5, flat.height, 0, 0, sw + 0.5, flat.height)
    d.ctx.restore()
  }
}

/** A sponsor in an area of the screen: its logo, fitted and centred, or its name in bold letters. */
function drawSponsor(d: AidStationDraw, name: string | null | undefined, area: { x: number; y: number; width: number; height: number }, colour: string): void {
  if (!name || area.width < 4 || area.height < 3) return
  const { ctx } = d
  const logo = d.art.picture(sponsorKey(name), area.height * d.pixelRatio)
  if (logo) {
    const scale = Math.min(area.width / logo.width, area.height / logo.height) * 0.9
    const w = logo.width * scale
    const h = logo.height * scale
    ctx.drawImage(logo, area.x + (area.width - w) / 2, area.y + (area.height - h) / 2, w, h)
    return
  }
  const text = name.toUpperCase()
  let size = area.height * 0.7
  ctx.font = `800 ${size}px system-ui, sans-serif`
  const measured = ctx.measureText(text).width
  if (measured > area.width * 0.9) size *= (area.width * 0.9) / measured
  ctx.font = `800 ${size}px system-ui, sans-serif`
  ctx.fillStyle = colour
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, area.x + area.width / 2, area.y + area.height / 2)
}

type At = (dx: number, dz: number, y?: number) => { x: number; y: number; scale: number }

/** A cut-out standing with its foot at `foot` and its top at `head` (both on screen), mirrored if asked. */
function standing(ctx: CanvasRenderingContext2D, picture: HTMLCanvasElement, foot: { x: number; y: number }, head: { y: number }, mirrored = false): { x: number; y: number; width: number; height: number } | null {
  const h = foot.y - head.y
  if (h < 1) return null
  const w = (h * picture.width) / picture.height
  if (mirrored) {
    ctx.save()
    ctx.translate(foot.x, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(picture, -w / 2, foot.y - h, w, h)
    ctx.restore()
  } else ctx.drawImage(picture, foot.x - w / 2, foot.y - h, w, h)
  return { x: foot.x - w / 2, y: foot.y - h, width: w, height: h }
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
