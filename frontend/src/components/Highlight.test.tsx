import { render, screen } from '@testing-library/react'
import { Trans } from 'react-i18next'
import { Highlight } from './Highlight'

describe('Highlight', () => {
  it('uses the signal color by default', () => {
    render(<Highlight>a person</Highlight>)
    expect(screen.getByText('a person')).toHaveClass('text-signal', 'not-italic')
  })

  it('uses the critical color for problems', () => {
    render(<Highlight tone="critical">filtered out</Highlight>)
    expect(screen.getByText('filtered out')).toHaveClass('text-critical')
  })

  it('colors only the tagged words in a translated sentence', () => {
    render(
      <p>
        <Trans
          ns="landing"
          i18nKey="hero.headline"
          components={{ hl: <Highlight />, alert: <Highlight tone="critical" /> }}
        />
      </p>,
    )
    const sentence = screen.getByText(/Get your resume past the software/)
    expect(sentence).toHaveTextContent('Get your resume past the software and in front of a person.')
    expect(screen.getByText('a person').tagName).toBe('EM')
  })
})
