import { useTranslation } from "react-i18next"
import { setLanguage } from "@/i18n"
import { SUPPORTED_LANGUAGES } from "@/i18n/languages"

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation()
  const current = i18n.resolvedLanguage ?? i18n.language

  return (
    // Soft segmented control: grey track, the active language as a raised chip
    <div
      role="group"
      aria-label={t("language.label")}
      className="flex h-8 items-center gap-0.5 rounded-full bg-muted p-0.5 ring-1 ring-border"
    >
      {SUPPORTED_LANGUAGES.map((lang) => (
        <button
          key={lang.code}
          type="button"
          onClick={() => void setLanguage(lang.code)}
          title={lang.label}
          aria-pressed={current === lang.code}
          className={`h-7 rounded-full px-2.5 text-xs font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none ${
            current === lang.code
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:bg-background/60"
          }`}
        >
          {lang.code.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
