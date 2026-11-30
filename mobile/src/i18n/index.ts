import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './en.json';

/** Add a language: create xx.json with the same keys and register it here. */
export const resources = { en: { translation: en } } as const;
export const supportedLanguages = Object.keys(resources);

function deviceLanguage(): string {
  const code = getLocales()[0]?.languageCode ?? 'en';
  return supportedLanguages.includes(code) ? code : 'en';
}

export function initI18n(preferred?: string | null) {
  if (i18n.isInitialized) return i18n;
  // eslint-disable-next-line import/no-named-as-default-member
  void i18n.use(initReactI18next).init({
    resources,
    lng: preferred && supportedLanguages.includes(preferred) ? preferred : deviceLanguage(),
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  return i18n;
}

export default i18n;
