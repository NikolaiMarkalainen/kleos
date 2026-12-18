import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import common from './locales/en/common.json'
import editor from './locales/en/editor.json'
import landing from './locales/en/landing.json'
import resume from './locales/en/resume.json'
import upload from './locales/en/upload.json'
import resumeFi from './locales/fi/resume.json'

export const defaultNS = 'common'
/**
 * The app's own text is English. `resume` holds what goes on the resume itself
 * (section headings), in every language a resume can be written in.
 */
export const resources = {
  en: { common, editor, landing, resume, upload },
  fi: { resume: resumeFi },
} as const

void i18n.use(initReactI18next).init({
  resources,
  lng: 'en',
  fallbackLng: 'en',
  defaultNS,
  ns: ['common', 'editor', 'landing', 'resume', 'upload'],
  interpolation: { escapeValue: false },
})

export default i18n
