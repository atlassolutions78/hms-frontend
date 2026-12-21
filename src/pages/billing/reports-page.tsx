import { useState } from "react"
import { Link } from "react-router"
import { Download } from "lucide-react"
import { useTranslation } from "react-i18next"
import { ErrorNote } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import { clock } from "@/pages/diagnostics/diagnostics"
import {
  downloadCsv,
  monthName,
  cdf,
  shortDay,
  useReport,
  type Report,
} from "./billing"
import { longDay } from "./bill-text"

const PERIODS = ["today", "week", "month"] as const
type Period = (typeof PERIODS)[number]
const SOURCES = ["ward", "med", "consult", "lab", "img", "svc"] as const

/** "Monday 14 to Friday 18 December". */
function periodText(
  period: Period,
  from: string | undefined,
  language: string
) {
  if (period === "today" || !from) return longDay(language)
  const opts: Intl.DateTimeFormatOptions =
    period === "week"
      ? { weekday: "long", day: "numeric", month: "long" }
      : { day: "numeric", month: "long" }
  return new Intl.DateTimeFormat(language, {
    timeZone: "Africa/Kigali",
    ...opts,
  }).formatRange(new Date(from), new Date())
}

/** /reports: money in and out, for managers and billing. */
export function ReportsPage() {
  const { t, i18n } = useTranslation()
  usePageTitle(t("nav.reports"))
  const [period, setPeriod] = useState<Period>("month")
  const report = useReport(period)
  const r = report.data

  function exportCsv(r: Report) {
    const rows: (string | number)[][] = [
      [t("rep.heading"), periodText(period, r.from, i18n.language)],
      [],
      [t("rep.billed"), r.billed],
      [t("rep.collected"), r.collected],
      [t("rep.owe"), r.owe],
      [t("rep.insurersOwe"), r.insurersOwe],
      [],
      [t("rep.whatBilled")],
      ...SOURCES.map((s) => [t(`rep.source.${s}`), r.sources[s]]),
      [],
      [t("rep.tills"), t("bill.till.cashTaken"), t("bill.till.counted")],
      ...r.tills.map((x) => [
        `${x.day} ${x.name} ${x.by}`,
        x.cash,
        x.counted ?? "",
      ]),
      [],
      [t("rep.overdue")],
      ...r.overdue.map((o) => [
        o.number,
        o.patientName,
        o.closedAt?.slice(0, 10) ?? "",
        o.due,
      ]),
    ]
    downloadCsv(
      `report-${period}-${new Date().toISOString().slice(0, 10)}.csv`,
      rows
    )
  }

  const top = r ? Math.max(1, ...SOURCES.map((s) => r.sources[s])) : 1
  const overdueSum = r?.overdue.reduce((n, o) => n + o.due, 0) ?? 0

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {periodText(period, r?.from, i18n.language)}
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">
            {t("rep.heading")}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label={t("rep.period")}
            className="flex gap-1.5"
          >
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={p === period}
                onClick={() => setPeriod(p)}
                className={cn(
                  "h-[38px] rounded-full border px-4 text-[13px]",
                  p === period
                    ? "border-primary bg-primary font-medium text-primary-foreground"
                    : "bg-card"
                )}
              >
                {t(`rep.periods.${p}`)}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            className="h-[38px] rounded-full"
            disabled={!r}
            onClick={() => r && exportCsv(r)}
          >
            <Download className="size-4" aria-hidden />
            {t("rep.export")}
          </Button>
        </div>
      </div>

      {report.error && <ErrorNote>{errorText(report.error)}</ErrorNote>}
      {report.isPending && <ProgressBar />}

      {r && (
        <>
          <section
            aria-label={t("rep.totals")}
            className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3"
          >
            <div className="flex flex-col gap-1 rounded-[18px] border-t-4 border-brand-gold bg-brand-700 p-4 text-brand-canvas">
              <span className="text-xs text-brand-canvas/75">
                {t("rep.billed")}
              </span>
              <span className="text-[22px] font-semibold tabular-nums">
                {cdf(r.billed)}
              </span>
              <span className="text-xs text-brand-gold">
                {t("rep.billedSub")}
              </span>
            </div>
            <Box
              label={t("rep.collected")}
              value={cdf(r.collected)}
              sub={t("rep.collectedSub")}
            />
            <Box
              label={t("rep.owe")}
              value={cdf(r.owe)}
              sub={t("rep.oweSub")}
            />
            <Box
              label={t("rep.insurersOwe")}
              value={cdf(r.insurersOwe)}
              sub={t("rep.insurersOweSub")}
            />
          </section>

          <div className="flex flex-wrap items-start gap-5">
            <section className="flex min-w-0 flex-[999_1_520px] flex-col gap-3 rounded-[20px] border bg-card p-5">
              <div className="flex flex-col">
                <h3 className="text-base font-semibold">
                  {t("rep.whatBilled")}
                </h3>
                <span className="text-xs text-muted-foreground">
                  {t("rep.whatBilledSub")}
                </span>
              </div>
              {SOURCES.map((s) => {
                const amount = r.sources[s]
                const pct = r.billed ? Math.round((amount / r.billed) * 100) : 0
                return (
                  <div
                    key={s}
                    className="grid grid-cols-[150px_1fr_110px_44px] items-center gap-3 py-1 text-[13px] sm:grid-cols-[170px_1fr_120px_52px]"
                  >
                    <span className="font-medium">{t(`rep.source.${s}`)}</span>
                    <span className="h-2.5 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{
                          width: `${Math.round((amount / top) * 100)}%`,
                        }}
                      />
                    </span>
                    <span className="text-right whitespace-nowrap tabular-nums">
                      {cdf(amount)}
                    </span>
                    <span className="text-right text-muted-foreground tabular-nums">
                      {pct}%
                    </span>
                  </div>
                )
              })}
              <div className="grid grid-cols-[150px_1fr_110px_44px] gap-3 border-t pt-2.5 text-[13px] font-semibold sm:grid-cols-[170px_1fr_120px_52px]">
                <span>{t("rep.totalBilled")}</span>
                <span />
                <span className="text-right whitespace-nowrap tabular-nums">
                  {cdf(r.billed)}
                </span>
                <span />
              </div>
            </section>

            <section className="flex min-w-0 flex-[1_1_340px] flex-col gap-1 rounded-[20px] border bg-card p-5">
              <h3 className="mb-1.5 text-base font-semibold">
                {t("rep.insurers")}
              </h3>
              {r.insurers.map((i) => (
                <Link
                  key={i.insurer}
                  to={`/billing/claims/${i.insurer}/${i.month}`}
                  className="flex justify-between gap-3 border-t border-border/60 py-2 text-[13px] hover:bg-muted/40"
                >
                  <span className="flex flex-col">
                    <span>{t(`bill.payer.${i.insurer}`)}</span>
                    <span className="text-xs text-muted-foreground">
                      {[
                        ...i.sent.map((m) =>
                          t("rep.sentNotPaid", {
                            month: monthName(m, i18n.language),
                          })
                        ),
                        i.sent.includes(i.month)
                          ? ""
                          : t("rep.notSent", {
                              month: monthName(i.month, i18n.language),
                            }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="font-medium tabular-nums">
                    {cdf(i.amount)}
                  </span>
                </Link>
              ))}
            </section>
          </div>

          <section className="flex flex-col gap-3 rounded-[20px] border bg-card p-5">
            <div className="flex flex-col">
              <h3 className="text-base font-semibold">{t("rep.tills")}</h3>
              <span className="text-xs text-muted-foreground">
                {t("rep.tillsSub")}
              </span>
            </div>
            {!r.tills.length ? (
              <p className="text-sm text-muted-foreground">
                {t("rep.noTills")}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] border-collapse text-[13px]">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="p-2 font-medium">{t("rep.col.day")}</th>
                      <th className="p-2 font-medium">{t("rep.col.till")}</th>
                      <th className="p-2 text-right font-medium">
                        {t("bill.till.cashTaken")}
                      </th>
                      <th className="p-2 font-medium">{t("rep.col.count")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.tills.map((x) => {
                      const diff = x.closedAt
                        ? (x.counted ?? 0) - x.expected
                        : 0
                      return (
                        <tr key={x.id} className="border-t border-border/60">
                          <td className="px-2 py-2.5">
                            {shortDay(`${x.day}T12:00:00+02:00`, i18n.language)}
                          </td>
                          <td className="px-2 py-2.5">
                            <div className="font-medium">{x.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {x.by} ·{" "}
                              {x.closedAt
                                ? `${clock(x.openedAt)}–${clock(x.closedAt)}`
                                : t("rep.openedAt", {
                                    time: clock(x.openedAt),
                                  })}
                            </div>
                          </td>
                          <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums">
                            {cdf(x.cash)}
                          </td>
                          <td className="px-2 py-2.5">
                            <span
                              className={cn(
                                "rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap",
                                !x.closedAt
                                  ? "bg-brand-gold/25 text-brand-800 dark:text-brand-gold"
                                  : diff
                                    ? "bg-destructive/10 text-destructive"
                                    : "bg-muted text-brand-800 dark:text-brand-canvas"
                              )}
                            >
                              {!x.closedAt
                                ? t("rep.stillOpen")
                                : diff < 0
                                  ? t("rep.shortBy", { amount: cdf(-diff) })
                                  : diff > 0
                                    ? t("rep.overBy", { amount: cdf(diff) })
                                    : t("rep.matched")}
                            </span>
                            {x.reason && (
                              <div className="mt-1 text-xs text-muted-foreground">
                                {x.reason}
                              </div>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="flex flex-col gap-1 rounded-[20px] border bg-card p-5">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col">
                <h3 className="text-base font-semibold">{t("rep.overdue")}</h3>
                <span className="text-xs text-muted-foreground">
                  {t("rep.overdueSub")}
                </span>
              </div>
              {r.overdue.length > 0 && (
                <span className="text-[13px] font-semibold text-destructive tabular-nums">
                  {t("bill.billsCount", { count: r.overdue.length })} ·{" "}
                  {cdf(overdueSum)}
                </span>
              )}
            </div>
            {!r.overdue.length && (
              <p className="text-sm text-muted-foreground">
                {t("rep.noOverdue")}
              </p>
            )}
            {r.overdue.map((o) => (
              <div
                key={o.id}
                className="flex justify-between gap-3 border-t border-border/60 py-2 text-[13px]"
              >
                <span className="flex flex-col">
                  <Link
                    to={`/billing/bills/${o.id}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {[rankLabel(o.rank), o.patientName]
                      .filter(Boolean)
                      .join(" ")}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {[
                      o.number,
                      t(o.kind === "stay" ? "rep.stay" : "rep.opd"),
                      shortDay(o.closedAt, i18n.language),
                      o.payer === "private"
                        ? t("rep.private")
                        : t(o.member ? "rep.member" : "rep.family", {
                            insurer: t(`bill.payer.${o.payer}Short`),
                          }),
                    ].join(" · ")}
                  </span>
                </span>
                <span className="font-medium tabular-nums">{cdf(o.due)}</span>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  )
}

function Box({
  label,
  value,
  sub,
}: {
  label: string
  value: string
  sub: string
}) {
  return (
    <div className="flex flex-col gap-1 rounded-[18px] border bg-card p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-[22px] font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted-foreground">{sub}</span>
    </div>
  )
}
