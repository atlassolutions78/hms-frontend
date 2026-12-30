import { Link, Navigate } from "react-router"
import { ChevronRight } from "lucide-react"
import { useTranslation } from "react-i18next"
import { ErrorNote } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { cn } from "@/lib/utils"
import { useMyStores } from "@/pages/stores/stores"
import { useEquipmentGroups, useMyEquipment } from "./equipment"

/** /equipment: the equipment groups this person manages, and how many
 *  items in each need attention. A manager of one group goes straight to
 *  it. */
export function EquipmentPage() {
  const { t } = useTranslation()
  usePageTitle(t("nav.equipment"))
  const mine = useMyEquipment()
  const groups = useEquipmentGroups()
  const stores = useMyStores()

  if (mine.length === 1)
    return <Navigate to={`/equipment/${mine[0]}`} replace />
  // Someone who only runs stores has no equipment to show.
  if (!mine.length && stores.length) return <Navigate to="/stores" replace />
  if (groups.error) return <ErrorNote>{errorText(groups.error)}</ErrorNote>

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm text-muted-foreground">
          {t("equip.intro")}
        </span>
        <h2 className="text-2xl font-semibold tracking-tight">
          {t("equip.heading")}
        </h2>
      </div>
      {groups.isPending && <ProgressBar />}
      {!groups.isPending && !groups.data?.length && (
        <p className="text-sm text-muted-foreground">{t("equip.none")}</p>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(groups.data ?? []).map((g) => (
          <Link
            key={g.id}
            to={`/equipment/${g.id}`}
            className="group flex flex-col gap-4 rounded-[20px] border bg-card p-5 transition-colors hover:border-brand-100 hover:bg-muted/40"
          >
            <div className="flex flex-1 items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h3 className="text-[17px] font-semibold">
                  {t(`equip.group.${g.id}`)}
                </h3>
                <span className="text-xs text-muted-foreground">
                  {t(`equip.what.${g.id}`)}
                </span>
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </div>
            <dl className="grid grid-cols-3 gap-2 text-sm">
              <Figure label={t("equip.total")} value={g.total} />
              <Figure label={t("equip.condition.repair")} value={g.repair} />
              <Figure
                label={t("equip.condition.out")}
                value={g.out}
                alert={g.out > 0}
              />
            </dl>
          </Link>
        ))}
      </div>
    </div>
  )
}

function Figure({
  label,
  value,
  alert,
}: {
  label: string
  value: number
  alert?: boolean
}) {
  return (
    <div className="flex flex-col justify-between gap-0.5 rounded-2xl bg-muted/50 px-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "text-lg font-semibold tabular-nums",
          alert && "text-destructive"
        )}
      >
        {value}
      </dd>
    </div>
  )
}
