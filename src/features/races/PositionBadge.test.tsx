import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { I18nProvider } from '../../i18n/i18n'
import { PositionBadge } from './PositionBadge'

const badge = (props: Parameters<typeof PositionBadge>[0]) => (
  <I18nProvider>
    <PositionBadge {...props} />
  </I18nProvider>
)

describe('PositionBadge (owner request, 5 December 2026)', () => {
  it('shows the place on the side, a green +n when places are gained and a red −n when lost', () => {
    const view = render(badge({ position: 12, field: 40 }))
    const side = screen.getByRole('complementary', { name: 'Position' })
    expect(side).toHaveTextContent('12/ 40')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    view.rerender(badge({ position: 11, field: 40 }))
    expect(screen.getByRole('status', { name: '1 place gained' })).toHaveTextContent('+1')
    view.rerender(badge({ position: 8, field: 40 }))
    expect(screen.getByRole('status', { name: '3 places gained' })).toHaveTextContent('+3')
    view.rerender(badge({ position: 10, field: 40 }))
    const lost = screen.getByRole('status', { name: '2 places lost' })
    expect(lost).toHaveTextContent('−2')
    expect(lost.className).toMatch(/down/)
  })

  it('at an aid station, keeps the change since the previous one on show', () => {
    render(badge({ position: 5, field: 40, since: 4 }))
    expect(screen.getByRole('status', { name: '4 places gained' }).className).not.toMatch(/pop/)
  })
})
