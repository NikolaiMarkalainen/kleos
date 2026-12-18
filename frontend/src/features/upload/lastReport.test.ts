import { cvSections } from '../../test/cvFixtures'
import { loadLastReport, saveLastReport } from './lastReport'

describe('lastReport', () => {
  it('saves and loads the latest report, with a new id each time', () => {
    const first = saveLastReport('a.pdf', cvSections())
    expect(loadLastReport()).toEqual(first)
    const second = saveLastReport('b.pdf', cvSections())
    expect(second.id).not.toBe(first.id)
    expect(loadLastReport()?.fileName).toBe('b.pdf')
  })

  it('ignores a report saved by an older version of the app', () => {
    const old = { id: 'old', fileName: 'old.pdf', result: { header: [], sections: [], suggestions: [] } }
    window.sessionStorage.setItem('kleos:last-report', JSON.stringify({ version: 1, value: old }))
    expect(loadLastReport()).toBeNull()
  })

  it('ignores a stored report without the fields the screens read', () => {
    const { checklist: _missing, ...noChecklist } = cvSections()
    const stored = { id: 'x', fileName: 'x.pdf', result: noChecklist }
    window.sessionStorage.setItem('kleos:last-report', JSON.stringify({ version: 2, value: stored }))
    expect(loadLastReport()).toBeNull()
  })
})
