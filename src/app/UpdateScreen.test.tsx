import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/i18n'

const plugin = vi.hoisted(() => ({
  install: vi.fn(),
  addListener: vi.fn(),
  info: vi.fn(),
}))
vi.mock('./appUpdate', async (original) => ({
  ...(await original<typeof import('./appUpdate')>()),
  AppUpdate: plugin,
}))

const { UpdateScreen } = await import('./UpdateScreen')
const { APK_URL } = await import('./appUpdate')

function show(legacy = false) {
  render(
    <I18nProvider>
      <UpdateScreen legacy={legacy} />
    </I18nProvider>,
  )
}

describe('UpdateScreen', () => {
  let progress: (p: { percent: number }) => void = () => {}
  beforeEach(() => {
    plugin.install.mockReset()
    plugin.addListener.mockReset().mockImplementation((_event, listener) => {
      progress = listener
      return Promise.resolve({ remove: vi.fn() })
    })
  })

  it('downloads the new app with progress and opens the installer', async () => {
    const user = userEvent.setup()
    let finish: (value: { status: string }) => void = () => {}
    plugin.install.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    show()
    expect(screen.getByRole('heading', { name: 'New version available' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Update' }))
    expect(plugin.install).toHaveBeenCalledWith({ url: APK_URL })
    progress({ percent: 40 })
    expect(await screen.findByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
    finish({ status: 'installing' })
    expect(await screen.findByText(/Android is installing the update/)).toBeInTheDocument()
  })

  it('the first time, asks to allow installing and carries on by itself when the player comes back', async () => {
    const user = userEvent.setup()
    plugin.install.mockResolvedValueOnce({ status: 'permission' }).mockResolvedValueOnce({ status: 'installing' })
    show()
    await user.click(screen.getByRole('button', { name: 'Update' }))
    expect(await screen.findByText(/Allow installing from Trail Running Manager, then come back/)).toBeInTheDocument()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByText(/Android is installing the update/)).toBeInTheDocument()
    expect(plugin.install).toHaveBeenCalledTimes(2)
  })

  it('does not ask in a loop when installs are still not allowed', async () => {
    const user = userEvent.setup()
    plugin.install.mockResolvedValue({ status: 'permission' })
    show()
    await user.click(screen.getByRole('button', { name: 'Update' }))
    await screen.findByText(/Allow installing from Trail Running Manager/)
    document.dispatchEvent(new Event('visibilitychange'))
    await waitFor(() => expect(plugin.install).toHaveBeenCalledTimes(2))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(plugin.install).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: 'Update' })).toBeInTheDocument()
  })

  it('says when the download fails, and can try again', async () => {
    const user = userEvent.setup()
    plugin.install.mockRejectedValue(new Error('offline'))
    show()
    await user.click(screen.getByRole('button', { name: 'Update' }))
    await waitFor(() => expect(screen.getByText(/The download failed/)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Update' })).toBeInTheDocument()
  })

  it('the Google Play app says when the new version is not on Google Play yet', async () => {
    const user = userEvent.setup()
    plugin.install.mockResolvedValue({ status: 'unavailable' })
    show()
    await user.click(screen.getByRole('button', { name: 'Update' }))
    await waitFor(() => expect(screen.getByText(/on its way to Google Play/)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Update' })).toBeInTheDocument()
  })

  it('an app from before in-app updates does not use the plugin', () => {
    show(true)
    expect(plugin.addListener).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Update' })).toBeInTheDocument()
  })
})
