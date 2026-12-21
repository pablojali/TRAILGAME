/**
 * Trail Studio served under /trail/ (owner request, 22 December 2026): the studios hub at
 * studio.deuxdrapeaux.eu takes /trail/<rest>, asks trailgame-studio for /<rest> and returns it. This
 * plays the hub in front of the built `dist-studio` and checks that the page and every file it
 * loads (scripts, styles, and the files those name) come back through /trail/, so nothing in the
 * build points at an address outside the base. Run after `npm run build` (also in `npm run check`).
 */
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const ROOT = 'dist-studio'
const BASE = '/trail/'
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
}

async function file(path) {
  const full = normalize(join(ROOT, path))
  if (!full.startsWith(ROOT)) return null
  try {
    if ((await stat(full)).isFile()) return full
  } catch {
    // missing
  }
  return null
}

/** The hub: only /trail/... reaches the Studio, without the prefix; the Studio falls back to its page. */
const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://hub')
  if (!url.pathname.startsWith(BASE)) {
    response.writeHead(404).end('outside the Studio base')
    return
  }
  const rest = url.pathname.slice(BASE.length - 1)
  const found = (await file(decodeURIComponent(rest))) ?? (extname(rest) ? null : await file('index.html'))
  if (!found) {
    response.writeHead(404).end('not found')
    return
  }
  response.writeHead(200, { 'content-type': TYPES[extname(found)] ?? 'application/octet-stream' })
  response.end(await readFile(found))
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`
const problems = []
const seen = new Set()

async function load(path, from) {
  if (seen.has(path)) return
  seen.add(path)
  if (!path.startsWith(BASE)) {
    problems.push(`${from} points at ${path}, outside ${BASE}`)
    return
  }
  const response = await fetch(origin + path)
  if (!response.ok) {
    problems.push(`${path} (from ${from}): ${response.status}`)
    return
  }
  const type = response.headers.get('content-type') ?? ''
  if (!/html|javascript|css/.test(type)) return
  const text = await response.text()
  // The files a page, a script or a style sheet names: src/href attributes, url(...), and the
  // build's own asset paths in scripts.
  const refs = [
    ...[...text.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]),
    ...[...text.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1]),
    // (the build's files sit flat in assets/; import.meta.glob keys with folders are not URLs)
    ...[...text.matchAll(/["'`](\/(?:trail\/)?assets\/[\w.-]+\.(?:js|css|webp|png|jpe?g|svg|mp4|woff2?))["'`]/g)].map((m) => m[1]),
  ]
  for (const ref of refs) {
    if (/^(https?:|data:|blob:|#|mailto:)/.test(ref)) continue
    const target = new URL(ref, origin + path)
    if (target.origin !== origin) continue
    await load(target.pathname, path)
  }
}

try {
  await load(BASE, 'the hub')
  const page = await (await fetch(origin + BASE)).text()
  if (!page.includes('<div id="root">')) problems.push(`${BASE} is not the Studio's page`)
  if (!/src="\/trail\/assets\/[^"]+\.js"/.test(page)) problems.push(`${BASE} does not load its script from ${BASE}assets/`)
} finally {
  server.close()
}

if (problems.length) {
  console.error(`Trail Studio under ${BASE}: ${problems.length} problem(s)\n- ${problems.join('\n- ')}`)
  process.exit(1)
}
console.log(`Trail Studio under ${BASE}: ${seen.size} files load through the base.`)
