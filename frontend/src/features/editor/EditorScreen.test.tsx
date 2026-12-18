import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { CvSections, Section } from '../../types/cv'
import { emptyChecklist, suggest } from '../../test/cvFixtures'
import { EditorScreen } from './EditorScreen'

const box = { x0: 0, y0: 0, x1: 0, y1: 0 }
const line = (text: string) => ({ page: 1, text, bbox: box })

function section(kind: Section['kind'], heading: string, lines: string[], standard = true): Section {
  return { kind, heading: line(heading), standardHeading: standard, blocks: [{ lines: lines.map(line) }] }
}

const report: CvSections = {
  rulesetVersion: 1,
  header: [{ lines: [line('Jane Example'), line('jane@example.com')] }],
  sections: [
    section('experience', 'Experience', ['Engineer | Acme | 2022 - 2024', '• Built things']),
    section('other', 'MY JOURNEY', ['Hiked a lot'], false),
  ],
  language: 'en',
  checklist: emptyChecklist,
  suggestions: [suggest.addSection('education'), suggest.rename('MY JOURNEY')],
}

function renderEditor(onBack = vi.fn()) {
  render(<EditorScreen reportId="r1" fileName="resume.pdf" report={report} onBack={onBack} />)
  return { onBack, preview: screen.getByRole('article', { name: 'Resume preview' }) }
}

const suggestions = () => screen.getByRole('region', { name: 'Suggestions' })

describe('EditorScreen', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('starts from the uploaded text and previews it', () => {
    const { preview } = renderEditor()
    expect(screen.getByRole('heading', { level: 1, name: 'Edit your resume' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Name and contact details' })).toHaveValue(
      'Jane Example\njane@example.com',
    )
    expect(within(preview).getByText('Jane Example')).toBeInTheDocument()
    expect(within(preview).getByText('jane@example.com')).toBeInTheDocument()
    expect(within(preview).getByRole('heading', { name: 'Experience' })).toBeInTheDocument()
    expect(within(preview).getByRole('listitem')).toHaveTextContent('Built things')
  })

  it('updates the preview as you type', async () => {
    const user = userEvent.setup()
    const { preview } = renderEditor()
    const text = screen.getAllByRole('textbox', { name: 'Text' })[0]
    await user.clear(text)
    await user.type(text, 'Lead | Beta | 2024')
    expect(within(preview).getByText('Lead | Beta | 2024')).toBeInTheDocument()
    expect(within(preview).queryByText('Built things')).not.toBeInTheDocument()
  })

  it('adds a missing section from its suggestion and marks it fixed', async () => {
    const user = userEvent.setup()
    const { preview } = renderEditor()
    expect(within(suggestions()).getByText('0 of 2 fixed')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add Education section' }))

    expect(within(preview).getByRole('heading', { name: 'Education' })).toBeInTheDocument()
    expect(within(suggestions()).getByText('1 of 2 fixed')).toBeInTheDocument()
    expect(within(suggestions()).getByText('Fixed')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add Education section' })).not.toBeInTheDocument()
  })

  it('jumps to an unrecognized heading and fixes it by picking a standard one', async () => {
    const user = userEvent.setup()
    const { preview } = renderEditor()
    expect(screen.getByText(/may not recognize this heading/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Go to “MY JOURNEY”' }))
    const picker = screen.getAllByRole('combobox', { name: 'Heading' })[1]
    expect(picker).toHaveFocus()
    expect(picker).toHaveValue('source')
    expect(picker).toHaveAccessibleDescription(/may not recognize this heading/)

    await user.selectOptions(picker, 'Projects')

    expect(within(preview).getByRole('heading', { name: 'Projects' })).toBeInTheDocument()
    expect(screen.queryByText(/may not recognize this heading/)).not.toBeInTheDocument()
    expect(within(suggestions()).getByText('1 of 2 fixed')).toBeInTheDocument()

    await user.selectOptions(picker, 'MY JOURNEY (from your PDF)')
    expect(within(preview).getByRole('heading', { name: 'MY JOURNEY' })).toBeInTheDocument()
    expect(within(suggestions()).getByText('0 of 2 fixed')).toBeInTheDocument()
  })

  it('moves sections, and disables moves past either end', async () => {
    const user = userEvent.setup()
    const { preview } = renderEditor()
    expect(screen.getByRole('button', { name: 'Move Experience up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move MY JOURNEY down' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Move Experience down' }))

    const headings = within(preview).getAllByRole('heading').map((h) => h.textContent)
    expect(headings).toEqual(['MY JOURNEY', 'Experience'])
  })

  it('removes a section with a way to undo it', async () => {
    const user = userEvent.setup()
    const { preview } = renderEditor()

    await user.click(screen.getByRole('button', { name: 'Remove Experience' }))

    expect(within(preview).queryByRole('heading', { name: 'Experience' })).not.toBeInTheDocument()
    expect(screen.getByText('Removed Experience.')).toBeInTheDocument()
    const undo = screen.getByRole('button', { name: 'Undo' })
    expect(undo).toHaveFocus()

    await user.click(undo)
    const headings = within(preview).getAllByRole('heading').map((h) => h.textContent)
    expect(headings).toEqual(['Experience', 'MY JOURNEY'])
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  })

  it('adds any standard section that is still missing', async () => {
    const user = userEvent.setup()
    const { preview } = renderEditor()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Add a section' }), 'Skills')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(within(preview).getByRole('heading', { name: 'Skills' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('combobox', { name: 'Add a section' })).queryByRole('option', {
        name: 'Skills',
      }),
    ).not.toBeInTheDocument()
  })

  it('goes back and prints on request', async () => {
    const user = userEvent.setup()
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    const { onBack } = renderEditor()
    await user.click(screen.getByRole('button', { name: /Back to your report/ }))
    expect(onBack).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: /Print or save as PDF/ }))
    expect(print).toHaveBeenCalledOnce()
  })
})

describe('EditorScreen draft in this browser tab', () => {
  it('restores the edits for the same upload, and starts over for another', async () => {
    const user = userEvent.setup()
    const { unmount } = render(
      <EditorScreen reportId="r1" fileName="resume.pdf" report={report} onBack={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: 'Add Education section' }))
    unmount()

    const again = render(
      <EditorScreen reportId="r1" fileName="resume.pdf" report={report} onBack={vi.fn()} />,
    )
    expect(screen.getAllByRole('combobox', { name: 'Heading' })).toHaveLength(3)
    again.unmount()

    render(<EditorScreen reportId="r2" fileName="other.pdf" report={report} onBack={vi.fn()} />)
    expect(screen.getAllByRole('combobox', { name: 'Heading' })).toHaveLength(2)
  })
})

describe('EditorScreen resume language', () => {
  it('switches the headings between English and Finnish', async () => {
    const user = userEvent.setup()
    render(<EditorScreen reportId="r1" fileName="resume.pdf" report={report} onBack={vi.fn()} />)
    const preview = screen.getByRole('article', { name: 'Resume preview' })
    expect(screen.getByRole('radio', { name: 'English' })).toBeChecked()
    expect(preview).toHaveAttribute('lang', 'en')

    await user.click(screen.getByRole('radio', { name: 'Finnish (Suomi)' }))

    expect(preview).toHaveAttribute('lang', 'fi')
    expect(within(preview).getByRole('heading', { name: 'Työkokemus' })).toBeInTheDocument()
    expect(within(preview).getByRole('heading', { name: 'MY JOURNEY' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add Education section' }))
    expect(within(preview).getByRole('heading', { name: 'Koulutus' })).toBeInTheDocument()
    expect(
      screen.getAllByRole('option', { name: 'Osaaminen (Skills)' }).length,
    ).toBeGreaterThan(0)
  })

  it('starts in Finnish for a resume with Finnish headings', () => {
    const finnish: CvSections = {
      ...report,
      language: 'fi',
      sections: [section('experience', 'TYÖKOKEMUS', ['Insinööri | Acme | 2022 - 2024'])],
      suggestions: [],
    }
    render(<EditorScreen reportId="r9" fileName="cv.pdf" report={finnish} onBack={vi.fn()} />)
    expect(screen.getByRole('radio', { name: 'Finnish (Suomi)' })).toBeChecked()
    expect(
      within(screen.getByRole('article', { name: 'Resume preview' })).getByRole('heading', {
        name: 'TYÖKOKEMUS',
      }),
    ).toBeInTheDocument()
  })
})

describe('EditorScreen findings from the backend', () => {
  it('jumps to an unwanted line, selects it, and counts it fixed once deleted', async () => {
    const user = userEvent.setup()
    const withBirthDate: CvSections = {
      ...report,
      header: [{ lines: [line('Jane Example'), line('Date of birth: 1 Jan 1990')] }],
      suggestions: [suggest.remove('Date of birth: 1 Jan 1990')],
    }
    render(
      <EditorScreen reportId="r5" fileName="resume.pdf" report={withBirthDate} onBack={vi.fn()} />,
    )
    expect(screen.getByText('0 of 1 fixed')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Go to the line' }))
    const header = screen.getByRole('textbox', { name: 'Name and contact details' })
    expect(header).toHaveFocus()
    const field = header as HTMLTextAreaElement
    expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe(
      'Date of birth: 1 Jan 1990',
    )

    await user.keyboard('{Backspace}')
    expect(screen.getByText('1 of 1 fixed')).toBeInTheDocument()
  })

  it('lets the user mark a location as done', async () => {
    const user = userEvent.setup()
    const noLocation: CvSections = {
      ...report,
      suggestions: [suggest.addContact('phone', 'critical'), suggest.addContact('location')],
    }
    render(<EditorScreen reportId="r6" fileName="resume.pdf" report={noLocation} onBack={vi.fn()} />)

    // Phone is checked automatically: there is no "mark as done" for it.
    expect(screen.getAllByRole('button', { name: 'Mark as done' })).toHaveLength(1)
    await user.click(screen.getAllByRole('button', { name: 'Go to contact details' })[0])
    expect(screen.getByRole('textbox', { name: 'Name and contact details' })).toHaveFocus()
    await user.keyboard('{End}\n+358 40 123 4567')
    expect(screen.getByText('1 of 2 fixed')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Mark as done' }))
    expect(screen.getByText('2 of 2 fixed')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Not done yet' }))
    expect(screen.getByText('1 of 2 fixed')).toBeInTheDocument()
  })
})
