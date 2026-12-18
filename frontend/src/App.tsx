import { useEffect, useRef } from 'react'
import { EditorPage } from './features/editor/EditorPage'
import { LandingScreen } from './features/landing/LandingScreen'
import { EDIT_BUTTON_ID } from './features/upload/editButton'
import { navigate, usePathname } from './hooks/usePathname'

const EDITOR_PATH = '/edit'

function App() {
  const pathname = usePathname()
  const previous = useRef(pathname)

  useEffect(() => {
    const cameFromEditor = previous.current === EDITOR_PATH && pathname !== EDITOR_PATH
    previous.current = pathname
    if (!cameFromEditor) return
    // Back on the home page: return to the report, where the user left it.
    const editButton = document.getElementById(EDIT_BUTTON_ID)
    editButton?.scrollIntoView({ block: 'center' })
    editButton?.focus()
  }, [pathname])

  if (pathname === EDITOR_PATH) return <EditorPage onBack={() => navigate('/')} />
  return <LandingScreen onEditResume={() => navigate(EDITOR_PATH)} />
}

export default App
