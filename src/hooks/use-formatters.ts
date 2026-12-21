import type { Locale } from "date-fns"
import { fr } from "date-fns/locale"
import { useTranslation } from "react-i18next"

/** date-fns' locale for the language — none for English, which keeps
 *  date-fns' and the calendar's own defaults. (As in mms-frontend.) */
const DATE_LOCALES: Record<string, Locale> = { fr }

/** The date-fns locale for the language the user picked, for format() and
 *  the calendar. */
export function useDateLocale(): Locale | undefined {
  const { i18n } = useTranslation()
  return DATE_LOCALES[i18n.language]
}
