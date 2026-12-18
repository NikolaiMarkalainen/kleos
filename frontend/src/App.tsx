import { useTranslation } from 'react-i18next'

function App() {
  const { t } = useTranslation()
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
      <div className="text-center">
        <h1 className="text-3xl font-bold sm:text-4xl">{t('app.title')}</h1>
        <p className="mt-2 text-slate-600">{t('app.tagline')}</p>
      </div>
    </main>
  )
}

export default App
