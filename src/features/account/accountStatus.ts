import type { AccountStatus } from '../../game-engine/gameState'

/** A player's statuses (owner request, 24 December 2026): Regular player, Trail Founder, Trail Supporter. */
export type StatusId = 'regular' | 'founder' | 'supporter'

/** The statuses to show, best first: Trail Supporter, then Trail Founder; a Regular player otherwise. */
export function accountStatuses(account: { founder?: boolean; supporter?: boolean }): StatusId[] {
  const statuses: StatusId[] = []
  if (account.supporter) statuses.push('supporter')
  if (account.founder) statuses.push('founder')
  return statuses.length ? statuses : ['regular']
}

/** The statuses of the player's own account (GameState.account). */
export function ownStatuses(account: AccountStatus | undefined): StatusId[] {
  return accountStatuses({ founder: account?.founder, supporter: account?.packs?.includes('trail-supporter') })
}
