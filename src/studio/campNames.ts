/**
 * The name of a piece's next level (owner request, 2 December 2026): its level number goes up
 * («Sofa lvl2» → «Sofa lvl3»); a name without one was level 1 («Mailbox» → «Mailbox lvl2»). The
 * «+» marks of earlier copies are dropped. An empty name stays empty (no translation yet).
 */
export function nextLevelName(name: string | undefined): string {
  const base = (name ?? '').replace(/(\s*\+)+\s*$/, '').trim()
  if (!base) return ''
  const numbered = base.match(/^(.*?)(\d+)$/)
  return numbered ? `${numbered[1]}${Number(numbered[2]) + 1}` : `${base} lvl2`
}
