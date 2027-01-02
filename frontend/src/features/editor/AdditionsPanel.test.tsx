import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { cvSections, section, suggest } from '../../test/cvFixtures'
import { extraction } from '../../test/extractFixtures'
import { improvement } from '../../test/improveFixtures'
import { forgetUploadedFile, rememberUploadedFile } from '../upload/uploadedFile'
import { EditorScreen } from './EditorScreen'

const sections = [section('experience', 'Experience', ['Software Engineer'])]

function renderEditor(suggestions = [suggest.addSection('education'), suggest.addContact('phone')]) {
  render(
    <EditorScreen
      reportId="r1"
      fileName="resume.pdf"
      report={cvSections({ sections, suggestions })}
      onBack={vi.fn()}
    />,
  )
  return {
    user: userEvent.setup(),
    panel: screen.getByRole('region', { name: 'What to add' }),
    preview: screen.getByRole('article', { name: 'Resume preview' }),
  }
}

describe('AdditionsPanel', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    forgetUploadedFile()
  })

  it('shows what is missing right away, and where it goes in the preview', async () => {
    const { user, panel, preview } = renderEditor()
    expect(within(preview).getByTestId('missing-contact')).toHaveTextContent('+ Phone number')
    const gap = within(preview).getByTestId('missing-section')
    expect(gap).toHaveTextContent('+ Education')
    // Education comes after experience.
    const experience = within(preview).getByRole('heading', { name: 'Experience' })
    expect(experience.compareDocumentPosition(gap)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(gap).toHaveClass('print:hidden')

    // Your own version is shown without the outlines.
    await user.click(screen.getByRole('radio', { name: 'Your version' }))
    expect(within(preview).queryByTestId('missing-section')).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'With suggestions' }))

    // Adding the section goes straight to its text, and it is no longer missing.
    await user.click(within(panel).getByRole('button', { name: 'Education' }))
    expect(screen.getByRole('textbox', { name: 'Start' })).toHaveFocus()
    expect(within(preview).queryByTestId('missing-section')).not.toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'Phone number' }))
    const header = screen.getByRole('textbox', { name: 'Name and contact details' })
    expect(header).toHaveFocus()
    await user.type(header, '\n+358 40 123 4567')
    expect(within(preview).queryByTestId('missing-contact')).not.toBeInTheDocument()
    expect(panel).toHaveTextContent('Nothing is missing')
  })

  it('points to the rewrites, and adds a skill the job ad asks for', async () => {
    rememberUploadedFile('r1', new File(['%PDF'], 'resume.pdf', { type: 'application/pdf' }))
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(Response.json(url.includes('/extract') ? extraction() : improvement())),
      ),
    )
    const { user, panel } = renderEditor([])
    expect(panel).toHaveTextContent('Nothing is missing')
    await user.click(screen.getByRole('button', { name: /Suggest rewrites/ }))

    expect(await within(panel).findByText('2 suggested rewrites are waiting for you.')).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: 'Review' }))
    expect(screen.getByRole('heading', { name: 'Suggested rewrites' })).toHaveFocus()

    await user.click(within(panel).getByRole('button', { name: 'Kubernetes' }))
    expect(within(panel).queryByRole('button', { name: 'Kubernetes' })).not.toBeInTheDocument()
    const texts = screen.getAllByRole('textbox', { name: /not bold/ }) as HTMLTextAreaElement[]
    expect(texts.some((box) => box.value.includes('Kubernetes'))).toBe(true)
  })
})
