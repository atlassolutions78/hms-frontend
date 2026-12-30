import { useState } from "react"
import { byRoute, routeOf } from "@/lib/medicines"
import { Link } from "react-router"
import { Info, Search } from "lucide-react"
import { useTranslation } from "react-i18next"
import { ErrorNote } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { errorText, patientNumber } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import {
  clock,
  minutesAgo,
  shortName,
  useDuration,
} from "@/pages/diagnostics/diagnostics"
import {
  LATE_MINUTES,
  doctorShort,
  usePrescriptions,
  type Rx,
} from "./pharmacy"
import { unitLabel } from "@/lib/departments"

const TABS = ["waiting", "ready", "given"] as const
type Tab = (typeof TABS)[number]

/** "Friday 18 December", in Kigali. */
function longDay(language: string) {
  return new Intl.DateTimeFormat(language, {
    timeZone: "Africa/Kigali",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date())
}

/** A line the pharmacy can't give: not on the list, or none on the shelf. */
const missing = (l: Rx["lines"][number]) =>
  l.outcome ? l.outcome === "out" : !l.medicineId || l.onHand === 0

/** Waiting at its current step: to be prepared, or to be collected. */
function isLate(rx: Rx) {
  if (rx.status === "waiting") return minutesAgo(rx.sentAt) > LATE_MINUTES
  if (rx.status === "ready" && rx.source !== "ward")
    return minutesAgo(rx.readyAt) > LATE_MINUTES
  return false
}

/** /pharmacy/dispensing: the prescriptions to prepare and hand over. */
export function DispensingPage() {
  const { t, i18n } = useTranslation()
  usePageTitle(t("pharm.dispensing.title"))
  const list = usePrescriptions()
  const duration = useDuration()
  const [tab, setTab] = useState<Tab>("waiting")
  const [search, setSearch] = useState("")

  const needle = search.trim().toLowerCase()
  const every = list.data ?? []
  const matching = every.filter(
    (rx) =>
      !needle ||
      rx.patientName.toLowerCase().includes(needle) ||
      patientNumber(rx.patientNumber).toLowerCase().includes(needle) ||
      String(rx.patientNumber) === needle.replace(/^0+/, "")
  )
  const byTab = (which: Tab) =>
    matching
      .filter((rx) => rx.status === which)
      .sort((a, b) =>
        which === "given"
          ? (b.givenAt ?? "").localeCompare(a.givenAt ?? "")
          : which === "ready"
            ? (a.readyAt ?? "").localeCompare(b.readyAt ?? "")
            : a.sentAt.localeCompare(b.sentAt)
      )
  const rows = byTab(tab)

  // The figures count the whole pharmacy, not the search.
  const waiting = every.filter((rx) => rx.status === "waiting")
  const ready = every.filter((rx) => rx.status === "ready")
  const given = every.filter((rx) => rx.status === "given")
  const times = given.map(
    (rx) =>
      (new Date(rx.givenAt!).getTime() - new Date(rx.sentAt).getTime()) / 60000
  )
  const average = times.length
    ? Math.round(times.reduce((a, b) => a + b, 0) / times.length)
    : undefined
  const outside = given.filter(
    (rx) => rx.source !== "ward" && rx.lines.some((l) => l.outcome === "out")
  ).length

  function from(rx: Rx) {
    const doctor = doctorShort(rx.doctorName)
    if (rx.source === "opd")
      return [t("pharm.ticket", { ticket: rx.ticket }), doctor]
        .filter(Boolean)
        .join(" · ")
    return [
      unitLabel(rx.wardName),
      rx.bed && t("care.admit.bedN", { n: rx.bed }),
      doctor,
    ]
      .filter(Boolean)
      .join(" · ")
  }

  function count(rx: Rx) {
    const out = rx.lines.filter(missing).length
    const bought = rx.status === "given" && rx.source !== "ward"
    return [
      t("pharm.medicines", { count: rx.lines.length }),
      rx.source === "ward" && t("pharm.days", { count: 3 }),
      out > 0 &&
        t(bought ? "pharm.boughtOutside" : "pharm.notInStockN", {
          count: out,
        }),
      !!rx.outside?.length &&
        t("pharm.toBuyOutside", { count: rx.outside.length }),
    ]
      .filter(Boolean)
      .join(" · ")
  }

  function when(rx: Rx) {
    if (rx.status === "waiting")
      return t("pharm.when.sent", {
        time: clock(rx.sentAt),
        since: duration(minutesAgo(rx.sentAt)),
      })
    if (rx.status === "ready")
      return rx.source === "ward"
        ? t("pharm.when.readyWard", { time: clock(rx.readyAt) })
        : t("pharm.when.ready", {
            time: clock(rx.readyAt),
            since: duration(minutesAgo(rx.readyAt)),
          })
    return rx.source === "ward"
      ? t("pharm.when.sentWard", { time: clock(rx.givenAt) })
      : t("pharm.when.given", {
          time: clock(rx.givenAt),
          name: shortName(rx.givenBy),
        })
  }

  if (list.error) return <ErrorNote>{errorText(list.error)}</ErrorNote>

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {longDay(i18n.language)}
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">
            {t("pharm.dispensing.heading")}
          </h2>
        </div>
        <label className="flex h-11 min-w-[min(300px,100%)] items-center gap-2 rounded-full border bg-card px-4">
          <Search className="size-4 text-muted-foreground" aria-hidden />
          <span className="sr-only">{t("pharm.dispensing.find")}</span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("pharm.dispensing.search")}
            className="flex-1 bg-transparent text-sm outline-none"
          />
        </label>
      </div>

      <section
        aria-label={t("pharm.dispensing.today")}
        className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3"
      >
        <div className="flex flex-col gap-1 rounded-[18px] bg-brand-700 p-4 text-brand-canvas">
          <span className="text-xs text-brand-canvas/75">
            {t("pharm.tab.waiting")}
          </span>
          <span className="text-[28px] font-semibold text-brand-gold">
            {waiting.length}
          </span>
          <span className="text-xs text-[#f2b8b8]">
            {t("pharm.dispensing.overLate", {
              count: waiting.filter(isLate).length,
              minutes: LATE_MINUTES,
            })}
          </span>
        </div>
        <Figure
          label={t("pharm.tab.ready")}
          value={ready.length}
          sub={t("pharm.dispensing.called")}
        />
        <Figure
          label={t("pharm.tab.given")}
          value={given.length}
          sub={
            average !== undefined
              ? t("pharm.dispensing.average", { time: duration(average) })
              : "—"
          }
        />
        <Figure
          label={t("pharm.dispensing.notInStock")}
          value={outside}
          sub={t("pharm.dispensing.sentOutside")}
        />
      </section>

      <section className="flex flex-col gap-3.5 rounded-[20px] border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label={t("pharm.dispensing.where")}
            className="flex flex-wrap gap-1.5"
          >
            {TABS.map((id) => {
              const on = id === tab
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(id)}
                  className={cn(
                    "inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-[13px]",
                    on
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card"
                  )}
                >
                  {t(`pharm.tab.${id}`)}
                  <span
                    className={cn(
                      "rounded-full px-2 py-px text-[11px]",
                      on ? "bg-white/15" : "bg-muted text-brand-800"
                    )}
                  >
                    {byTab(id).length}
                  </span>
                </button>
              )
            })}
          </div>
          <span className="text-xs text-muted-foreground">
            {t(tab === "given" ? "pharm.sortNewest" : "pharm.sortOldest")}
          </span>
        </div>

        {list.isPending && <ProgressBar />}
        {!list.isPending && !rows.length && (
          <p className="border-t px-1 py-4 text-sm text-muted-foreground">
            {t(needle ? "pharm.noMatch" : `pharm.empty.${tab}`)}
          </p>
        )}

        <div className="flex flex-col">
          {rows.map((rx) => {
            const wardDone = rx.source === "ward" && rx.status === "given"
            const who = [rankLabel(rx.rank), rx.patientName]
              .filter(Boolean)
              .join(" ")
            return (
              <div
                key={rx.id}
                className="flex flex-wrap items-center gap-4 border-t border-border/60 px-1 py-3.5"
              >
                <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">
                      {wardDone ? unitLabel(rx.wardName) : who}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {wardDone
                        ? t("care.admit.bedN", { n: rx.bed })
                        : patientNumber(rx.patientNumber)}
                    </span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-brand-800">
                      {t(`pharm.kind.${rx.source}`)}
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {wardDone
                      ? [rx.patientName, doctorShort(rx.doctorName)].join(" · ")
                      : from(rx)}
                  </span>
                </div>
                <div className="flex min-w-0 flex-[2_1_300px] flex-wrap gap-1.5">
                  {byRoute(rx.lines, (l) => l.form)
                    .flatMap(({ items }) => items)
                    .map((l) => (
                      <span
                        key={l.id}
                        title={t(`pharm.route.${routeOf(l.form)}`)}
                        className={cn(
                          "rounded-full px-2.5 py-1 text-xs",
                          missing(l)
                            ? "bg-destructive/10 text-destructive"
                            : "bg-muted text-brand-800"
                        )}
                      >
                        {missing(l)
                          ? t("pharm.chipOut", { name: l.medicine })
                          : l.outcome === "swap"
                            ? l.swapName
                            : l.medicine}
                      </span>
                    ))}
                </div>
                <div className="flex flex-[0_0_180px] flex-col gap-0.5">
                  <span className="text-[13px]">{count(rx)}</span>
                  <span
                    className={cn(
                      "text-xs",
                      isLate(rx)
                        ? "font-semibold text-destructive"
                        : "text-muted-foreground"
                    )}
                  >
                    {when(rx)}
                  </span>
                </div>
                <Button
                  className="rounded-full"
                  variant={rx.status === "given" ? "outline" : "default"}
                  nativeButton={false}
                  render={<Link to={`/pharmacy/dispensing/${rx.id}`} />}
                >
                  {t(
                    `pharm.action.${rx.status === "given" ? "view" : rx.status === "ready" ? "handOver" : "prepare"}`
                  )}
                </Button>
              </div>
            )
          })}
        </div>
      </section>

      <div className="flex items-start gap-2.5 px-1 text-[13px] text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{t("pharm.dispensing.arrive")}</span>
      </div>
    </div>
  )
}

function Figure({
  label,
  value,
  sub,
}: {
  label: string
  value: number
  sub: string
}) {
  return (
    <div className="flex flex-col gap-1 rounded-[18px] border bg-card p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-[28px] font-semibold">{value}</span>
      <span className="text-xs text-muted-foreground">{sub}</span>
    </div>
  )
}
