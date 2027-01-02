import { useEffect, useRef, useState } from 'react'
import { EditorPage } from './features/editor/EditorPage'
import { LandingScreen } from './features/landing/LandingScreen'
import { EDIT_BUTTON_ID } from './features/upload/editButton'
import { navigate, usePathname } from './hooks/usePathname'

const EDITOR_PATH = '/edit'

function App() {
  const pathname = usePathname()
  const previous = useRef(pathname)
  /** The job ad from the report's tailor form, until the editor has started on it. */
  const [tailorTo, setTailorTo] = useState<string>()

  /** Set when the logo was clicked: go to the top of the home page, not to the report. */
  const toTop = useRef(false)

  useEffect(() => {
    const cameFromEditor = previous.current === EDITOR_PATH && pathname !== EDITOR_PATH
    previous.current = pathname
    if (!cameFromEditor) return
    if (toTop.current) {
      toTop.current = false
      window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    // Back on the home page: return to the report, where the user left it.
    const editButton = document.getElementById(EDIT_BUTTON_ID)
    editButton?.scrollIntoView({ block: 'center' })
    editButton?.focus()
  }, [pathname])

  if (pathname === EDITOR_PATH) {
    return (
      <EditorPage
        onBack={() => navigate('/')}
        onHome={() => {
          toTop.current = true
          navigate('/')
        }}
        tailorTo={tailorTo}
        onTailorStarted={() => setTailorTo(undefined)}
      />
    )
  }
  return (
    <LandingScreen
      onEditResume={() => navigate(EDITOR_PATH)}
      onTailorResume={(jobAd) => {
        setTailorTo(jobAd)
        navigate(EDITOR_PATH)
      }}
    />
  )
}

export default App
