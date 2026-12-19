import { useEffect, useState } from 'react'
import background from '../../assets/ui/brand/launch-bg.webp'
import logo from '../../assets/ui/brand/logo-320.webp'
import { useI18n } from '../i18n/i18n'

declare global {
  interface Window {
    /** How far index.html's launch screen had got while the game's code downloaded (0–60). */
    __launchProgress?: number
  }
}

/**
 * The launch screen while the career loads (owner design, 14 December 2026): the logo in the middle,
 * the loading bar and the version below. index.html shows the same screen before the code arrives
 * (its classes and look live there), so the bar carries on from where it was instead of jumping.
 */
export function LaunchScreen() {
  const { t } = useI18n()
  const [progress, setProgress] = useState(() => Math.max(5, Math.min(60, window.__launchProgress ?? 30)))
  useEffect(() => {
    // Towards 95% while the server answers, ever slower; the game opens when the career is there.
    const timer = window.setInterval(() => setProgress((p) => Math.min(95, p + (95 - p) * 0.06)), 100)
    return () => window.clearInterval(timer)
  }, [])
  const shown = Math.round(progress)
  return (
    <div className="launch">
      <img className="launch-bg" src={background} alt="" />
      <div className="launch-shade" />
      <div className="launch-centre">
        <img className="launch-logo" src={logo} alt="" width={220} height={220} />
        <p className="launch-name">Trail Running Manager</p>
        <p className="launch-tag">{t('launch.tagline')}</p>
      </div>
      <div className="launch-load">
        <div className="launch-row">
          <span role="status">{t('shell.loading')}</span>
          <b aria-hidden="true">{shown}%</b>
        </div>
        <div className="launch-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={shown} aria-label={t('shell.loading')}>
          <div className="launch-fill" style={{ width: `${shown}%` }} />
        </div>
      </div>
      <p className="launch-version">{t('launch.version', { version: __APP_VERSION__, build: __APP_BUILD__ })}</p>
    </div>
  )
}
