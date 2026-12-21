import i18n from "i18next"
import { initReactI18next } from "react-i18next"
import {
  DEFAULT_LANGUAGE,
  isSupportedLanguage,
  type LanguageCode,
  LOCALE_STORAGE_KEY,
  SUPPORTED_LANGUAGES,
} from "./languages"

export {
  DEFAULT_LANGUAGE,
  isSupportedLanguage,
  type LanguageCode,
  LOCALE_STORAGE_KEY,
  normalizeLanguage,
  SUPPORTED_LANGUAGES,
} from "./languages"

// Saved choice first, then the browser's language, then the default
function initialLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY)
    if (isSupportedLanguage(saved)) return saved
  } catch {
    // storage blocked (private mode etc.)
  }
  const browser = navigator.language?.split("-")[0]
  return isSupportedLanguage(browser) ? browser : DEFAULT_LANGUAGE
}

// Translations are flat JSON files with dotted camelCase keys under a single
// `translation` namespace (keySeparator/nsSeparator disabled below), so a key
// like "nav.militaryPersonnel" is looked up verbatim.
//
// Each feature owns a folder (auth, logistics, medical, …) plus a `shared`
// folder for app-wide chrome (nav.*, app.*, common.*, language.*). en.ts and
// fr.ts merge a language's files into one flat object, so call sites don't
// need to know which folder a key lives in. Each language is its own chunk:
// only the one in use is downloaded, and the other the first time someone
// switches to it (see setLanguage). Both hold every key (a test checks).
const bundles: Record<LanguageCode, () => Promise<{ default: object }>> = {
  en: () => import("./en"),
  fr: () => import("./fr"),
}

async function loadLanguage(language: LanguageCode) {
  if (i18n.hasResourceBundle(language, "translation")) return
  const { default: messages } = await bundles[language]()
  i18n.addResourceBundle(language, "translation", messages)
}

/** Switches the app's language, fetching its strings first if needed. */
export async function setLanguage(language: LanguageCode) {
  await loadLanguage(language)
  await i18n.changeLanguage(language)
}

const startLanguage = initialLanguage()

/** Resolves once the starting language's strings are in; main.tsx waits for
 *  it before the first render. */
export const i18nReady = i18n
  .use(initReactI18next)
  .init({
    resources: {},
    lng: startLanguage,
    // Every key exists in both languages, so the starting language needs no
    // fallback loaded beside it.
    fallbackLng: false,
    supportedLngs: SUPPORTED_LANGUAGES.map((language) => language.code),
    // keys in the translation files are flat strings that contain dots
    keySeparator: false,
    nsSeparator: false,
    interpolation: {
      escapeValue: false, // react already escapes
    },
  })
  .then(() => loadLanguage(startLanguage))
  .then(() => setDocumentLanguage(i18n.language))

i18n.on("languageChanged", (language) => {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, language)
  } catch {
    // not saved; the choice still applies for this visit
  }
  setDocumentLanguage(language)
})

/** <html lang> follows the language — where there's a page: tests that
 *  load the translations run without one. */
function setDocumentLanguage(language: string) {
  if (typeof document !== "undefined") document.documentElement.lang = language
}

export default i18n
