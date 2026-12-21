import { useI18n, type MessageKey } from '../../i18n/i18n'
import { CountrySelect } from '../../components/CountrySelect'
import { guessCountry, isCountryCode } from '../../domain/athlete/countries'
import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { useNavigate } from 'react-router'
import { useGame, type StartCareerError } from '../../app/game/gameContext'
import button from '../../components/Button.module.css'
import { Avatar } from '../../components/avatar/Avatar'
import { appearanceForSex, defaultAppearance, type Appearance } from '../../domain/athlete/appearance'
import { ATHLETE_NAME_MAX_LENGTH, cleanAthleteName, SEXES, type Sex } from '../../domain/athlete/athlete'
import { STARTING_PROFILE } from '../../domain/athlete/profiles'
import type { IncompatibleReason } from '../../repositories/gameRepository'
import { AppearanceEditor } from '../appearance/AppearanceEditor'
import styles from './CareerCreation.module.css'
import { backgroundImage } from '../../components/backdrop/backdrops'
import { getAccountService, type AccountService } from '../../repositories/supabase/accountLinking'
import { SetupIntro } from './SetupIntro'

/** Preselected sex in the selector (spec: one option must be preselected). */
const DEFAULT_SEX: Sex = 'female'

interface CareerCreationScreenProps {
  /** Set when confirming will overwrite an existing (incompatible) save. */
  replacing: IncompatibleReason | null
  /** Where to sign in before creating a runner; none in local-only mode. */
  service?: AccountService | null
}

type Step = 'appearance' | 'name'

const STEP_COUNT = 2

/**
 * New-career flow: choose sex and appearance, then name the runner. Every new runner starts as an
 * All-rounder with every attribute at 16 (owner decision, 1 November 2026: no starting profiles to
 * choose from). Writes only on the last step. Since 21 December 2026 (owner request) it opens on
 * the sign-in / guest choice and the coach (SetupIntro), all of it full screen over the ranking's
 * background, more blurred while creating. A player replacing an old save has already chosen, and
 * local-only mode has no account: both go straight to the creation.
 */
export function CareerCreationScreen({ replacing, service = getAccountService() }: CareerCreationScreenProps) {
  const [introDone, setIntroDone] = useState(replacing !== null || !service)
  const [step, setStep] = useState<Step>('appearance')
  const [sex, setSex] = useState<Sex>(DEFAULT_SEX)
  const [appearance, setAppearance] = useState<Appearance>(() => defaultAppearance())
  const heading = useRef<HTMLHeadingElement>(null)
  const isFirstRender = useRef(true)

  // Move focus to the new step's heading when the step changes (not on first render).
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    heading.current?.focus()
  }, [step])

  function changeSex(next: Sex) {
    setSex(next)
    setAppearance((current) => appearanceForSex(current, next))
  }

  const background = backgroundImage('career')
  return (
    <div className={styles.screen}>
      <div
        className={`${styles.scene} ${introDone ? styles.sceneBlurred : ''}`}
        aria-hidden="true"
        style={background ? { backgroundImage: `url(${background})` } : undefined}
      />
      {!introDone ? (
        <SetupIntro service={service} sex={sex} skin={appearance.skin} onDone={() => setIntroDone(true)} />
      ) : step === 'appearance' ? (
        <AppearanceStep
          headingRef={heading}
          sex={sex}
          onSexChange={changeSex}
          appearance={appearance}
          onAppearanceChange={setAppearance}
          onContinue={() => setStep('name')}
        />
      ) : (
        <NameStep headingRef={heading} sex={sex} appearance={appearance} replacing={replacing} onBack={() => setStep('appearance')} />
      )}
    </div>
  )
}

interface SexToggleProps {
  sex: Sex
  onChange(sex: Sex): void
}

/** Female / Male segmented control, on the appearance step. */
function SexToggle({ sex, onChange }: SexToggleProps) {
  const legendId = useId()
  const { t } = useI18n()
  return (
    <fieldset className={styles.sexToggle} aria-labelledby={legendId}>
      <legend id={legendId} className={styles.srOnly}>
        {t('setup.runnerSex')}
      </legend>
      {SEXES.map((option) => (
        <label key={option} className={`${styles.segment} ${sex === option ? styles.segmentOn : ''}`}>
          <input
            type="radio"
            name="sex"
            value={option}
            checked={sex === option}
            onChange={() => onChange(option)}
            className={styles.srOnlyInput}
          />
          {t(`sex.${option}`)}
        </label>
      ))}
    </fieldset>
  )
}

interface AppearanceStepProps {
  headingRef: RefObject<HTMLHeadingElement | null>
  sex: Sex
  onSexChange(sex: Sex): void
  appearance: Appearance
  onAppearanceChange(appearance: Appearance): void
  onContinue(): void
}

function AppearanceStep({ headingRef, sex, onSexChange, appearance, onAppearanceChange, onContinue }: AppearanceStepProps) {
  const { t } = useI18n()
  return (
    <section className={styles.step} aria-labelledby="creation-title">
      <title>{`${t('setup.createTitle')} · Trail Running Manager`}</title>
      <header className={styles.header}>
        <h1 id="creation-title" ref={headingRef} tabIndex={-1} className={styles.title}>
          {t('setup.createStep', { step: 1, count: STEP_COUNT })}
        </h1>
      </header>

      <SexToggle sex={sex} onChange={onSexChange} />

      <AppearanceEditor sex={sex} appearance={appearance} onChange={onAppearanceChange} level={1} unlockNoteOnly />

      <div className={styles.actions}>
        <button type="button" className={`${button.button} ${button.primary} ${styles.grow}`} onClick={onContinue}>
          {t('common.continue')}
        </button>
      </div>
    </section>
  )
}

interface NameStepProps {
  headingRef: RefObject<HTMLHeadingElement | null>
  sex: Sex
  appearance: Appearance
  replacing: IncompatibleReason | null
  onBack(): void
}

const START_ERRORS: Record<StartCareerError, MessageKey> = {
  offline: 'setup.error.offline',
  'server-error': 'setup.error.server-error',
  'cloud-career-exists': 'setup.error.cloud-career-exists',
  'name-taken': 'setup.error.name-taken',
}

function NameStep({ headingRef, sex, appearance, replacing, onBack }: NameStepProps) {
  const { startCareer } = useGame()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  // A first guess from the browser's language (e.g. es-AR → Argentina); the player confirms it.
  const [country, setCountry] = useState(() => guessCountry(typeof navigator === 'undefined' ? [] : (navigator.languages ?? [])) ?? '')
  const [showCountryError, setShowCountryError] = useState(false)
  const [showError, setShowError] = useState(false)
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState('')
  const inputId = useId()
  const hintId = useId()
  const errorId = useId()
  const countryId = useId()
  const countryErrorId = useId()
  const { t, locale } = useI18n()

  return (
    <section className={styles.step} aria-labelledby="creation-title">
      <title>{`${t('setup.nameTitle')} · Trail Running Manager`}</title>
      <header className={styles.header}>
        <h1 id="creation-title" ref={headingRef} tabIndex={-1} className={styles.title}>
          {t('setup.createStep', { step: 2, count: STEP_COUNT })}
        </h1>
      </header>

      <div className={styles.preview}>
        <div className={styles.previewStage}>
          <Avatar
            sex={sex}
            appearance={appearance}
            label={t('setup.preview', {
              profile: t(`profile.${STARTING_PROFILE}`),
              sex: t(`sex.${sex}`).toLocaleLowerCase(locale),
            })}
          />
        </div>
      </div>

      <form
        className={styles.nameForm}
        noValidate
        onSubmit={async (event) => {
          event.preventDefault()
          if (starting) return
          const clean = cleanAthleteName(name)
          if (!clean || !isCountryCode(country)) {
            setShowError(!clean)
            setShowCountryError(!isCountryCode(country))
            return
          }
          setStarting(true)
          setStartError('')
          // With cloud saves the server creates the career; nothing starts until it confirms.
          const failure = await startCareer({ name: clean, sex, appearance, country })
          setStarting(false)
          if (failure) {
            setStartError(t(START_ERRORS[failure]))
            return
          }
          // A new career always opens on the Dashboard, whichever route showed this flow.
          navigate('/')
        }}
      >
        <label htmlFor={inputId} className={styles.fieldLabel}>
          {t('setup.runnerName')}
        </label>
        <input
          id={inputId}
          className={styles.input}
          value={name}
          maxLength={ATHLETE_NAME_MAX_LENGTH}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="done"
          aria-invalid={showError || undefined}
          aria-describedby={showError ? `${hintId} ${errorId}` : hintId}
          onChange={(event) => {
            setName(event.target.value)
            setShowError(false)
          }}
        />
        <p id={hintId} className={styles.hint}>
          {t('setup.nameHint', { max: ATHLETE_NAME_MAX_LENGTH })}
        </p>
        {showError && (
          <p id={errorId} role="alert" className={styles.error}>
            {t('setup.nameError')}
          </p>
        )}
        <label htmlFor={countryId} className={styles.fieldLabel}>
          {t('setup.country')}
        </label>
        <CountrySelect
          id={countryId}
          className={styles.input}
          value={country}
          invalid={showCountryError}
          describedBy={showCountryError ? countryErrorId : undefined}
          onChange={(code) => {
            setCountry(code)
            setShowCountryError(false)
          }}
        />
        {showCountryError && (
          <p id={countryErrorId} role="alert" className={styles.error}>
            {t('setup.countryError')}
          </p>
        )}
        {replacing && <p className={styles.caution}>{t('setup.replacing')}</p>}
        {startError && (
          <p role="alert" className={styles.error}>
            {startError}
          </p>
        )}
        <div className={styles.actions}>
          <button type="button" className={`${button.button} ${button.secondary}`} onClick={onBack}>
            {t('common.back')}
          </button>
          <button type="submit" className={`${button.button} ${button.primary} ${styles.grow}`} aria-disabled={starting || undefined}>
            {starting ? t('setup.starting') : t('setup.start')}
          </button>
        </div>
      </form>
    </section>
  )
}
