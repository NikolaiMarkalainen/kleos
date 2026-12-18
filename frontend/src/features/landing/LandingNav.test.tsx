import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LandingNav } from './LandingNav'

function renderNav(props: Partial<Parameters<typeof LandingNav>[0]> = {}) {
  const onUploadClick = vi.fn()
  render(<LandingNav onUploadClick={onUploadClick} {...props} />)
  return { onUploadClick }
}

describe('LandingNav', () => {
  it('links the logo back to the top of the page', () => {
    renderNav()
    expect(screen.getByRole('link', { name: 'Kleos' })).toHaveAttribute('href', '#top')
  })

  it('links to each landing section', () => {
    renderNav()
    const [desktopNav] = screen.getAllByRole('navigation', { name: 'Main', hidden: true })
    const links = within(desktopNav).getAllByRole('link')
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Features', '#features'],
      ['How it works', '#how-it-works'],
      ['Principles', '#principles'],
    ])
  })

  it('opens and closes the mobile menu with the menu button', async () => {
    const user = userEvent.setup()
    renderNav()
    const button = screen.getByRole('button', { name: 'Menu' })
    const menu = document.getElementById(button.getAttribute('aria-controls') ?? '')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(menu).toHaveClass('hidden')

    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(menu).not.toHaveClass('hidden')

    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('closes the mobile menu with Escape or by choosing a link', async () => {
    const user = userEvent.setup()
    renderNav()
    const button = screen.getByRole('button', { name: 'Menu' })

    await user.click(button)
    await user.keyboard('{Escape}')
    expect(button).toHaveAttribute('aria-expanded', 'false')

    await user.click(button)
    const menu = document.getElementById(button.getAttribute('aria-controls') ?? '')
    await user.click(within(menu as HTMLElement).getByRole('link', { name: 'Principles' }))
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('always shows the upload button, and it calls the handler', async () => {
    const user = userEvent.setup()
    const { onUploadClick } = renderNav()
    await user.click(screen.getByRole('button', { name: 'Upload your resume' }))
    expect(onUploadClick).toHaveBeenCalledOnce()
  })

})
