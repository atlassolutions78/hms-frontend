import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { BrandLogo } from "@/components/brand-mark"
import { LanguageSwitcher } from "@/components/language-switcher"
import { Toaster } from "@/components/ui/sonner"

/** The frame of the pages before signing in: the system's name on the
 *  brand panel on the left, the language switch and the page's own form
 *  on the right. Same layout as mms-frontend; the photo slideshow can come
 *  back once HMS has photos of its own. */
export function AuthShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation()

  return (
    <div className="flex min-h-svh flex-col lg:flex-row">
      <div className="relative hidden w-1/2 flex-col overflow-hidden bg-primary p-10 text-primary-foreground lg:flex">
        {/* No photos yet: a soft brand gradient with a faint grid. */}
        <div className="absolute inset-0 bg-gradient-to-br from-brand-700 via-primary to-brand-950" />
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(currentColor 1px, transparent 1px), linear-gradient(90deg, currentColor 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />

        <div className="relative z-10 flex items-center gap-4">
          <BrandLogo className="size-16" />
          <div>
            <div className="text-2xl font-bold tracking-wide">
              {t("app.name")}
            </div>
            <div className="text-sm font-semibold tracking-widest text-brand-gold">
              {t("auth.tagline")}
            </div>
          </div>
        </div>

        <div className="relative z-10 mt-auto max-w-md">
          <p className="text-lg leading-relaxed text-primary-foreground/90">
            {t("auth.pitch")}
          </p>
        </div>
      </div>

      <div className="relative flex flex-1 items-center justify-center bg-background p-6 md:p-10">
        <div className="absolute top-6 right-6">
          <LanguageSwitcher />
        </div>
        <div className="w-full max-w-sm">{children}</div>
      </div>
      <Toaster />
    </div>
  )
}
