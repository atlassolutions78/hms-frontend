import type { LucideIcon } from "lucide-react"
import { Construction } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Badge } from "@/components/ui/badge"
import { usePageTitle } from "@/lib/page-title"

/** A module's page before its screens exist: its name in the top bar and
 *  a card saying what's coming, so the navigation can be walked through. */
export function PlaceholderPage({
  title,
  icon: Icon = Construction,
  phase2,
}: {
  title: string
  icon?: LucideIcon
  phase2?: boolean
}) {
  const { t } = useTranslation()
  const page = t(title)
  usePageTitle(page)

  return (
    <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed bg-card p-10">
      <div className="flex max-w-md flex-col items-center gap-3 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
          <Icon className="size-7" />
        </span>
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold">
            {t("app.placeholder.title", { page })}
          </h2>
          {phase2 && (
            <Badge variant="secondary">{t("app.placeholder.phase2")}</Badge>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {t("app.placeholder.body")}
        </p>
      </div>
    </div>
  )
}
