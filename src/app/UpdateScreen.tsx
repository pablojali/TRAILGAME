import { useEffect, useRef, useState } from 'react'
import background from '../../assets/ui/brand/launch-bg.webp'
import logo from '../../assets/ui/brand/logo-320.webp'
import button from '../components/Button.module.css'
import { useI18n } from '../i18n/i18n'
import { APK_URL, AppUpdate } from './appUpdate'

type Step = 'ready' | 'downloading' | 'permission' | 'installing' | 'unavailable' | 'failed'

/**
 * The start when the app needs a new APK (owner request, 15 December 2026): the launch screen's look
 * with an Update button instead of the bar. The app downloads the APK itself and opens Android's
 * installer. The first time Android asks to allow installs from the app; back from that screen the
 * download goes on by itself (owner report, 16 December 2026). An app from before in-app updates
 * cannot install: its button downloads the APK file straight away, in the browser. The Google Play
 * app hands the update to Google Play's own screen (owner request, 19 December 2026).
 */
export function UpdateScreen({ legacy }: { legacy: boolean }) {
  const { t } = useI18n()
  const [step, setStep] = useState<Step>('ready')
  const [percent, setPercent] = useState(0)
  const askedPermission = useRef(false)

  useEffect(() => {
    if (legacy) return
    const handle = AppUpdate.addListener('progress', ({ percent: next }) => setPercent(Math.max(0, next)))
    return () => void handle.then((h) => h.remove())
  }, [legacy])

  // Back from Android's "allow installs" screen: carry on, once, without another tap.
  const resumed = useRef(false)
  useEffect(() => {
    if (step !== 'permission') return
    const back = () => {
      if (document.visibilityState !== 'visible' || resumed.current) return
      resumed.current = true
      void update()
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  })

  async function update() {
    if (legacy) {
      window.location.href = APK_URL
      return
    }
    setStep('downloading')
    setPercent(0)
    try {
      const { status } = await AppUpdate.install({ url: APK_URL })
      if (status === 'permission') {
        // Asked once and still not allowed: wait for the player's tap instead of asking in a loop.
        setStep(askedPermission.current ? 'ready' : 'permission')
        askedPermission.current = true
      } else if (status === 'unavailable') {
        // The Play app: the new version is not on Google Play yet.
        setStep('unavailable')
      } else {
        setStep('installing')
      }
    } catch {
      setStep('failed')
    }
  }

  const busy = step === 'downloading'
  const message =
    step === 'permission'
      ? t('update.permission')
      : step === 'installing'
        ? t('update.installing')
        : step === 'unavailable'
          ? t('update.store')
          : step === 'failed'
            ? t('update.failed')
            : t('update.body')
  return (
    <div className="launch">
      <img className="launch-bg" src={background} alt="" />
      <div className="launch-shade" />
      <div className="launch-centre">
        <img className="launch-logo" src={logo} alt="" width={220} height={220} />
        <p className="launch-name">Trail Running Manager</p>
        <h1 className="launch-tag">{t('update.title')}</h1>
      </div>
      <div className="launch-load">
        <p role="status" className="launch-row">
          <span>{busy ? t('update.downloading') : message}</span>
          {busy && <b aria-hidden="true">{percent}%</b>}
        </p>
        {busy ? (
          <div
            className="launch-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label={t('update.downloading')}
          >
            <div className="launch-fill" style={{ width: `${percent}%` }} />
          </div>
        ) : (
          <button type="button" className={`${button.button} ${button.primary}`} onClick={update}>
            {t('update.button')}
          </button>
        )}
      </div>
    </div>
  )
}
