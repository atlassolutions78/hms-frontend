import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Check } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { api, errorText, patientNumber } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import {
  clock,
  minutesAgo,
  placeOf,
  testName,
  useDuration,
  useWorklist,
  type TestOrder,
} from "./diagnostics"

const TABS = ["waiting", "report", "done"] as const
type Tab = (typeof TABS)[number]

const TAB_OF: Record<string, Tab> = {
  ordered: "waiting",
  arrived: "waiting",
  imaged: "report",
  reported: "done",
}

function longDay(language: string) {
  return new Intl.DateTimeFormat(language, {
    timeZone: "Africa/Kigali",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date())
}

/** Waiting too long: 30 minutes for urgent, an hour for routine; a
 *  report waiting more than 45 minutes. */
function isLate(o: TestOrder) {
  if (o.status === "imaged") return minutesAgo(o.imagedAt) > 45
  if (o.status === "ordered" || o.status === "arrived")
    return minutesAgo(o.orderedAt) > (o.urgent ? 30 : 60)
  return false
}

/** /radiology: today's X-rays, ultrasounds and CT scans. */
export function RadiologyPage() {
  const { t, i18n } = useTranslation()
  usePageTitle(t("diag.radiology"))
  const list = useWorklist("radiology")
  const duration = useDuration()
  const [tab, setTab] = useState<Tab>("waiting")
  const [pick, setPick] = useState<Partial<Record<Tab, string>>>({})

  const byTab = (which: Tab) =>
    (list.data ?? [])
      .filter((o) => TAB_OF[o.status] === which)
      .sort((a, b) =>
        which === "done"
          ? (b.reportedAt ?? "").localeCompare(a.reportedAt ?? "")
          : Number(b.urgent) - Number(a.urgent) ||
            (which === "report"
              ? (a.imagedAt ?? "").localeCompare(b.imagedAt ?? "")
              : a.orderedAt.localeCompare(b.orderedAt))
      )
  const rows = byTab(tab)
  const selected = rows.find((o) => o.id === pick[tab]) ?? rows[0]

  function when(o: TestOrder) {
    if (o.status === "ordered" || o.status === "arrived")
      return t(
        o.status === "arrived" ? "diag.rad.when.here" : "diag.rad.when.notHere",
        {
          time: duration(minutesAgo(o.orderedAt)),
        }
      )
    if (o.status === "imaged")
      return t("diag.rad.when.imaged", {
        time: clock(o.imagedAt),
        since: duration(minutesAgo(o.imagedAt)),
      })
    return t("diag.rad.when.reported", { time: clock(o.reportedAt) })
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
            {t("diag.rad.heading")}
          </h2>
        </div>
        <div
          role="tablist"
          aria-label={t("diag.rad.where")}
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
                {t(`diag.rad.tab.${id}`)}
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
      </div>

      {list.isPending && <ProgressBar />}

      {!list.isPending && !rows.length && (
        <p className="rounded-[20px] border bg-card p-5 text-sm text-muted-foreground">
          {t(`diag.rad.empty.${tab}`)}
        </p>
      )}

      {selected && (
        <div className="flex flex-wrap items-start gap-5">
          <section
            aria-label={t("diag.rad.exams")}
            className="flex max-w-[440px] flex-[1_1_340px] flex-col gap-1 rounded-[20px] border bg-card p-2"
          >
            {rows.map((o) => {
              const on = o.id === selected.id
              return (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPick((p) => ({ ...p, [tab]: o.id }))}
                  className={cn(
                    "flex w-full flex-col gap-0.5 rounded-[14px] border px-3.5 py-3 text-left",
                    on
                      ? "border-primary bg-brand-50"
                      : "border-transparent hover:bg-muted/50"
                  )}
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="text-sm font-semibold">
                      {testName(t, o.tests[0], o.names[0])}
                    </span>
                    {o.urgent && <UrgentChip />}
                  </span>
                  <span className="text-[13px]">
                    {[rankLabel(o.rank), o.patientName]
                      .filter(Boolean)
                      .join(" ")}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {fromOf(t, o)}
                  </span>
                  <span
                    className={cn(
                      "text-xs",
                      isLate(o)
                        ? "font-semibold text-destructive"
                        : "text-muted-foreground"
                    )}
                  >
                    {when(o)}
                  </span>
                </button>
              )
            })}
          </section>

          <ExamPanel
            key={`${selected.id}:${selected.status}`}
            order={selected}
            onImaged={() => {
              setPick((p) => ({ ...p, report: selected.id }))
              setTab("report")
            }}
          />
        </div>
      )}
    </div>
  )
}

type T = ReturnType<typeof useTranslation>["t"]

const fromOf = (t: T, o: TestOrder) =>
  [
    placeOf(o, t("diag.opd"), (n) => t("care.admit.bedN", { n })),
    o.orderedByName,
  ]
    .filter(Boolean)
    .join(" · ")

function UrgentChip({ big }: { big?: boolean }) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        "rounded-full bg-destructive/10 font-semibold text-destructive",
        big ? "px-3 py-1 text-xs" : "px-2 py-0.5 text-[11px]"
      )}
    >
      {t("diag.urgent")}
    </span>
  )
}

function ExamPanel({
  order: o,
  onImaged,
}: {
  order: TestOrder
  onImaged: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [asked, setAsked] = useState(Boolean(o.pregnancyAsked))
  const [findings, setFindings] = useState(o.findings ?? "")
  const [conclusion, setConclusion] = useState(o.conclusion ?? "")
  const [urgentFinding, setUrgentFinding] = useState(Boolean(o.urgentFinding))
  const [correcting, setCorrecting] = useState(false)
  const [correction, setCorrection] = useState("")

  const here = o.status !== "ordered"
  const reached =
    (
      { ordered: 1, arrived: 2, imaged: 3, reported: 4 } as Record<
        string,
        number
      >
    )[o.status] ?? 1
  const steps = [
    { label: t("diag.rad.step.ordered"), time: o.orderedAt },
    { label: t("diag.rad.step.here"), time: o.arrivedAt },
    { label: t("diag.rad.step.imaged"), time: o.imagedAt },
    { label: t("diag.rad.step.reported"), time: o.reportedAt },
  ]

  async function act(action: string, body: object, done?: string) {
    setError("")
    setBusy(true)
    try {
      await api(`radiology/orders/${o.id}/${action}`, body)
      void queryClient.invalidateQueries({ queryKey: ["worklist"] })
      void queryClient.invalidateQueries({ queryKey: ["orders"] })
      void queryClient.invalidateQueries({ queryKey: ["alerts"] })
      void queryClient.invalidateQueries({ queryKey: ["notifications"] })
      if (done) toast.success(done)
      return true
    } catch (cause) {
      setError(errorText(cause))
      return false
    } finally {
      setBusy(false)
    }
  }

  const who = [o.sex && t(o.woman ? "diag.sex.woman" : "diag.sex.man"), o.age]
    .filter((x) => x !== undefined && x !== "")
    .join(", ")

  return (
    <section
      aria-label={t("diag.rad.selected")}
      className="flex min-w-0 flex-[999_1_460px] flex-col gap-4 rounded-[20px] border bg-card p-[22px]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-xl font-semibold">
            {testName(t, o.tests[0], o.names[0])}
          </h3>
          <span className="text-[13px] text-muted-foreground">
            {[
              [rankLabel(o.rank), o.patientName].filter(Boolean).join(" "),
              patientNumber(o.patientNumber),
              who,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        {o.urgent && <UrgentChip big />}
      </div>

      <ol aria-label={t("diag.rad.steps")} className="grid grid-cols-4 gap-1.5">
        {steps.map((s, i) => (
          <li key={s.label} className="flex flex-col gap-1.5">
            <span
              className={cn(
                "h-1.5 rounded-full",
                i < reached ? "bg-primary" : "bg-muted"
              )}
            />
            <span
              className={cn(
                "text-xs",
                i < reached ? "font-semibold" : "text-muted-foreground"
              )}
            >
              {s.label}
            </span>
            <span className="text-[11px] text-muted-foreground">
              {i < reached ? clock(s.time) : ""}
            </span>
          </li>
        ))}
      </ol>

      <dl className="grid grid-cols-[150px_1fr] gap-x-3.5 gap-y-2 rounded-[14px] bg-brand-canvas p-3.5 text-[13px] max-sm:grid-cols-1">
        <dt className="text-muted-foreground">{t("diag.results.askedBy")}</dt>
        <dd>{fromOf(t, o)}</dd>
        <dt className="text-muted-foreground">{t("diag.rad.why")}</dt>
        <dd>{o.note || "—"}</dd>
      </dl>

      {(o.status === "ordered" || o.status === "arrived") && (
        <div className="flex flex-col gap-3">
          {o.askPregnancy && (
            <label className="flex items-start gap-2.5 rounded-xl border border-[#e6dcb8] bg-[#fbf8ee] px-3.5 py-3 text-[13px]">
              <input
                type="checkbox"
                checked={asked}
                onChange={(e) => setAsked(e.target.checked)}
                className="mt-px size-[18px] accent-primary"
              />
              <span>
                <span className="font-semibold">{t("diag.rad.pregnancy")}</span>{" "}
                {t("diag.rad.pregnancyHint")}
              </span>
            </label>
          )}
          <div className="flex flex-wrap gap-2.5">
            <Button
              size="lg"
              variant="outline"
              className={cn(
                "rounded-full",
                here && "border-brand-200 bg-muted text-brand-800"
              )}
              disabled={busy || here}
              onClick={() => void act("arrived", {})}
            >
              {here && <Check />}
              {t("diag.rad.here")}
            </Button>
            <Button
              size="lg"
              className="rounded-full"
              disabled={busy || (o.askPregnancy && !asked)}
              onClick={() =>
                void act(
                  "imaged",
                  { pregnancyAsked: asked },
                  t("diag.rad.toast.imaged", {
                    exam: testName(t, o.tests[0], o.names[0]),
                  })
                ).then((ok) => ok && onImaged())
              }
            >
              {t("diag.rad.imaged")}
            </Button>
          </div>
          <span className="text-xs text-muted-foreground">
            {t("diag.rad.imagedHint")}
          </span>
        </div>
      )}

      {o.status === "imaged" && (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            {t("diag.rad.findings")}
            <Textarea
              rows={4}
              value={findings}
              onChange={(e) => setFindings(e.target.value)}
              placeholder={t("diag.rad.findingsPlaceholder")}
              className="border-input bg-card text-sm text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            {t("diag.rad.conclusion")}
            <Textarea
              rows={2}
              value={conclusion}
              onChange={(e) => setConclusion(e.target.value)}
              placeholder={t("diag.rad.conclusionPlaceholder")}
              className="border-input bg-card text-sm font-semibold text-foreground"
            />
          </label>
          <label
            className={cn(
              "flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13px]",
              urgentFinding &&
                "border-destructive bg-destructive/10 text-[#7f1d1d]"
            )}
          >
            <input
              type="checkbox"
              checked={urgentFinding}
              onChange={(e) => setUrgentFinding(e.target.checked)}
              className="mt-px size-[18px] accent-destructive"
            />
            <span>
              <span className="font-semibold">
                {t("diag.rad.urgentFinding")}
              </span>{" "}
              {t("diag.rad.urgentFindingHint")}
            </span>
          </label>
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="flex flex-wrap justify-end gap-2.5">
            <Button
              size="lg"
              variant="outline"
              className="rounded-full"
              disabled={busy}
              onClick={() =>
                void act(
                  "report",
                  { findings, conclusion, urgentFinding, send: false },
                  t("diag.results.toast.saved")
                )
              }
            >
              {t("diag.results.save")}
            </Button>
            <Button
              size="lg"
              className="rounded-full"
              disabled={busy}
              onClick={() => {
                if (!conclusion.trim()) {
                  setError(t("diag.rad.needConclusion"))
                  return
                }
                void act(
                  "report",
                  { findings, conclusion, urgentFinding, send: true },
                  t("diag.rad.toast.sent", { doctor: o.orderedByName })
                )
              }}
            >
              {t("diag.rad.send", { doctor: o.orderedByName })}
            </Button>
          </div>
        </div>
      )}

      {o.status === "reported" && (
        <div className="flex flex-col gap-2.5 text-sm">
          {o.findings && (
            <p>
              <span className="text-muted-foreground">
                {t("diag.rad.seen")}{" "}
              </span>
              {o.findings}
            </p>
          )}
          <p
            className={cn(
              "font-semibold",
              o.urgentFinding && "text-destructive"
            )}
          >
            {o.conclusion}
          </p>
          {(o.corrections ?? []).map((c) => (
            <p key={c.at} className="rounded-xl bg-muted/60 px-3 py-2">
              <span className="text-muted-foreground">
                {t("diag.report.correctionBy", {
                  name: c.by,
                  time: clock(c.at),
                })}{" "}
              </span>
              {c.text}
            </p>
          ))}
          <span className="text-xs text-muted-foreground">
            {t("diag.rad.sentNote", {
              doctor: o.orderedByName,
              time: clock(o.reportedAt),
            })}
          </span>
          {correcting ? (
            <div className="flex flex-col gap-2">
              <Textarea
                autoFocus
                rows={2}
                value={correction}
                onChange={(e) => setCorrection(e.target.value)}
                placeholder={t("diag.rad.correctionPlaceholder")}
                aria-label={t("diag.rad.correct")}
              />
              {error && <ErrorNote>{error}</ErrorNote>}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  className="rounded-full"
                  onClick={() => setCorrecting(false)}
                >
                  {t("diag.cancel")}
                </Button>
                <Button
                  className="rounded-full"
                  disabled={busy || !correction.trim()}
                  onClick={() =>
                    void act(
                      "correction",
                      { text: correction },
                      t("diag.rad.toast.corrected", { doctor: o.orderedByName })
                    ).then((ok) => {
                      if (!ok) return
                      setCorrecting(false)
                      setCorrection("")
                    })
                  }
                >
                  {t("diag.rad.correctSend")}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="outline"
              className="self-start rounded-full"
              onClick={() => setCorrecting(true)}
            >
              {t("diag.rad.correct")}
            </Button>
          )}
        </div>
      )}

      {error && o.status !== "imaged" && o.status !== "reported" && (
        <ErrorNote>{error}</ErrorNote>
      )}
    </section>
  )
}
