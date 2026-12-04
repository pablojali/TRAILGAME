import villageData from '../data/major_village.json'
import { parseVillage, type VillageData } from '../features/majors/village/village'
import type { Upload } from './media'
import type { Workspace } from './model'

/** Where the village's data and pictures live in the repository. */
export const VILLAGE_DATA_PATH = 'src/data/major_village.json'
export const VILLAGE_PICTURE_PATH = 'assets/ui/backgrounds/major-village.jpg'
export const sponsorLogoPath = (file: string) => `assets/ui/sponsors/${file}`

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
      return parseVillage(JSON.parse(new TextDecoder().decode(bytes)))
    } catch {
      // A broken edit: the published data.
    }
  }
  return parseVillage(villageData)
}

/** The village's data as the file the game reads. */
export function villageUpload(data: VillageData): Upload {
  const text = `${JSON.stringify(data, null, 2)}\n`
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  bytes.forEach((b) => (binary += String.fromCharCode(b)))
  return { base64: btoa(binary), label: 'Major Village: places and sponsors', bytes: bytes.length }
}

