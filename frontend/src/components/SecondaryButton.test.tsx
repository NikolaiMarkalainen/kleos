import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SecondaryButton } from './SecondaryButton'

describe('SecondaryButton', () => {
  it('is a plain button that reports clicks', async () => {
    const onClick = vi.fn()
    render(<SecondaryButton onClick={onClick}>Back</SecondaryButton>)
    const button = screen.getByRole('button', { name: 'Back' })
    expect(button).toHaveAttribute('type', 'button')
    await userEvent.click(button)
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('merges extra classes and passes other props through', () => {
    render(
      <SecondaryButton className="w-full" disabled aria-label="Move up">
        ↑
      </SecondaryButton>,
    )
    const button = screen.getByRole('button', { name: 'Move up' })
    expect(button).toHaveClass('w-full', 'min-h-11')
    expect(button).toBeDisabled()
  })
})
