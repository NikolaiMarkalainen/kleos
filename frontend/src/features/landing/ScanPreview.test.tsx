import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { ScanPreview } from './ScanPreview'

function mockReducedMotion(matches: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  )
}

describe('ScanPreview', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mockReducedMotion(false)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('is captioned as an example', () => {
    render(<ScanPreview />)
    expect(screen.getByRole('figure', { name: 'Example report' })).toBeInTheDocument()
  })

  it('tells screen reader users the before and after score in one sentence', () => {
    render(<ScanPreview />)
    expect(
      screen.getByText(
        'Example: ATS readability goes from 54 to 91 out of 100 once the findings below are fixed.',
      ),
    ).toBeInTheDocument()
  })

  it('starts with the current score, its explanation and open findings', () => {
    render(<ScanPreview />)
    expect(screen.getByText('Your resume today')).toBeInTheDocument()
    expect(screen.getByText('54/100')).toBeInTheDocument()
    expect(
      screen.getByText('Many systems will misread this resume: its layout and dates confuse them.'),
    ).toBeInTheDocument()

    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(within(items[0]).getByText('Critical')).toBeInTheDocument()
    expect(within(items[1]).getByText('Warning')).toBeInTheDocument()
    expect(within(items[2]).getByText('Suggestion')).toBeInTheDocument()
    expect(screen.queryByText('Fixed')).not.toBeInTheDocument()
  })

  it('counts up to the improved score and marks every finding fixed', () => {
    render(<ScanPreview />)
    act(() => vi.advanceTimersByTime(4000))

    expect(screen.getByText('With Kleos')).toBeInTheDocument()
    expect(screen.getByText('91/100')).toBeInTheDocument()
    expect(screen.getByText('+37')).toBeInTheDocument()
    expect(
      screen.getByText('Every section reads cleanly, and recruiters see your results first.'),
    ).toBeInTheDocument()
    expect(screen.getAllByText('Fixed')).toHaveLength(3)
    // Severity labels keep their color, so the reader still knows what was fixed.
    expect(screen.getByText('Critical')).toHaveClass('text-critical')
    expect(screen.getByText('Warning')).toHaveClass('text-warning')
    expect(screen.getByText('Suggestion')).toHaveClass('text-suggestion')
    screen.getAllByRole('listitem').forEach((item) => {
      expect(within(item).getByText('Fixed')).toBeInTheDocument()
    })
  })

  it('shows the improved state at once when the user prefers reduced motion', () => {
    mockReducedMotion(true)
    render(<ScanPreview />)
    expect(screen.getByText('91/100')).toBeInTheDocument()
    expect(screen.getAllByText('Fixed')).toHaveLength(3)
  })

  it('replays the before-and-after when hovered after it has finished', () => {
    render(<ScanPreview />)
    const report = screen.getByRole('figure', { name: 'Example report' })
    act(() => vi.advanceTimersByTime(4000))
    expect(screen.getByText('91/100')).toBeInTheDocument()

    fireEvent.pointerEnter(report)
    expect(screen.getByText('Your resume today')).toBeInTheDocument()
    expect(screen.getByText('54/100')).toBeInTheDocument()
    expect(screen.queryByText('Fixed')).not.toBeInTheDocument()

    act(() => vi.advanceTimersByTime(3000))
    expect(screen.getByText('91/100')).toBeInTheDocument()
    expect(screen.getAllByText('Fixed')).toHaveLength(3)
  })

  it('does not restart while it is still playing', () => {
    render(<ScanPreview />)
    const report = screen.getByRole('figure', { name: 'Example report' })
    act(() => vi.advanceTimersByTime(2000))
    const midway = report.textContent

    fireEvent.pointerEnter(report)
    expect(report.textContent).toBe(midway)
  })
})
