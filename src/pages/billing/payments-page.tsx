import { useState } from "react"
import { Link } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { Info, Lock } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote, Field } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import { clock } from "@/pages/diagnostics/diagnostics"
import {
  money,
  refreshBilling,
  cdf,
  useTill,
  type BillDetail,
  type Till,
  type TillPayment,
} from "./billing"
import { printReceipt, printTill } from "./print"

/** /billing/payments: the cashier's own till for today. */
export function PaymentsPage() {
  const { t } = useTranslation()
  usePageTitle(t("nav.billing.payments"))
  const till = useTill()
  const [cancelling, setCancelling] = useState<TillPayment>()
  const { i18n } = useTranslation()
  const queryClient = useQueryClient()

  /** The receipt needs the whole bill: fetch it, then print. */
  async function reprint(p: TillPayment) {
    try {
      const bill = await queryClient.fetchQuery({
        queryKey: ["bills", p.billId],
        queryFn: () => api<BillDetail>(`billing/bills/${p.billId}`),
      })
      printReceipt(t, i18n.language, bill, p)
    } catch (cause) {
      toast.error(errorText(cause))
    }
  }

  if (till.error) return <ErrorNote>{errorText(till.error)}</ErrorNote>
  if (till.isPending) return <ProgressBar />

  const { payments, float, name } = till.data
  const open = till.data.till
  const kept = payments.filter((p) => !p.cancelled)
  const cancelled = payments.length - kept.length
  const taken = kept.reduce((n, p) => n + p.amount, 0)
  const startFloat = open?.float ?? float
  const changeGiven = kept.reduce(
    (n, p) => n + Math.max(0, (p.given ?? 0) - p.amount),
    0
  )
  const closed = !!open?.closedAt

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {open
              ? t("bill.till.line", {
                  name: open.name,
                  time: clock(open.openedAt),
                  float: cdf(open.float),
                })
              : t("bill.till.notOpen", { name, float: cdf(float) })}
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">
            {t("bill.till.heading")}
          </h2>
        </div>
        <span className="text-[13px] text-muted-foreground">
          {t("bill.till.managers")}
        </span>
      </div>

      <section
        aria-label={t("bill.till.takenToday")}
        className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3"
      >
        <div className="flex flex-col gap-1 rounded-[18px] border-t-4 border-brand-gold bg-brand-700 p-4 text-brand-canvas">
          <span className="text-xs text-brand-canvas/75">
            {t("bill.till.takenToday")}
          </span>
          <span className="text-[22px] font-semibold tabular-nums">
            {cdf(taken)}
          </span>
          <span className="text-xs text-brand-gold">
            {[
              t("bill.till.receiptsN", { count: kept.length }),
              cancelled > 0 && t("bill.till.cancelledN", { count: cancelled }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        <Figure label={t("bill.till.float")} value={cdf(startFloat)} />
        <Figure
          label={t("bill.till.shouldBe")}
          value={cdf(startFloat + taken)}
          sub={t("bill.till.floatPlusCash")}
        />
        <Figure
          label={t("bill.till.changeTotal")}
          value={cdf(changeGiven)}
          sub={t("bill.till.paymentsN", { count: kept.length })}
        />
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-3 rounded-[20px] border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold">{t("bill.till.taken")}</h3>
          </div>
          {!payments.length ? (
            <p className="border-t px-1 py-4 text-sm text-muted-foreground">
              {t("bill.till.none")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-[13px]">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="p-2 font-medium">{t("bill.col.time")}</th>
                    <th className="p-2 font-medium">{t("bill.col.receipt")}</th>
                    <th className="p-2 font-medium">{t("bill.col.patient")}</th>
                    <th className="p-2 text-right font-medium">
                      {t("bill.col.change")}
                    </th>
                    <th className="p-2 text-right font-medium">
                      {t("bill.col.amount")}
                    </th>
                    <th className="p-2">
                      <span className="sr-only">{t("bill.col.action")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} className="border-t border-border/60">
                      <td className="px-2 py-2.5 tabular-nums">
                        {clock(p.at)}
                      </td>
                      <td className="px-2 py-2.5 text-muted-foreground">
                        {p.receipt}
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="font-medium">
                          {[rankLabel(p.rank), p.patientName]
                            .filter(Boolean)
                            .join(" ")}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          <Link
                            to={`/billing/bills/${p.billId}`}
                            className="hover:text-foreground hover:underline"
                          >
                            {p.billNumber}
                          </Link>
                          {p.deposit && ` · ${t("bill.depositWord")}`}
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-right text-muted-foreground tabular-nums">
                        {p.given && p.given > p.amount
                          ? money(p.given - p.amount)
                          : "—"}
                      </td>
                      <td
                        className={cn(
                          "px-2 py-2.5 text-right whitespace-nowrap tabular-nums",
                          p.cancelled
                            ? "text-muted-foreground line-through"
                            : "font-medium"
                        )}
                      >
                        {p.cancelled
                          ? t("bill.till.cancelledAmount", {
                              amount: cdf(p.amount),
                            })
                          : cdf(p.amount)}
                      </td>
                      <td className="px-2 py-2.5 text-right whitespace-nowrap">
                        {p.cancelled ? (
                          <span className="text-xs text-muted-foreground">
                            {t("bill.till.why", { reason: p.cancelled.reason })}
                          </span>
                        ) : (
                          <span className="inline-flex gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="rounded-full"
                              onClick={() => reprint(p)}
                            >
                              {t("bill.reprint")}
                            </Button>
                            {!closed && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="rounded-full text-muted-foreground"
                                onClick={() => setCancelling(p)}
                              >
                                {t("common.cancel")}
                              </Button>
                            )}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {t("bill.till.neverDeleted")}
          </p>
        </section>

        <aside className="flex max-w-[420px] min-w-0 flex-[1_1_340px] flex-col gap-5">
          {open ? (
            <CloseDay till={open} payments={payments} />
          ) : (
            <section className="flex flex-col gap-2 rounded-[20px] border bg-card p-5">
              <h3 className="text-base font-semibold">
                {t("bill.till.close")}
              </h3>
              <span className="text-[13px] text-muted-foreground">
                {t("bill.till.opensWithFirst")}
              </span>
            </section>
          )}
        </aside>
      </div>

      <div className="flex items-start gap-2.5 px-1 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{t("bill.till.footnote")}</span>
      </div>

      {cancelling && (
        <CancelDialog
          payment={cancelling}
          onClose={() => setCancelling(undefined)}
        />
      )}
    </div>
  )
}

function CloseDay({ till, payments }: { till: Till; payments: TillPayment[] }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const [counted, setCounted] = useState("")
  const [reason, setReason] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  if (till.closedAt) {
    const diff = (till.counted ?? 0) - till.expected
    return (
      <section className="flex flex-col gap-3 rounded-[20px] border bg-card p-5">
        <h3 className="flex items-center gap-2 text-base font-semibold">
          <Lock className="size-4" aria-hidden />
          {t("bill.till.closedTitle", {
            name: till.name,
            time: clock(till.closedAt),
          })}
        </h3>
        <div className="flex flex-col gap-2 text-sm">
          <Line label={t("bill.till.shouldBe")} value={cdf(till.expected)} />
          <Line
            label={t("bill.till.counted")}
            value={cdf(till.counted ?? 0)}
            strong
          />
        </div>
        <DiffBox diff={diff} />
        {till.reason && (
          <span className="text-xs text-muted-foreground">{till.reason}</span>
        )}
        <span className="text-xs text-muted-foreground">
          {t("bill.till.closedNote")}
        </span>
        <Button
          variant="outline"
          className="rounded-full"
          onClick={() => printTill(t, i18n.language, till, payments)}
        >
          {t("bill.till.printSummary")}
        </Button>
      </section>
    )
  }

  const n = counted === "" ? undefined : Number(counted)
  const diff = n === undefined ? undefined : n - till.expected

  async function close() {
    setPending(true)
    setError("")
    try {
      const result = await api<Till>("billing/till/close", {
        counted: n,
        reason,
      })
      refreshBilling(queryClient)
      toast.success(t("bill.till.closedToast", { name: till.name }))
      printTill(t, i18n.language, result, payments)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-[20px] border bg-card p-5">
      <h3 className="text-base font-semibold">{t("bill.till.close")}</h3>
      <span className="text-xs text-muted-foreground">
        {t("bill.till.countHint")}
      </span>
      <div className="flex flex-col gap-2 text-sm">
        <Line label={t("bill.till.float")} value={cdf(till.float)} />
        <Line label={t("bill.till.cashTaken")} value={cdf(till.cash)} />
        <div className="border-t pt-2">
          <Line
            label={t("bill.till.shouldBe")}
            value={cdf(till.expected)}
            strong
          />
        </div>
      </div>
      <Field label={t("bill.till.counted")}>
        <Input
          className="border-input bg-card"
          inputMode="numeric"
          placeholder={money(till.expected)}
          value={counted === "" ? "" : money(Number(counted))}
          onChange={(e) => setCounted(e.target.value.replace(/[^\d]/g, ""))}
        />
      </Field>
      {diff !== undefined && <DiffBox diff={diff} />}
      {diff !== undefined && diff !== 0 && (
        <Field label={t("bill.till.whyNot")}>
          <Input
            className="border-input bg-card"
            placeholder={t("bill.till.whyExample")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button
        className="h-11 rounded-full text-sm font-semibold"
        disabled={pending || n === undefined || (diff !== 0 && !reason.trim())}
        onClick={close}
      >
        {t("bill.till.closeAndPrint", { name: till.name })}
      </Button>
    </section>
  )
}

function DiffBox({ diff }: { diff: number }) {
  const { t } = useTranslation()
  return (
    <div
      className={cn(
        "flex items-center justify-between rounded-[14px] px-3.5 py-3 text-sm",
        diff === 0
          ? "bg-muted/60 text-brand-800 dark:text-brand-canvas"
          : "bg-destructive/10 text-destructive"
      )}
    >
      <span>
        {t(
          diff === 0
            ? "bill.till.matches"
            : diff < 0
              ? "bill.till.short"
              : "bill.till.over"
        )}
      </span>
      <span className="font-bold tabular-nums">
        {diff === 0 ? "✓" : cdf(Math.abs(diff))}
      </span>
    </div>
  )
}

function Line({
  label,
  value,
  strong,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div className={cn("flex justify-between", strong && "font-semibold")}>
      <span className={strong ? "" : "text-muted-foreground"}>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}

function CancelDialog({
  payment,
  onClose,
}: {
  payment: TillPayment
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [reason, setReason] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function save() {
    setPending(true)
    setError("")
    try {
      await api(`billing/payments/${payment.id}/cancel`, { reason })
      refreshBilling(queryClient)
      toast.success(t("bill.till.cancelledToast", { receipt: payment.receipt }))
      onClose()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("bill.till.cancelTitle", { receipt: payment.receipt })}
          </DialogTitle>
          <DialogDescription>
            {[rankLabel(payment.rank), payment.patientName]
              .filter(Boolean)
              .join(" ")}{" "}
            · {cdf(payment.amount)} · {t(`bill.method.${payment.method}`)}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {t("bill.till.cancelHint")}
        </p>
        <Field label={t("bill.till.cancelWhy")}>
          <Input
            className="border-input bg-card"
            placeholder={t("bill.till.cancelExample")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
        {error && <ErrorNote>{error}</ErrorNote>}
        <DialogFooter>
          <Button variant="outline" className="rounded-full" onClick={onClose}>
            {t("bill.till.keep")}
          </Button>
          <Button
            variant="destructive"
            className="rounded-full"
            disabled={pending || !reason.trim()}
            onClick={save}
          >
            {t("bill.till.cancelIt")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Figure({
  label,
  value,
  sub,
}: {
  label: string
  value: string
  sub?: string
}) {
  return (
    <div className="flex flex-col gap-1 rounded-[18px] border bg-card p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-[22px] font-semibold tabular-nums">{value}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </div>
  )
}
