import '@testing-library/jest-dom/vitest'
import '../i18n'

// Each test starts on the home page with an empty browser tab: no saved report or draft.
afterEach(() => {
  window.sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})
