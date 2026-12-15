/** The trailer, served next to the game (owner request, 15 December 2026). */
export const TRAILER_URL = "/trailer.mp4";
const SEEN_KEY = "trailgame.trailerSeen";

/** Whether this device has already watched (or skipped) the trailer. */
export function trailerSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true;
  }
}

export function markTrailerSeen() {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Without storage the trailer may show again next time; nothing else depends on it.
  }
}
