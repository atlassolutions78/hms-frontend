import { Link, Navigate } from "react-router"
import { ChevronRight } from "lucide-react"
import { useTranslation } from "react-i18next"
import { ErrorNote } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { cn } from "@/lib/utils"
import { minutesAgo, useDuration } from "@/pages/diagnostics/diagnostics"
import { useMyEquipment } from "@/pages/equipment/equipment"
import { useMyStores, useStores } from "./stores"

/** A ward waiting over an hour shows in red. */
const LATE_REQUEST = 60

/** /stores: the stores this person runs, and what needs each one. A
 *  manager of a single store goes straight to it. */
export function StoresPage() {
  const { t } = useTranslation()
  usePageTitle(t("nav.stores"))
  const mine = useMyStores()
  const stores = useStores()
  const duration = useDuration()

  const equipment = useMyEquipment()
  if (mine.length === 1) return <Navigate to={`/stores/${mine[0]}`} replace />
  // Someone who only looks after equipment has no store to show.
  if (!mine.length && equipment.length)
    return <Navigate to="/equipment" replace />
  if (stores.error) return <ErrorNote>{errorText(stores.error)}</ErrorNote>

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm text-muted-foreground">
          {t("stores.intro")}
        </span>
        <h2 className="text-2xl font-semibold tracking-tight">
          {t("stores.heading")}
        </h2>
      </div>
      {stores.isPending && <ProgressBar />}
      {!stores.isPending && !stores.data?.length && (
        <p className="text-sm text-muted-foreground">{t("stores.none")}</p>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(stores.data ?? []).map((s) => {
          const late = !!s.oldest && minutesAgo(s.oldest) > LATE_REQUEST
          return (
            <Link
              key={s.id}
              to={`/stores/${s.id}`}
              className="group flex flex-col gap-4 rounded-[20px] border bg-card p-5 transition-colors hover:border-brand-100 hover:bg-muted/40"
            >
              <div className="flex flex-1 items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h3 className="text-[17px] font-semibold">
                    {t(`stores.name.${s.id}`)}
                  </h3>
                  <span className="text-xs text-muted-foreground">
                    {t(`stores.what.${s.id}`)}
                  </span>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </div>
              <dl className="grid grid-cols-3 gap-2 text-sm">
                <Tile label={t("stores.total")} value={s.items} />
                <Tile label={t("stores.low")} value={s.low} />
                <Tile label={t("stores.out")} value={s.out} alarm />
              </dl>
              <span className="text-xs text-muted-foreground">
                {s.oldest ? (
                  <>
                    {t("stores.pending", { count: s.waiting })}
                    {" · "}
                    <span
                      className={cn(late && "font-semibold text-destructive")}
                    >
                      {t("stores.oldest", {
                        time: duration(minutesAgo(s.oldest)),
                      })}
                    </span>
                  </>
                ) : (
                  t("stores.allAnswered")
                )}
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

/** One figure on a store card; its number sits on the tile's bottom line. */
function Tile({
  label,
  value,
  alarm,
}: {
  label: string
  value: number
  alarm?: boolean
}) {
  return (
    <div className="flex flex-col justify-between gap-0.5 rounded-2xl bg-muted/50 px-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "text-lg font-semibold tabular-nums",
          alarm && value > 0 && "text-destructive"
        )}
      >
        {value}
      </dd>
    </div>
  )
}
