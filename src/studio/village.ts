import villageData from '../data/major_village.json'
import { parseVillage, type VillageData } from '../features/majors/village/village'
import { rows } from './csvDoc'
import type { Upload } from './media'
import type { Workspace } from './model'

/** Where the village's data and pictures live in the repository. */
export const VILLAGE_DATA_PATH = 'src/data/major_village.json'
export const VILLAGE_PICTURE_PATH = 'assets/ui/backgrounds/major-village.jpg'
export const sponsorLogoPath = (file: string) => `assets/ui/sponsors/${file}`
/** A place's picture, video or video poster (owner request, 4 December 2026). */
export const zoneMediaPath = (zone: string, kind: 'jpg' | 'mp4' | 'poster') => `assets/ui/village/${kind === 'poster' ? `${zone}-poster.jpg` : `${zone}.${kind}`}`

/** The items of the equipment table in this visit (new ones included). */
export function workspaceItemIds(ws: Workspace): Set<string> {
  const doc = ws.docs?.equipment
  return new Set(doc ? rows(doc).map((r) => r.values.id ?? '').filter(Boolean) : [])
}

/** A sponsor's logo file name from its name: `trail-co.png`. */
export function logoFile(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `${slug || 'sponsor'}.png`
}

/** The village's data: this visit's edit, else the published one. */
export function workspaceVillage(ws: Workspace): VillageData {
  const pending = ws.uploads[VILLAGE_DATA_PATH]
  if (pending?.base64) {
    try {
      const bytes = Uint8Array.from(atob(pending.base64), (c) => c.charCodeAt(0))
      return parseVillage(JSON.parse(new TextDecoder().decode(bytes)), known(ws))
    } catch {
      // A broken edit: the published data.
    }
  }
  return publishedVillage(ws)
}

/** The village as published, read against this visit's equipment table. */
export function publishedVillage(ws: Workspace): VillageData {
  return parseVillage(villageData, known(ws))
}

/** Which shop items exist: the visit's table when it is read, else the game's. */
function known(ws: Workspace): ((id: string) => boolean) | undefined {
  const ids = workspaceItemIds(ws)
  return ids.size > 0 ? (id) => ids.has(id) : undefined
}

/** The village's data as the file the game reads. */
export function villageUpload(data: VillageData): Upload {
  const text = `${JSON.stringify(data, null, 2)}\n`
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  bytes.forEach((b) => (binary += String.fromCharCode(b)))
  return { base64: btoa(binary), label: 'Major Village: places and sponsors', bytes: bytes.length }
}

