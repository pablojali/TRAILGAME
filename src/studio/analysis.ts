/** Formatting for Trail Studio's Analysis page (AnalysisPanel.tsx). */

/** "45 min", "1 h 05 min", "12 s". */
export function duration(seconds: number): string {
  const s = Math.round(seconds)
  if (s < 60) return `${s} s`
  const minutes = Math.round(s / 60)
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`
}

/** A race time as h:mm:ss. */
export function raceTime(seconds: number): string {
  const s = Math.round(seconds)
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** The engine's seeds for an entry: the day's form, and the field (raceEngine.getEditionField). */
export function entrySeeds(raceId: string, entryId: string, enteredAt?: number, startedAt?: number): { form: string | null; field: string | null } {
  return {
    form: enteredAt == null ? null : `${raceId}|${entryId}|${enteredAt}`,
    field: startedAt == null ? null : `${raceId}|${entryId}|${startedAt}`,
  }
}

