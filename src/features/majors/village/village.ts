import { backgroundNamed } from '../../../components/backdrop/backdrops'
import villageData from '../../../data/major_village.json'
import { getEquipmentItem } from '../../../domain/equipment/items'

/**
 * The Major Village (owner request, 4 December 2026): one panoramic scene of a big race's village,
 * the same for every Major, with four places to go. The scene is data the owner edits in Trail
 * Studio (Multimedia › Major Village): the picture `assets/ui/backgrounds/major-village.*`, the
 * places' positions and each place's sponsors, in `src/data/major_village.json`.
 */
export type VillageZone = 'expo' | 'social' | 'podium' | 'info'

/** The zones in reading order (left to right on the default scene). */
export const VILLAGE_ZONES: readonly VillageZone[] = ['expo', 'social', 'podium', 'info']

/**
 * What a place offers (owner request, 4 December 2026: chosen per place in Trail Studio): the Expo's
 * shop, the Major's chat, the podium and standings, and the course.
 */
export type VillageAction = 'shop' | 'chat' | 'podium' | 'info'
export const VILLAGE_ACTIONS: readonly VillageAction[] = ['shop', 'chat', 'podium', 'info']

/** Each place's own action until the owner picks others. */
export const DEFAULT_ACTIONS: Record<VillageZone, VillageAction[]> = {
  expo: ['shop'],
  social: ['chat'],
  podium: ['podium'],
  info: ['info'],
}

/** A sponsor shown in a zone: a name, and its logo and link when there are. */
export interface VillageSponsor {
  name: string
  /** A logo's file name in `assets/ui/sponsors/`. Missing: the name alone. */
  logo?: string
  /** Its address: opened in a new tab when it is a full https one (sponsorLink). */
  url?: string
}

export interface VillageSpot {
  /** Position on the picture, 0 to 1 from its left and top edges. */
  x: number
  y: number
}

/** What the owner edits: the places, what each offers, the shop's items and the sponsors. */
export interface VillageData {
  spots: Record<VillageZone, VillageSpot>
  /** What each place offers, in order (none: its picture or video and its sponsors only). */
  actions: Record<VillageZone, VillageAction[]>
  /** The items of the equipment table sold in the village's shop, in order. */
  shop: string[]
  sponsors: Partial<Record<VillageZone, VillageSponsor[]>>
}

export interface VillageScene extends VillageData {
  /** The owner's picture, by name, in `assets/ui/backgrounds/` (any of webp, jpg, png). */
  art: string
  /** Width over height of the picture: the scene's size before it loads. */
  ratio: number
  /** How many screens wide the panorama is at most (it never grows past the screen's height). */
  screensWide: number
}

/** Where the places sit on the drawn village (VillageDrawing.tsx). */
export const DEFAULT_SPOTS: Record<VillageZone, VillageSpot> = {
  expo: { x: 0.14, y: 0.6 },
  social: { x: 0.38, y: 0.68 },
  podium: { x: 0.62, y: 0.56 },
  info: { x: 0.86, y: 0.6 },
}

/** Most sponsors in one place. */
export const MAX_SPONSORS = 6

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const share = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback)

function toSponsor(value: unknown): VillageSponsor | null {
  if (!isRecord(value) || typeof value.name !== 'string' || !value.name.trim()) return null
  const sponsor: VillageSponsor = { name: value.name.slice(0, 40) }
  if (typeof value.logo === 'string' && /^[a-z0-9-]+\.(png|webp|jpe?g)$/.test(value.logo)) sponsor.logo = value.logo
  if (typeof value.url === 'string' && value.url) sponsor.url = value.url.slice(0, 200)
  return sponsor
}

/** A sponsor's link, if it is a full https address (the only kind the village opens). */
export function sponsorLink(sponsor: VillageSponsor): string | undefined {
  return sponsor.url && /^https:\/\/[^\s/]+\.[^\s]+$/.test(sponsor.url) ? sponsor.url : undefined
}

const knownItem = (id: string) => getEquipmentItem(id) !== undefined

/**
 * The village's data as the owner saved it; anything missing or wrong takes the default. `known`
 * says which shop items exist (Trail Studio also knows the items added in its visit).
 */
export function parseVillage(value: unknown, known: (itemId: string) => boolean = knownItem): VillageData {
  const data = isRecord(value) ? value : {}
  const spots = isRecord(data.spots) ? data.spots : {}
  const sponsors = isRecord(data.sponsors) ? data.sponsors : {}
  const actions = isRecord(data.actions) ? data.actions : {}
  const shop = Array.isArray(data.shop) ? data.shop : []
  const out: VillageData = {
    spots: { ...DEFAULT_SPOTS },
    actions: { ...DEFAULT_ACTIONS },
    // Only items the game knows, once each.
    shop: [...new Set(shop.filter((id): id is string => typeof id === 'string' && known(id)))],
    sponsors: {},
  }
  for (const zone of VILLAGE_ZONES) {
    const chosen = actions[zone]
    if (Array.isArray(chosen)) out.actions[zone] = VILLAGE_ACTIONS.filter((a) => chosen.includes(a))
    const spot = spots[zone]
    if (isRecord(spot)) out.spots[zone] = { x: share(spot.x, DEFAULT_SPOTS[zone].x), y: share(spot.y, DEFAULT_SPOTS[zone].y) }
    const list = sponsors[zone]
    if (Array.isArray(list)) {
      const valid = list.map(toSponsor).filter((s): s is VillageSponsor => s !== null).slice(0, MAX_SPONSORS)
      if (valid.length > 0) out.sponsors[zone] = valid
    }
  }
  return out
}

/** The scene every Major uses. */
export const DEFAULT_VILLAGE: VillageScene = {
  art: 'major-village',
  ratio: 16 / 9,
  // Up to 2.8 screens wide (owner requests, 6 December 2026: zoomed out from 3.5, which looked too
  // close, but not as far as 2.2); what is left above and below shows the village softly blurred.
  screensWide: 2.8,
  ...parseVillage(villageData),
}

/** The village of the Majors: today the same scene for all (a Major's own scene can be chosen here later). */
export function villageOf(): VillageScene {
  return DEFAULT_VILLAGE
}

/** The scene's picture, if the owner added it; otherwise the village is drawn in code. */
export function villageArt(scene: VillageScene): string | undefined {
  return backgroundNamed(scene.art)
}

const SPONSOR_LOGOS = import.meta.glob<string>('/assets/ui/sponsors/*.{webp,png,jpg,jpeg}', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** A sponsor's logo, if its file is in `assets/ui/sponsors/`. */
export function sponsorLogo(file: string | undefined): string | undefined {
  return file ? SPONSOR_LOGOS[`/assets/ui/sponsors/${file}`] : undefined
}

const ZONE_MEDIA = import.meta.glob<string>('/assets/ui/village/*.{webp,jpg,jpeg,png,mp4}', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** A place's picture or video (owner request, 4 December 2026), from `assets/ui/village/{zone}.*`. */
export type ZoneMedia = { kind: 'photo'; src: string } | { kind: 'video'; src: string; poster?: string }

export function zoneMedia(zone: VillageZone): ZoneMedia | undefined {
  const find = (name: string, video: boolean) =>
    Object.entries(ZONE_MEDIA).find(([path]) => path.slice(path.lastIndexOf('/') + 1).replace(/\.\w+$/, '') === name && path.endsWith('.mp4') === video)?.[1]
  const video = find(zone, true)
  if (video) return { kind: 'video', src: video, poster: find(`${zone}-poster`, false) }
  const photo = find(zone, false)
  return photo ? { kind: 'photo', src: photo } : undefined
}
