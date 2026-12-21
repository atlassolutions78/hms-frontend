/**
 * The supported-language table and its helpers, with NO side effects.
 *
 * Kept apart from `./index` (which boots i18next and loads every translation
 * file) so anything that only needs the language codes can import them cheaply.
 * `./index` re-exports everything here.
 */

export const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
] as const

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number]["code"]

export const DEFAULT_LANGUAGE: LanguageCode = "en"

export const LOCALE_STORAGE_KEY = "hms-language"

export function isSupportedLanguage(
  value: string | null | undefined
): value is LanguageCode {
  return SUPPORTED_LANGUAGES.some((language) => language.code === value)
}

export function normalizeLanguage(
  value: string | null | undefined
): LanguageCode {
  return isSupportedLanguage(value) ? value : DEFAULT_LANGUAGE
}
