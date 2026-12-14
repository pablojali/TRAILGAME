/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

/**
 * The announcements table is also published as /announcements.csv, so an open game reads new
 * messages without a reload (src/domain/announcements/announcements.ts).
 */
function publishAnnouncements() {
  return {
    name: 'publish-announcements',
    generateBundle(this: { emitFile(file: { type: 'asset'; fileName: string; source: string }): string }) {
      this.emitFile({ type: 'asset', fileName: 'announcements.csv', source: readFileSync('src/data/announcements.csv', 'utf8') })
    },
  }
}

/**
 * The version shown on the launch screen (owner request, 14 December 2026): package.json's version,
 * and the build as the commit's short id (Cloudflare Pages, GitHub Actions or the local checkout), so
 * a tester can say which build they run.
 */
const APP_VERSION = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version
const APP_BUILD = (() => {
  const sha = process.env.CF_PAGES_COMMIT_SHA ?? process.env.GITHUB_SHA
  if (sha) return sha.slice(0, 7)
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return 'dev'
  }
})()

function launchVersion() {
  return {
    name: 'launch-version',
    transformIndexHtml: {
      order: 'pre' as const,
      handler: (html: string) => html.replaceAll('%APP_VERSION%', APP_VERSION).replaceAll('%APP_BUILD%', APP_BUILD),
    },
  }
}

export default defineConfig({
  plugins: [react(), publishAnnouncements(), launchVersion()],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __APP_BUILD__: JSON.stringify(APP_BUILD),
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
  },
})
