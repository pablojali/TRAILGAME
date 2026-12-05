import { useState } from 'react'
import { VillageDrawing } from '../features/majors/village/VillageDrawing'
import { DEFAULT_ACTIONS, DEFAULT_SPOTS, MAX_SPONSORS, sponsorLink, sponsorLogo, VILLAGE_ACTIONS, VILLAGE_ZONES, type VillageAction, type VillageData, type VillageSponsor, type VillageZone } from '../features/majors/village/village'
import { rows } from './csvDoc'
import { isMp4, LARGE_VIDEO_BYTES, MAX_VIDEO_BYTES, megabytes, photoJpeg, squarePng, videoPoster, type Upload } from './media'
import { logoFile, sponsorLogoPath, VILLAGE_DATA_PATH, VILLAGE_PICTURE_PATH, publishedVillage, villageUpload, workspaceVillage, zoneMediaPath } from './village'
import { Picker } from './MediaPanels'
import type { Workspace } from './model'
import { asUpload, withUploads } from './uploads'
import { useFolder } from './useFolder'

const ZONE_NAMES: Record<VillageZone, string> = { expo: 'Expo', social: 'Social', podium: 'Podium', info: 'Race info' }
const RATIO = 21 / 9
const ACTION_NAMES: Record<VillageAction, string> = {
  shop: 'Shop (buy items)',
  chat: "Chat (the Major's public chat)",
  podium: 'Podium (top three and standings)',
  info: 'Race info (course, profile, aid stations)',
}
const TYPE_NAMES: Record<string, string> = {
  shoes: 'Shoes',
  pack: 'Pack',
  poles: 'Poles',
  nutrition: 'Gels and bars',
  gel: 'Gels',
  bar: 'Bars',
  watch: 'Watch',
  glasses: 'Glasses (Look)',
  cap: 'Cap (Look)',
  shirt: 'Race shirt (Look)',
}

/**
 * The Major Village (owner request, 4 December 2026): the panorama every Major opens on, its four
 * places (a click on the preview puts the chosen one there) and each place's sponsors. The picture
 * goes to assets/ui/backgrounds/major-village.jpg; the places and sponsors to
 * src/data/major_village.json; sponsor logos to assets/ui/sponsors/.
 */
export function MajorVillagePanel({ token, ws, setWs }: { token: string; ws: Workspace; setWs(ws: Workspace): void }) {
  const backgrounds = useFolder(token, 'assets/ui/backgrounds')
  const logos = useFolder(token, 'assets/ui/sponsors')
  const zoneFiles = useFolder(token, 'assets/ui/village')
  const [zone, setZone] = useState<VillageZone>('expo')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const data = workspaceVillage(ws)
  const published = publishedVillage(ws)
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

  // Each place's picture or video (owner request, 5 December 2026: all four side by side): this
  // visit's upload (or removal), else main's.
  const mediaPaths = (z: VillageZone) => [zoneMediaPath(z, 'jpg'), zoneMediaPath(z, 'mp4'), zoneMediaPath(z, 'poster')]
  const pendingOf = (z: VillageZone) => mediaPaths(z).some((p) => ws.uploads[p])
  const onMainOf = (z: VillageZone) => (zoneFiles ?? []).filter((f) => f.name.replace(/\.\w+$/, '') === z || f.name.replace(/\.\w+$/, '') === `${z}-poster`)
  const shownOf = (z: VillageZone): { kind: 'photo' | 'video'; url?: string } | null => {
    if (pendingOf(z)) {
      const video = ws.uploads[zoneMediaPath(z, 'mp4')]
      const photo = ws.uploads[zoneMediaPath(z, 'jpg')]
      return video?.base64 ? { kind: 'video', url: video.previewUrl } : photo?.base64 ? { kind: 'photo', url: photo.previewUrl } : null
    }
    const files = onMainOf(z)
    const video = files.find((f) => f.name.endsWith('.mp4'))
    const photo = files.find((f) => !f.name.endsWith('.mp4') && !f.name.includes('-poster'))
    return video ? { kind: 'video', url: video.url } : photo ? { kind: 'photo', url: photo.url } : null
  }
  /** Removes the place's other files on main, and this visit's uploads of it. */
  const clearMedia = (z: VillageZone, keep: string[]): Record<string, Upload | undefined> => {
    const changes: Record<string, Upload | undefined> = {}
    for (const p of mediaPaths(z)) if (!keep.includes(p)) changes[p] = undefined
    for (const f of onMainOf(z)) if (!keep.includes(f.path)) changes[f.path] = { base64: null, label: `Remove ${f.name}` }
    return changes
  }
  const uploadZonePhoto = (z: VillageZone, file: File) =>
    run(async () => {
      const path = zoneMediaPath(z, 'jpg')
      setWs(withUploads(ws, { ...clearMedia(z, [path]), [path]: await asUpload(await photoJpeg(file, 1600), `Major Village: ${ZONE_NAMES[z]} photo`) }))
    })
  const uploadZoneVideo = (z: VillageZone, file: File) =>
    run(async () => {
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (!isMp4(bytes)) throw new Error('That file is not an MP4 video. Export it as MP4 (H.264), e.g. from InShot or CapCut at 720p.')
      if (file.size > MAX_VIDEO_BYTES) throw new Error(`The video weighs ${megabytes(file.size)}: Cloudflare does not publish files over 25 MB. Export it at 720p.`)
      const path = zoneMediaPath(z, 'mp4')
      const poster = zoneMediaPath(z, 'poster')
      const changes: Record<string, Upload | undefined> = { ...clearMedia(z, [path, poster]), [path]: await asUpload(file, `Major Village: ${ZONE_NAMES[z]} video`) }
      try {
        changes[poster] = await asUpload(await videoPoster(file), `Major Village: ${ZONE_NAMES[z]} video poster`)
      } catch {
        // No poster: the game shows the video directly.
      }
      setWs(withUploads(ws, changes))
    })

  const actions = data.actions[zone]
  const setActions = (next: VillageAction[]) => save({ ...data, actions: { ...data.actions, [zone]: VILLAGE_ACTIONS.filter((a) => next.includes(a)) } })
  const items = ws.docs?.equipment ? rows(ws.docs.equipment).map((r) => r.values).filter((v) => v.id) : []
  const setShop = (id: string, on: boolean) => {
    const chosen = new Set(data.shop)
    if (on) chosen.add(id)
    else chosen.delete(id)
    save({ ...data, shop: items.map((v) => v.id!).filter((i) => chosen.has(i)) })
  }

  const logoUrl = (file?: string) => (file ? (ws.uploads[sponsorLogoPath(file)]?.previewUrl ?? logos?.find((f) => f.name === file)?.url ?? sponsorLogo(file)) : undefined)

  return (
    <div className="majors">
      <h1>Major Village</h1>
      <p className="hint">
        The panorama every Major opens on, with four places: Expo, Social (the Major&apos;s chat), Podium and Race info. A landscape picture, about 3150 × 1350
        (21 : 9); until there is one, the game draws the village.
      </p>
      {error && <p className="error">{error}</p>}

      <h2>1 · The village panorama</h2>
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

      <h2>2 · A photo or video for each place</h2>
      <p className="hint">Shown at the top of the place when a player opens it. A photo (saved as a 1600 px wide JPEG) or a short MP4 video (720p, best under 3 MB; it plays muted, on a loop).</p>
      <div className="media">
        {VILLAGE_ZONES.map((z) => {
          const shown = shownOf(z)
          const pending = pendingOf(z)
          const bytes = ws.uploads[zoneMediaPath(z, 'mp4')]?.bytes
          return (
            <div className="mediaItem" key={z} role="group" aria-label={`${ZONE_NAMES[z]} photo or video`}>
              <span className="mediaTitle">{ZONE_NAMES[z]}</span>
              <div className="mediaFrame clip">
                {shown?.kind === 'video' ? (
                  <video src={shown.url} controls muted playsInline preload="metadata" />
                ) : shown?.kind === 'photo' ? (
                  <img src={shown.url} alt="" />
                ) : (
                  <span className="muted">No photo or video</span>
                )}
              </div>
              {bytes !== undefined && bytes > LARGE_VIDEO_BYTES && <span className="hint warn">It weighs {megabytes(bytes)}: better under 3 MB (720p).</span>}
              <div className="mediaActions">
                <Picker accept="image/*" label={busy ? 'Preparing…' : `${shown ? 'Change' : 'Upload'} ${ZONE_NAMES[z]} photo`} onFile={(f) => uploadZonePhoto(z, f)} disabled={busy} />
                <Picker accept="video/mp4" label={busy ? 'Preparing…' : `${ZONE_NAMES[z]} video`} onFile={(f) => uploadZoneVideo(z, f)} disabled={busy} />
                {(shown || pending) && (
                  <button type="button" className="link" onClick={() => setWs(withUploads(ws, clearMedia(z, [])))}>
                    {pending && onMainOf(z).length === 0 ? 'Undo' : 'Remove'}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <h2>3 · The places</h2>
      <p className="hint">
        Pick a place: click the picture where it goes. Below the picture, the chosen place&apos;s actions, its shop and its sponsors.
      </p>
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

      <div className="villagePlace">
      <h3>{ZONE_NAMES[zone]} · position</h3>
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

      <h3>{ZONE_NAMES[zone]} · actions</h3>
      <p className="hint">What the place offers, in this order. None: its photo or video and its sponsors only.</p>
      <p>
        {VILLAGE_ACTIONS.map((a) => (
          <label key={a} style={{ display: 'block' }}>
            <input type="checkbox" checked={actions.includes(a)} onChange={(e) => setActions(e.target.checked ? [...actions, a] : actions.filter((x) => x !== a))} /> {ACTION_NAMES[a]}
          </label>
        ))}
        <button type="button" className="link" onClick={() => setActions(DEFAULT_ACTIONS[zone])}>
          Back to the place&apos;s own action
        </button>
      </p>

      {actions.includes('shop') && (
        <>
          <h3>{ZONE_NAMES[zone]} · shop items</h3>
          <p className="hint">
            The items sold in the village&apos;s shop (the same for every place with Shop). They are bought exactly as in the game&apos;s shop or Look, and stay on sale
            there too. Race shirts: add them in Multimedia › Equipment with the type «Race shirt (Look)».
          </p>
          {items.length === 0 ? (
            <p className="muted">Reading the equipment table…</p>
          ) : (
            <table className="grid">
              <thead>
                <tr>
                  <th>Sold here</th>
                  <th>Item</th>
                  <th>Type</th>
                  <th>Price</th>
                </tr>
              </thead>
              <tbody>
                {items.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <input type="checkbox" aria-label={`Sell ${v.name || v.id} in the village`} checked={data.shop.includes(v.id!)} onChange={(e) => setShop(v.id!, e.target.checked)} />
                    </td>
                    <td>
                      {v.name || v.id} <small className="muted">{v.id}</small>
                    </td>
                    <td>{TYPE_NAMES[v.type ?? ''] ?? v.type}</td>
                    <td>{v.price ? `${v.price} coins` : <span className="muted">not for sale</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      <h3>{ZONE_NAMES[zone]} · sponsors</h3>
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
      </div>
      {changed && <p className="hint">Changed in this visit: send it as a proposal (Changes tab) to publish it.</p>}
    </div>
  )
}
