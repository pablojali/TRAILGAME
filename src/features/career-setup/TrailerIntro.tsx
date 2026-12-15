import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/i18n";
import styles from "./TrailerIntro.module.css";
import { markTrailerSeen, TRAILER_URL } from "./trailer";

/**
 * The trailer on the first opening (owner request, 15 December 2026): full screen before the runner
 * is created, with Skip. It tries to play with sound; where the browser only allows a muted start,
 * a button turns the sound on. Without the video (not uploaded yet, no connection) it is skipped
 * at once and shows next time.
 */
export function TrailerIntro({ onDone }: { onDone(): void }) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.muted = false;
    el.play().catch(() => {
      // Autoplay with sound refused: start muted and offer the sound.
      el.muted = true;
      setMuted(true);
      el.play().catch(() => onDone());
    });
  }, [onDone]);

  function finish() {
    markTrailerSeen();
    onDone();
  }

  function soundOn() {
    const el = video.current;
    if (!el) return;
    el.muted = false;
    setMuted(false);
  }

  return (
    <div className={styles.trailer}>
      <video
        ref={video}
        className={styles.video}
        src={TRAILER_URL}
        playsInline
        preload="auto"
        aria-label={t("setup.trailer")}
        onEnded={finish}
        onError={onDone}
      />
      <button type="button" className={styles.skip} onClick={finish}>
        {t("setup.trailerSkip")}
      </button>
      {muted && (
        <button type="button" className={styles.sound} onClick={soundOn}>
          {t("setup.trailerSound")}
        </button>
      )}
    </div>
  );
}
