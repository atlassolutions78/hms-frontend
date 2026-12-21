import { useState } from "react"
import { Link } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { Search } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { api, errorText, patientNumber } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { rankLabel } from "@/lib/roster"
import { labTest } from "@/lib/tests"
import { cn } from "@/lib/utils"
import {
  clock,
  minutesAgo,
  placeOf,
  shortName,
  testName,
  useDuration,
  useWorklist,
  type TestOrder,
} from "./diagnostics"
import { LabelDialog } from "./sample-label"

const TABS = ["sample", "testing", "check", "sent"] as const
type Tab = (typeof TABS)[number]

const TAB_OF: Record<string, Tab> = {
  ordered: "sample",
  collected: "testing",
  entered: "check",
  checked: "sent",
}

/** "Friday 18 December", in Kigali. */
function longDay(language: string) {
  return new Intl.DateTimeFormat(language, {
    timeZone: "Africa/Kigali",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date())
}

/** The time an order has been waiting at its current step. */
function waitingSince(o: TestOrder) {
  return o.status === "collected" ? o.collectedAt : o.orderedAt
}

/** Waiting too long: 30 minutes for urgent, an hour for routine. */
function isLate(o: TestOrder) {
  if (o.status !== "ordered" && o.status !== "collected") return false
  return minutesAgo(waitingSince(o)) > (o.urgent ? 30 : 60)
}

/** /laboratory: the lab's list of tests to do. */
export function LabPage() {
  const { t, i18n } = useTranslation()
  usePageTitle(t("diag.lab.title"))
  const list = useWorklist("lab")
  const queryClient = useQueryClient()
  const duration = useDuration()
  const [tab, setTab] = useState<Tab>("sample")
  const [search, setSearch] = useState("")
  const [busy, setBusy] = useState("")
  const [label, setLabel] = useState<TestOrder>()

  const needle = search.trim().toLowerCase()
  const all = (list.data ?? []).filter(
    (o) =>
      !needle ||
      o.patientName.toLowerCase().includes(needle) ||
      patientNumber(o.patientNumber).toLowerCase().includes(needle) ||
      String(o.patientNumber) === needle.replace(/^0+/, "") ||
      (o.sampleNo ?? "").toLowerCase().includes(needle)
  )
  const byTab = (which: Tab) =>
    all
      .filter((o) => TAB_OF[o.status] === which)
      .sort((a, b) =>
        which === "sent"
          ? (b.checkedAt ?? "").localeCompare(a.checkedAt ?? "")
          : Number(b.urgent) - Number(a.urgent) ||
            (waitingSince(a) ?? "").localeCompare(waitingSince(b) ?? "")
      )
  const rows = byTab(tab)

  // The figures count the whole lab, not the search.
  const every = list.data ?? []
  const waiting = every.filter((o) => o.status === "ordered")
  const testing = every.filter((o) => o.status === "collected")
  const toCheck = every.filter((o) => o.status === "entered")
  const sent = every.filter((o) => o.status === "checked")
  const oldest = Math.max(0, ...testing.map((o) => minutesAgo(o.collectedAt)))
  const turnaround = sent
    .filter((o) => o.collectedAt && o.checkedAt)
    .map(
      (o) =>
        (new Date(o.checkedAt!).getTime() -
          new Date(o.collectedAt!).getTime()) /
        60000
    )
  const average = turnaround.length
    ? Math.round(turnaround.reduce((a, b) => a + b, 0) / turnaround.length)
    : undefined

  async function collect(o: TestOrder) {
    setBusy(o.id)
    try {
      const done = await api<TestOrder>(`lab/orders/${o.id}/collect`, {})
      await queryClient.invalidateQueries({ queryKey: ["worklist"] })
      void queryClient.invalidateQueries({ queryKey: ["orders"] })
      toast.success(t("diag.lab.toast.taken", { sample: done.sampleNo }))
      setLabel(done)
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setBusy("")
    }
  }

  function when(o: TestOrder) {
    switch (o.status) {
      case "ordered":
        return t("diag.lab.when.ordered", {
          time: duration(minutesAgo(o.orderedAt)),
        })
      case "collected":
        return o.sentBack
          ? t("diag.lab.when.sentBack", { name: shortName(o.sentBack.by) })
          : t("diag.lab.when.taken", {
              time: clock(o.collectedAt),
              since: duration(minutesAgo(o.collectedAt)),
            })
      case "entered":
        return t("diag.lab.when.entered", {
          name: shortName(o.enteredBy),
          time: clock(o.enteredAt),
        })
      default:
        return t("diag.lab.when.sent", {
          time: clock(o.checkedAt),
          name: shortName(o.checkedBy),
        })
    }
  }

  function sampleOf(o: TestOrder) {
    if (o.sampleNo) return o.sampleNo
    const kinds = [
      ...new Set(o.tests.map((id) => labTest(id)?.sample ?? "blood")),
    ]
    return kinds.map((k) => t(`diag.sample.${k}`)).join(", ")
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
            {t("diag.lab.heading")}
          </h2>
        </div>
        <label className="flex h-11 min-w-[min(300px,100%)] items-center gap-2 rounded-full border bg-card px-4">
          <Search className="size-4 text-muted-foreground" aria-hidden />
          <span className="sr-only">{t("diag.lab.find")}</span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("diag.lab.search")}
            className="flex-1 bg-transparent text-sm outline-none"
          />
        </label>
      </div>

      <section
        aria-label={t("diag.lab.today")}
        className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3"
      >
        <div className="flex flex-col gap-1 rounded-[18px] bg-brand-700 p-4 text-brand-canvas">
          <span className="text-xs text-brand-canvas/75">
            {t("diag.lab.tab.sample")}
          </span>
          <span className="text-[28px] font-semibold text-brand-gold">
            {waiting.length}
          </span>
          <span className="text-xs text-[#f2b8b8]">
            {t("diag.lab.urgentCount", {
              count: waiting.filter((o) => o.urgent).length,
            })}
          </span>
        </div>
        <Figure
          label={t("diag.lab.tab.testing")}
          value={testing.length}
          sub={
            testing.length
              ? t("diag.lab.oldest", { time: duration(oldest) })
              : "—"
          }
        />
        <Figure
          label={t("diag.lab.toCheck")}
          value={toCheck.length}
          sub={t("diag.lab.secondPerson")}
        />
        <Figure
          label={t("diag.lab.sentToday")}
          value={sent.length}
          sub={
            average !== undefined
              ? t("diag.lab.average", { time: duration(average) })
              : "—"
          }
        />
      </section>

      <section className="flex flex-col gap-3.5 rounded-[20px] border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label={t("diag.lab.where")}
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
                  {t(`diag.lab.tab.${id}`)}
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
            {t(tab === "sent" ? "diag.lab.sortSent" : "diag.lab.sort")}
          </span>
        </div>

        {list.isPending && <ProgressBar />}
        {!list.isPending && !rows.length && (
          <p className="border-t px-1 py-4 text-sm text-muted-foreground">
            {t(needle ? "diag.lab.noMatch" : `diag.lab.empty.${tab}`)}
          </p>
        )}

        <div className="flex flex-col">
          {rows.map((o) => (
            <div
              key={o.id}
              className="flex flex-wrap items-center gap-4 border-t border-border/60 px-1 py-3.5"
            >
              <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">
                    {[rankLabel(o.rank), o.patientName]
                      .filter(Boolean)
                      .join(" ")}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {patientNumber(o.patientNumber)}
                  </span>
                  {o.urgent && (
                    <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive">
                      {t("diag.urgent")}
                    </span>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {[
                    placeOf(o, t("diag.opd"), (n) =>
                      t("care.admit.bedN", { n })
                    ),
                    o.orderedByName,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              <div className="flex min-w-0 flex-[2_1_300px] flex-wrap gap-1.5">
                {o.tests.map((id, i) => (
                  <span
                    key={id}
                    className="rounded-full bg-muted px-2.5 py-1 text-xs text-brand-800"
                  >
                    {testName(t, id, o.names[i])}
                  </span>
                ))}
              </div>
              <div className="flex flex-[0_0_170px] flex-col gap-0.5">
                <span className="text-[13px]">{sampleOf(o)}</span>
                <span
                  className={cn(
                    "text-xs",
                    isLate(o) || o.sentBack
                      ? "font-semibold text-destructive"
                      : "text-muted-foreground"
                  )}
                >
                  {when(o)}
                </span>
              </div>
              {o.status === "ordered" ? (
                <Button
                  className="rounded-full"
                  disabled={busy === o.id}
                  onClick={() => void collect(o)}
                >
                  {t("diag.lab.action.sample")}
                </Button>
              ) : (
                <Button
                  className="rounded-full"
                  variant={o.status === "checked" ? "outline" : "default"}
                  nativeButton={false}
                  render={<Link to={`/laboratory/${o.id}`} />}
                >
                  {t(`diag.lab.action.${TAB_OF[o.status]}`)}
                </Button>
              )}
            </div>
          ))}
        </div>
      </section>

      {label && (
        <LabelDialog order={label} onClose={() => setLabel(undefined)} />
      )}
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
