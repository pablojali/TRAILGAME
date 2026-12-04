import { useState } from 'react'
import villageData from '../data/major_village.json'
import { VillageDrawing } from '../features/majors/village/VillageDrawing'
import { DEFAULT_SPOTS, MAX_SPONSORS, parseVillage, sponsorLink, sponsorLogo, VILLAGE_ZONES, type VillageData, type VillageSponsor, type VillageZone } from '../features/majors/village/village'
import { photoJpeg, squarePng, type Upload } from './media'
import { logoFile, sponsorLogoPath, VILLAGE_DATA_PATH, VILLAGE_PICTURE_PATH, villageUpload, workspaceVillage } from './village'
import { Picker } from './MediaPanels'
import type { Workspace } from './model'
import { asUpload, withUploads } from './uploads'
import { useFolder } from './useFolder'

const ZONE_NAMES: Record<VillageZone, string> = { expo: 'Expo', social: 'Social', podium: 'Podium', info: 'Race info' }
const RATIO = 21 / 9

/**
 * The Major Village (owner request, 4 December 2026): the panorama every Major opens on, its four
 * places (a click on the preview puts the chosen one there) and each place's sponsors. The picture
 * goes to assets/ui/backgrounds/major-village.jpg; the places and sponsors to
 * src/data/major_village.json; sponsor logos to assets/ui/sponsors/.
 */
export function MajorVillagePanel({ token, ws, setWs }: { token: string; ws: Workspace; setWs(ws: Workspace): void }) {
  const backgrounds = useFolder(token, 'assets/ui/backgrounds')
  const logos = useFolder(token, 'assets/ui/sponsors')
  const [zone, setZone] = useState<VillageZone>('expo')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const data = workspaceVillage(ws)
  const published = parseVillage(villageData)
  const changed = JSON.stringify(data) !== JSON.stringify(published)

  const picturePending = ws.uploads[VILLAGE_PICTURE_PATH]
  const pictureOnMain = backgrounds?.find((f) => f.name.replace(/\.\w+$/, '') === 'major-village')
  const picture = picturePending ? (picturePending.base64 ? picturePending.previewUrl : undefined) : pictureOnMain?.url

  const save = (next: VillageData, more: Record<string, Upload | undefined> = {}, current = ws) =>
    setWs(withUploads(current, { [VILLAGE_DATA_PATH]: JSON.stringify(next) === JSON.stringify(published) ? undefined : villageUpload(next), ...more }))
  const setSpot = (z: VillageZone, x: number, y: number) =>
    save({ ...data, spots: { ...data.spots, [z]: { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 } } })
  const sponsors = data.sponsors[zone] ?? []
  const setSponsors = (list: VillageSponsor[], more: Record<string, Upload | undefined> = {}) => {
    const next = { ...data.sponsors }
    if (list.length > 0) next[zone] = list
    else delete next[zone]
    save({ ...data, sponsors: next }, more)
  }

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  const uploadPicture = (file: File) =>
    run(async () => {
      const changes: Record<string, Upload | undefined> = { [VILLAGE_PICTURE_PATH]: await asUpload(await photoJpeg(file, 3150), 'Major Village picture') }
      // Another picture of the village (e.g. .webp) would compete with the new one: it goes.
      for (const other of backgrounds ?? []) {
        if (other.name.replace(/\.\w+$/, '') === 'major-village' && other.path !== VILLAGE_PICTURE_PATH) changes[other.path] = { base64: null, label: `Remove ${other.name}` }
      }
      setWs(withUploads(ws, changes))
    })

  const uploadLogo = (index: number, file: File) =>
    run(async () => {
      const sponsor = sponsors[index]!
      const name = logoFile(sponsor.name)
      const upload = await asUpload(await squarePng(file, 256), `Logo of ${sponsor.name}`)
      setSponsors(
        sponsors.map((s, i) => (i === index ? { ...s, logo: name } : s)),
        { [sponsorLogoPath(name)]: upload },
      )
    })

  const logoUrl = (file?: string) => (file ? (ws.uploads[sponsorLogoPath(file)]?.previewUrl ?? logos?.find((f) => f.name === file)?.url ?? sponsorLogo(file)) : undefined)

  return (
    <div className="majors">
      <h1>Major Village</h1>
      <p className="hint">
        The panorama every Major opens on, with four places: Expo, Social (the Major&apos;s chat), Podium and Race info. A landscape picture, about 3150 × 1350
        (21 : 9); until there is one, the game draws the village. Pick a place, then click the picture where it goes.
      </p>
      {error && <p className="error">{error}</p>}

      <div className="mediaActions">
        <Picker accept="image/*" label={busy ? 'Preparing…' : picture ? 'Change picture' : 'Upload picture'} onFile={uploadPicture} disabled={busy} />
        {picturePending && (
          <button type="button" className="link" onClick={() => setWs(withUploads(ws, Object.fromEntries(Object.keys(ws.uploads).filter((p) => p.startsWith('assets/ui/backgrounds/major-village')).map((p) => [p, undefined]))))}>
            Undo picture
          </button>
        )}
        {!picturePending && pictureOnMain && (
          <button type="button" className="link" onClick={() => window.confirm('Remove the village picture? The game draws the village instead.') && setWs(withUploads(ws, { [pictureOnMain.path]: { base64: null, label: `Remove ${pictureOnMain.name}` } }))}>
            Remove picture
          </button>
        )}
      </div>

      <nav className="subtabs" aria-label="Village places">
        {VILLAGE_ZONES.map((z) => (
          <button key={z} type="button" aria-pressed={zone === z} onClick={() => setZone(z)}>
            {ZONE_NAMES[z]}
          </button>
        ))}
      </nav>

      <div
        className="campPreview pick"
        style={{ aspectRatio: String(RATIO), maxWidth: 960 }}
        aria-label="Village preview: click to place the chosen place"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          if (box.width <= 0 || box.height <= 0) return
          setSpot(zone, Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)), Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)))
        }}
      >
        {picture ? <img src={picture} alt="" style={{ objectFit: 'cover' }} /> : <VillageDrawing />}
        {VILLAGE_ZONES.map((z) => (
          <span key={z} className={`campSpot${z === zone ? ' on' : ''}`} style={{ left: `${data.spots[z].x * 100}%`, top: `${data.spots[z].y * 100}%`, width: 'auto', padding: '0 8px', borderRadius: 999 }}>
            {ZONE_NAMES[z]}
          </span>
        ))}
      </div>

      <p>
        <label>
          {ZONE_NAMES[zone]} x{' '}
          <input type="number" min={0} max={1} step={0.01} value={data.spots[zone].x} onChange={(e) => setSpot(zone, Number(e.target.value), data.spots[zone].y)} style={{ width: 80 }} />
        </label>{' '}
        <label>
          y <input type="number" min={0} max={1} step={0.01} value={data.spots[zone].y} onChange={(e) => setSpot(zone, data.spots[zone].x, Number(e.target.value))} style={{ width: 80 }} />
        </label>{' '}
        <button type="button" className="link" onClick={() => setSpot(zone, DEFAULT_SPOTS[zone].x, DEFAULT_SPOTS[zone].y)}>
          Back to the drawn village&apos;s place
        </button>
      </p>

      <h2>Sponsors · {ZONE_NAMES[zone]}</h2>
      <p className="hint">
        Shown at the bottom of the place (up to {MAX_SPONSORS}). The logo is optional (a PNG with a transparent background reads best); the link must start
        with https://.
      </p>
      {sponsors.length === 0 ? (
        <p className="muted">No sponsors: the game says sponsor stands are coming soon.</p>
      ) : (
        <table className="grid">
          <thead>
            <tr>
              <th>Name</th>
              <th>Link</th>
              <th>Logo</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sponsors.map((s, i) => (
              <tr key={i}>
                <td>
                  <input aria-label="Sponsor name" value={s.name} maxLength={40} onChange={(e) => e.target.value.trim() && setSponsors(sponsors.map((o, j) => (j === i ? { ...o, name: e.target.value } : o)))} />
                </td>
                <td>
                  <input
                    aria-label="Sponsor link"
                    placeholder="https://"
                    value={s.url ?? ''}
                    onChange={(e) => setSponsors(sponsors.map((o, j) => (j === i ? { ...o, url: e.target.value || undefined } : o)))}
                  />
                  {s.url && !sponsorLink(s) && <span className="hint warn"> Not a full https:// address: not shown as a link.</span>}
                </td>
                <td>
                  {logoUrl(s.logo) && <img src={logoUrl(s.logo)} alt="" style={{ maxHeight: 32, verticalAlign: 'middle' }} />}{' '}
                  <Picker accept="image/*" label={s.logo ? 'Change' : 'Upload logo'} onFile={(f) => uploadLogo(i, f)} disabled={busy || !s.name.trim()} />
                </td>
                <td>
                  <button type="button" className="link" onClick={() => setSponsors(sponsors.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p>
        <button type="button" className="ghost small" disabled={sponsors.length >= MAX_SPONSORS} onClick={() => setSponsors([...sponsors, { name: `Sponsor ${sponsors.length + 1}` }])}>
          + Add sponsor
        </button>
      </p>
      {changed && <p className="hint">Changed in this visit: send it as a proposal (Changes tab) to publish it.</p>}
    </div>
  )
}
