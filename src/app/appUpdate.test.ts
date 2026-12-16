import { describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({
  native: true,
  platform: 'android',
  available: true,
  shell: 2,
}))
vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => core.native,
    getPlatform: () => core.platform,
    isPluginAvailable: () => core.available,
  },
  registerPlugin: () => ({
    // An app without the plugin: the call never answers (or fails).
    info: () => (core.available ? Promise.resolve({ shell: core.shell }) : Promise.reject(new Error('not implemented'))),
  }),
}))

const { checkShell, REQUIRED_ANDROID_SHELL } = await import('./appUpdate')

describe('checkShell', () => {
  it('the browser never needs an update', async () => {
    Object.assign(core, { native: false, platform: 'web' })
    expect(await checkShell()).toBe('ok')
  })

  it('an Android app new enough plays on; an older one updates itself; one without the plugin goes to the page', async () => {
    Object.assign(core, {
      native: true,
      platform: 'android',
      available: true,
      shell: REQUIRED_ANDROID_SHELL,
    })
    expect(await checkShell()).toBe('ok')
    core.shell = REQUIRED_ANDROID_SHELL - 1
    expect(await checkShell()).toBe('outdated')
    core.available = false
    expect(await checkShell()).toBe('legacy')
  })
})
