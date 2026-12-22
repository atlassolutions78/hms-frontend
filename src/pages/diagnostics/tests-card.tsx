import { useContext, useEffect, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronRight, Plus } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { AuthContext } from "@/lib/auth"
import { toast } from "sonner"
import { api, errorText } from "@/lib/hms-api"
import { fieldShown, flagOf, labTest, type ResultField } from "@/lib/tests"
import { cn } from "@/lib/utils"
import {
  clock,
  dayOf,
  fieldName,
  grouped,
  rangeText,
  shortName,
  testName,
  useOrders,
  valueText,
  type TestOrder,
} from "./diagnostics"
import { OrderDialog } from "./order-dialog"

/** "Tests and results" on the visit and stay pages: what was ordered, how
 *  far each order has got, and the results once they are sent. */
export function TestsCard({
  patientId,
  encounterId,
  admissionId,
  subtitle,
  priority,
  canOrder,
}: {
  patientId: string
  encounterId?: string
  admissionId?: string
  subtitle: string
  priority?: boolean
  canOrder: boolean
}) {
  const { t } = useTranslation()
  const orders = useOrders({ encounterId, admissionId })
  const queryClient = useQueryClient()
  const auth = useContext(AuthContext)
  const [open, setOpen] = useState<string>()
  const [ordering, setOrdering] = useState(false)
  // Opened during this visit: still marked new until the page is left.
  const [seenNow, setSeenNow] = useState<string[]>([])
  const list = (orders.data ?? []).map((o) =>
    seenNow.includes(o.id) ? { ...o, isNew: true } : o
  )
  const fresh = list.filter((o) => o.isNew).length
  const trends = trendsOf(list)
  const shown = open ?? list.find((o) => o.isNew)?.id

  const [reviewing, setReviewing] = useState(false)
  async function review(id: string) {
    setReviewing(true)
    try {
      await api("orders/" + id + "/review", {})
      await queryClient.invalidateQueries({ queryKey: ["orders"] })
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setReviewing(false)
    }
  }
  const isDoctor = auth?.user?.role === "doctor"

  // A result counts as opened once it is shown, whether the doctor
  // clicked it or it opened by itself as the newest.
  useEffect(() => {
    const o = orders.data?.find((x) => x.id === shown)
    if (!o?.isNew || !isDoctor) return
    void api(`orders/${o.id}/seen`, {}).then(() => {
      setSeenNow((ids) => [...ids, o.id])
      setOpen((current) => current ?? o.id)
      for (const key of ["orders", "alerts", "notifications"])
        void queryClient.invalidateQueries({ queryKey: [key] })
    })
  }, [shown, orders.data, isDoctor, queryClient])

  function toggle(o: TestOrder) {
    setOpen(shown !== o.id ? o.id : "")
  }

  return (
    <Card className="gap-0 p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          {t(admissionId ? "diag.card.title" : "flow.tests")}
          {fresh > 0 && (
            <span className="rounded-full bg-brand-gold px-2 py-0.5 text-[11px] font-semibold text-brand-900">
              {t("diag.card.new", { count: fresh })}
            </span>
          )}
        </h3>
        {canOrder && (
          <Button size="sm" onClick={() => setOrdering(true)}>
            <Plus />
            {t("diag.order.title")}
          </Button>
        )}
      </div>

      {orders.error && <p role="alert">{errorText(orders.error)}</p>}
      {!admissionId && list.some((o) => !o.done) && (
        <p className="mb-3 text-sm text-muted-foreground">{t("flow.sent")}</p>
      )}
      {!orders.error && !list.length && (
        <p className="border-t py-3 text-sm text-muted-foreground">
          {t(orders.isPending ? "diag.loading" : "diag.card.none")}
        </p>
      )}

      {list.map((o) => (
        <div key={o.id}>
          <OrderItem
            order={o}
            open={shown === o.id}
            onToggle={() => toggle(o)}
          />
          {!admissionId &&
            o.done &&
            (o.reviewedAt ? (
              <p className="pb-3 text-sm text-primary">{t("flow.reviewed")}</p>
            ) : (
              canOrder &&
              shown === o.id && (
                <Button
                  className="mb-3"
                  size="sm"
                  disabled={reviewing}
                  onClick={() => void review(o.id)}
                >
                  {t("flow.review")}
                </Button>
              )
            ))}
        </div>
      ))}

      {trends.map((trend) => (
        <TrendItem
          key={trend.key}
          trend={trend}
          open={shown === trend.key}
          since={Boolean(admissionId)}
          onToggle={() => setOpen(shown === trend.key ? "" : trend.key)}
        />
      ))}

      <p className="mt-1 border-t pt-3 text-xs text-muted-foreground">
        {t("diag.card.urgentNote")}
      </p>

      {ordering && (
        <OrderDialog
          priority={priority}
          patientId={patientId}
          encounterId={encounterId}
          admissionId={admissionId}
          subtitle={subtitle}
          onClose={() => setOrdering(false)}
        />
      )}
    </Card>
  )
}

/** What a chip says about an order, and how loud it is. */
function stateOf(o: TestOrder): {
  key: string
  count?: number
  tone: "bad" | "done" | "wait"
} {
  if (o.kind === "lab") {
    if (o.status === "checked")
      return o.abnormal
        ? { key: "outOfRange", count: o.abnormal, tone: "bad" }
        : { key: "inRange", tone: "done" }
    return { key: `lab.${o.status}`, tone: "wait" }
  }
  if (o.status === "reported")
    return o.urgentFinding
      ? { key: "urgentFinding", tone: "bad" }
      : { key: "reportReady", tone: "done" }
  return { key: `imaging.${o.status}`, tone: "wait" }
}

function Chip({
  tone,
  children,
}: {
  tone: "bad" | "done" | "wait"
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        tone === "bad" && "bg-destructive/10 text-destructive",
        tone === "done" && "bg-muted text-foreground",
        tone === "wait" && "border border-dashed text-muted-foreground"
      )}
    >
      {children}
    </span>
  )
}

function OrderItem({
  order: o,
  open,
  onToggle,
}: {
  order: TestOrder
  open: boolean
  onToggle: () => void
}) {
  const { t, i18n } = useTranslation()
  const state = stateOf(o)
  const day = dayOf(o.orderedAt, i18n.language)
  const meta = [
    `${day ?? t("diag.today")} ${clock(o.orderedAt)}`,
    t(o.kind === "lab" ? "diag.order.kind.lab" : "diag.radiology"),
    o.urgent && t("diag.urgent"),
    o.done &&
      t("diag.card.resultsAt", { time: clock(o.checkedAt ?? o.reportedAt) }),
  ]
    .filter(Boolean)
    .join(" · ")
  const expandable = o.done
  return (
    <div className="flex flex-col gap-2.5 border-t py-3">
      <button
        type="button"
        onClick={expandable ? onToggle : undefined}
        aria-expanded={expandable ? open : undefined}
        className={cn(
          "flex w-full items-center gap-3 text-left",
          !expandable && "cursor-default"
        )}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">
              {o.tests.map((id, i) => testName(t, id, o.names[i])).join(" · ")}
            </span>
            {o.isNew && (
              <span className="rounded-full bg-brand-gold px-2 py-0.5 text-[11px] font-semibold text-brand-900">
                {t("diag.new")}
              </span>
            )}
          </span>
          <span className="text-xs text-muted-foreground">{meta}</span>
        </span>
        <Chip tone={state.tone}>
          {t(`diag.state.${state.key}`, { count: state.count })}
        </Chip>
        <ChevronRight
          aria-hidden
          className={cn(
            "size-4 text-muted-foreground transition-transform",
            open && "rotate-90",
            !expandable && "invisible"
          )}
        />
      </button>

      {open && o.kind === "lab" && <LabResults order={o} />}
      {open && o.kind === "imaging" && <ImagingReport order={o} />}
    </div>
  )
}

type Row = {
  key: string
  name: string
  value: string
  range: string
  bad: boolean
}

/** The result table as the doctor reads it: one row per test where the
 *  test is a single answer (a smear with its species and count), and
 *  neutrophils beside lymphocytes. */
function resultRows(t: T, o: TestOrder): Row[] {
  const rows: Row[] = []
  for (const id of o.tests) {
    const test = labTest(id)
    if (!test) continue
    const values = o.results?.[id] ?? {}
    const bad = (f: ResultField) => {
      const flag = flagOf(f, values[f.id], o.woman)
      return flag === "low" || flag === "high" || flag === "abnormal"
    }
    const [head, ...rest] = test.fields
    if (head.choices && rest.every((f) => f.when?.field === head.id)) {
      const extra = rest
        .filter((f) => fieldShown(f, values) && values[f.id])
        .map((f) => valueText(t, f, values[f.id]))
      rows.push({
        key: id,
        name: testName(t, id),
        value: [valueText(t, head, values[head.id] ?? ""), extra.join(", ")]
          .filter(Boolean)
          .join(" · "),
        range: rangeText(t, head, o.woman),
        bad: bad(head),
      })
      continue
    }
    const shown = test.fields.filter(
      (f) => fieldShown(f, values) && values[f.id]
    )
    const pair = ["neu", "lym"].map((fid) => shown.find((f) => f.id === fid))
    for (const f of shown) {
      if (pair[1] === f && pair[0]) continue
      if (pair[0] === f && pair[1]) {
        const [a, b] = pair as ResultField[]
        rows.push({
          key: `${id}.pair`,
          name: `${fieldName(t, id, a.id, a.label)} / ${fieldName(t, id, b.id, b.label)}`,
          value: `${valueText(t, a, values[a.id])} / ${valueText(t, b, values[b.id])}`,
          range:
            `${rangeText(t, a, o.woman)} / ${rangeText(t, b, o.woman)}`.replace(
              / – /g,
              "–"
            ),
          bad: bad(a) || bad(b),
        })
        continue
      }
      const flag = flagOf(f, values[f.id], o.woman)
      rows.push({
        key: `${id}.${f.id}`,
        name:
          test.fields.length === 1
            ? testName(t, id)
            : fieldName(t, id, f.id, f.label),
        value:
          valueText(t, f, values[f.id]) +
          (flag === "low" || flag === "high"
            ? ` · ${t(`diag.flag.${flag}`)}`
            : ""),
        range: rangeText(t, f, o.woman),
        bad: bad(f),
      })
    }
  }
  return rows
}

function LabResults({ order: o }: { order: TestOrder }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-2.5">
      <table className="w-full text-sm">
        <tbody>
          {resultRows(t, o).map((r) => (
            <tr key={r.key} className="border-t border-border/60">
              <td className="w-[38%] py-1.5 pr-2 text-muted-foreground">
                {r.name}
              </td>
              <td
                className={cn(
                  "py-1.5 pr-2",
                  r.bad && "font-semibold text-destructive"
                )}
              >
                {r.value}
              </td>
              <td className="py-1.5 text-muted-foreground">{r.range}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {o.comment && (
        <p className="rounded-xl bg-muted/60 px-3 py-2 text-sm">
          <span className="text-muted-foreground">
            {t("diag.card.labComment")}{" "}
          </span>
          {o.comment}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {t("diag.card.labMeta", {
          sample: o.sampleNo,
          entered: shortName(o.enteredBy),
          checked: shortName(o.checkedBy),
          time: clock(o.checkedAt),
        })}
      </p>
    </div>
  )
}

function ImagingReport({ order: o }: { order: TestOrder }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-2 text-sm">
      {o.findings && (
        <p>
          <span className="text-muted-foreground">
            {t("diag.report.findings")}:{" "}
          </span>
          {o.findings}
        </p>
      )}
      <p className={cn("font-semibold", o.urgentFinding && "text-destructive")}>
        {t("diag.report.conclusion")}: {o.conclusion}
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
      <p className="text-xs text-muted-foreground">
        {t("diag.card.reportMeta", {
          name: o.reportedBy,
          time: clock(o.reportedAt),
        })}
      </p>
    </div>
  )
}

type T = ReturnType<typeof useTranslation>["t"]

type Trend = {
  key: string
  test: string
  field: ResultField
  points: { at: string; value: number }[]
}

/** Numbers measured more than once, at least once out of range. */
function trendsOf(orders: TestOrder[]): Trend[] {
  const map = new Map<string, Trend>()
  let anyBad = new Set<string>()
  for (const o of [...orders].reverse()) {
    if (o.kind !== "lab" || !o.done) continue
    for (const id of o.tests) {
      const values = o.results?.[id] ?? {}
      for (const field of labTest(id)?.fields ?? []) {
        const raw = values[field.id]
        if (field.choices || field.text || !raw || !fieldShown(field, values))
          continue
        const n = Number(raw.replace(/,/g, ""))
        if (Number.isNaN(n)) continue
        const key = `trend.${id}.${field.id}`
        const trend = map.get(key) ?? { key, test: id, field, points: [] }
        trend.points.push({ at: o.checkedAt ?? o.orderedAt, value: n })
        map.set(key, trend)
        const flag = flagOf(field, raw, o.woman)
        if (flag && flag !== "normal") anyBad = anyBad.add(key)
      }
    }
  }
  return [...map.values()].filter(
    (x) => x.points.length > 1 && anyBad.has(x.key)
  )
}

function TrendItem({
  trend,
  open,
  since,
  onToggle,
}: {
  trend: Trend
  open: boolean
  /** On a stay page: the values are since admission. */
  since: boolean
  onToggle: () => void
}) {
  const { t, i18n } = useTranslation()
  const max = Math.max(...trend.points.map((p) => p.value), 1)
  const first = trend.points[0]
  const last = trend.points.at(-1)!
  const label =
    trend.field.when || labTest(trend.test)!.fields.length === 1
      ? testName(t, trend.test)
      : `${testName(t, trend.test)} · ${fieldName(t, trend.test, trend.field.id, trend.field.label)}`
  const direction =
    last.value < first.value
      ? "falling"
      : last.value > first.value
        ? "rising"
        : "steady"
  return (
    <div className="flex flex-col gap-2.5 border-t py-3">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 text-left"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-semibold">
            {t("diag.trend.title", { name: label, count: trend.points.length })}
          </span>
          <span className="text-xs text-muted-foreground">
            {t("diag.trend.meta", {
              from: dayOf(first.at, i18n.language) ?? t("diag.today"),
              to: dayOf(last.at, i18n.language) ?? t("diag.today"),
            })}
          </span>
        </span>
        <Chip tone="done">{t("diag.trend.chip")}</Chip>
        <ChevronRight
          aria-hidden
          className={cn(
            "size-4 text-muted-foreground transition-transform",
            open && "rotate-90"
          )}
        />
      </button>
      {open && (
        <div className="flex flex-col gap-2">
          <span className="text-xs text-muted-foreground">
            {t(since ? "diag.trend.axisSince" : "diag.trend.axis", {
              name: [
                fieldName(t, trend.test, trend.field.id, trend.field.label),
                trend.field.unit?.startsWith("/") ? "" : trend.field.unit,
              ]
                .filter(Boolean)
                .join(", "),
            })}
          </span>
          <div className="flex h-28 items-end gap-4">
            {trend.points.map((p, i) => (
              <div key={p.at} className="flex w-20 flex-col items-center gap-1">
                <span className="text-xs font-semibold tabular-nums">
                  {grouped(String(p.value))}
                </span>
                <div
                  className={cn(
                    "w-11 rounded-t-lg rounded-b-sm",
                    i === trend.points.length - 1
                      ? "bg-primary"
                      : "bg-brand-200"
                  )}
                  style={{
                    height: `${Math.max(4, Math.round((p.value / max) * 70))}px`,
                  }}
                />
                <span className="text-[11px] text-muted-foreground">
                  {dayOf(p.at, i18n.language) ?? t("diag.today")}
                </span>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {t(`diag.trend.${direction}`)}
          </p>
        </div>
      )}
    </div>
  )
}
