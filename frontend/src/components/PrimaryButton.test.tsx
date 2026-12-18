import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PrimaryButton } from './PrimaryButton'

describe('PrimaryButton', () => {
  it('is a button named by its text, not including the arrow', () => {
    render(<PrimaryButton withArrow>Start</PrimaryButton>)
    const button = screen.getByRole('button', { name: 'Start' })
    expect(button).toHaveAttribute('type', 'button')
  })

  it('calls onClick when pressed', async () => {
    const onClick = vi.fn()
    render(<PrimaryButton onClick={onClick}>Start</PrimaryButton>)
    await userEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('passes extra attributes and classes through', () => {
    render(
      <PrimaryButton aria-describedby="hint" className="w-full">
        Start
      </PrimaryButton>,
    )
    const button = screen.getByRole('button', { name: 'Start' })
    expect(button).toHaveAttribute('aria-describedby', 'hint')
    expect(button).toHaveClass('w-full', 'bg-signal')
  })
})
