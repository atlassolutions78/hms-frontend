import { Link } from "react-router"
import { BedDouble, ChevronRight } from "lucide-react"
import { useTranslation } from "react-i18next"
import { useWards } from "@/pages/care/care"
import { ICU_WARD, type DepartmentToday } from "./departments"
import { unitLabel } from "@/lib/departments"

/** The five departments and the ICU, one card each. A department card
 *  opens its services; the ICU card opens its beds. */
export function DepartmentCards({
  list,
  canOpenWards,
  linked = true,
}: {
  list: DepartmentToday[]
  canOpenWards: boolean
  /** Whether a department card opens its page. */
  linked?: boolean
}) {
  const { t } = useTranslation()
  const wards = useWards()
  const icu = wards.data?.find((w) => w.id === ICU_WARD)
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3">
      {list.map((d) => {
        const body = (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-col">
                <span className="font-semibold">{unitLabel(d.name)}</span>
                <span className="text-xs text-muted-foreground">
                  {t("dept.servicesN", { count: d.services.length })}
                </span>
              </div>
              <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs font-bold">
                {d.code}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <Stat label={t("dept.waiting")} value={d.waiting} />
              <Stat label={t("dept.withDoctor")} value={d.withDoctor} />
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {d.doctors.length
                  ? t("dept.onDuty", {
                      onDuty: d.onDuty.length,
                      count: d.doctors.length,
                    })
                  : t("dept.noDoctors")}
              </span>
              {linked && (
                <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              )}
            </div>
          </>
        )
        const style =
          "group flex flex-col gap-3 rounded-[18px] border bg-card p-4 transition-colors"
        return linked ? (
          <Link
            key={d.code}
            to={`/departments/${d.code}`}
            className={`${style} hover:border-primary`}
          >
            {body}
          </Link>
        ) : (
          <div key={d.code} className={style}>
            {body}
          </div>
        )
      })}
      {icu && (
        <IcuCard
          name={unitLabel(icu.name)}
          used={icu.taken.length}
          total={icu.beds}
          free={icu.free}
          link={canOpenWards}
        />
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col rounded-xl bg-muted/60 px-3 py-2">
      <span className="text-xl font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

function IcuCard({
  name,
  used,
  total,
  free,
  link,
}: {
  name: string
  used: number
  total: number
  free: number
  link: boolean
}) {
  const { t } = useTranslation()
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <span className="font-semibold">{name}</span>
          <span className="text-xs text-muted-foreground">
            {t("dept.icuHint")}
          </span>
        </div>
        <BedDouble className="size-5 text-muted-foreground" />
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <Stat label={t("dept.bedsUsed", { total })} value={used} />
        <Stat label={t("dept.bedsFree")} value={free} />
      </div>
      <span className="text-xs text-muted-foreground">{t("dept.icuWard")}</span>
    </>
  )
  const style =
    "group flex flex-col gap-3 rounded-[18px] border bg-card p-4 transition-colors"
  return link ? (
    <Link
      to={`/ipd/wards?ward=${ICU_WARD}`}
      className={`${style} hover:border-primary`}
    >
      {body}
    </Link>
  ) : (
    <div className={style}>{body}</div>
  )
}
