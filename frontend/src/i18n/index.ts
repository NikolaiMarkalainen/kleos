import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import common from './locales/en/common.json'
import landing from './locales/en/landing.json'

export const defaultNS = 'common'
export const resources = { en: { common, landing } } as const

void i18n.use(initReactI18next).init({
  resources,
  lng: 'en',
  fallbackLng: 'en',
  defaultNS,
  ns: ['common', 'landing'],
  interpolation: { escapeValue: false },
})

export default i18n
