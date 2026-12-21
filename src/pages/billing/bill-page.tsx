import { useContext, useState } from "react"
import { Link, useParams } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { Plus, Printer, X } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { BackButton } from "@/components/back-button"
import { ErrorNote } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { AuthContext, hasRole } from "@/lib/auth"
import { api, errorText, patientNumber } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { INSURERS } from "@/lib/prices"
import { rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import { clock, shortName } from "@/pages/diagnostics/diagnostics"
import { AddChargeDialog, DiscountDialog } from "./adjust-dialogs"
import { chargeFrom, historyText, stripLine } from "./bill-text"
import {
  TO_PAY,
  chargeName,
  isCashier,
  isManager,
  refreshBilling,
  cdf,
  shortDay,
  usePrices,
  useBill,
  type BillDetail,
  type Charge,
} from "./billing"
import { PaymentDialog } from "./payment-dialog"
import { printBill, printReceipt } from "./print"

const GROUPS: Charge["group"][] = [
  "consult",
  "lab",
  "img",
  "ward",
  "med",
  "svc",
]

/** /billing/bills/:id: one bill, line by line, and settling it. */
export function BillPage() {
  const { id = "" } = useParams()
  const { t } = useTranslation()
  const bill = useBill(id)
  usePageTitle(bill.data?.number ?? t("nav.billing.bills"))

  return (
    <div className="flex flex-col gap-5">
      <BackButton to="/billing/bills">{t("bill.back")}</BackButton>
      {bill.isPending && <ProgressBar />}
      {bill.error && <ErrorNote>{errorText(bill.error)}</ErrorNote>}
      {bill.data && <BillBody bill={bill.data} />}
    </div>
  )
}

function BillBody({ bill }: { bill: BillDetail }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const auth = useContext(AuthContext)
  const cashier = isCashier(auth)
  const manager = isManager(auth)
  const admin = hasRole(auth, ["admin"])
  const seesRecord = hasRole(auth, ["admin", "reception", "doctor", "nurse"])
  const prices = usePrices()
  const [popup, setPopup] = useState<"pay" | "charge" | "discount">()
  const [busy, setBusy] = useState(false)

  const initials = bill.patientName
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
  const toPay = TO_PAY.includes(bill.status)
  const open = bill.status !== "paid"
  const waiting = bill.discounts.filter((d) => d.status === "waiting")
  const shares = prices.data?.insurers ?? INSURERS

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true)
    try {
      await action()
      refreshBilling(queryClient)
      toast.success(done)
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  const setPayer = (payer: string) =>
    run(
      () => api(`billing/bills/${bill.id}`, { payer }, "PATCH"),
      t("bill.payerChanged", { payer: t(`bill.payer.${payer}`) })
    )

  return (
    <>
      <section
        aria-label={t("bill.patient")}
        className="flex flex-wrap items-center gap-4 rounded-3xl border-t-4 border-brand-gold bg-brand-700 px-6 py-5 text-brand-canvas"
      >
        <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-gold/20 text-lg font-bold text-brand-gold">
          {initials}
        </span>
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-0.5">
          <span className="text-xs text-brand-canvas/75">
            {[
              rankLabel(bill.rank),
              patientNumber(bill.patientNumber),
              bill.unit,
              bill.serviceNumber &&
                t("bill.serviceNo", { number: bill.serviceNumber }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <span className="text-[22px] font-semibold">{bill.patientName}</span>
          <span className="text-[13px] text-brand-canvas/80">
            {stripLine(t, i18n.language, bill)}
          </span>
        </div>
        <span className="rounded-full bg-brand-canvas px-3 py-1.5 text-xs font-semibold text-brand-800">
          {t(`bill.status.${bill.status}`)}
        </span>
        {seesRecord && (
          <Button
            variant="outline"
            className="rounded-full border-white/30 bg-transparent text-brand-canvas hover:bg-white/10 hover:text-brand-canvas"
            nativeButton={false}
            render={<Link to={`/patients/${bill.patientId}`} />}
          >
            {t("bill.record")}
          </Button>
        )}
      </section>

      {waiting.map((d) => (
        <div
          key={d.id}
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-gold/20 px-4 py-3 text-sm"
        >
          <span className="flex-1">
            {t("bill.discountWaiting", {
              amount: cdf(d.amount),
              by: shortName(d.by),
              reason: t(`bill.discount.reasons.${d.reason}`),
            })}
            {d.note && (
              <span className="text-muted-foreground"> · {d.note}</span>
            )}
          </span>
          {manager ? (
            <span className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                className="rounded-full bg-card"
                disabled={busy}
                onClick={() =>
                  run(
                    () =>
                      api(
                        `billing/bills/${bill.id}/discounts/${d.id}/refuse`,
                        {}
                      ),
                    t("bill.discount.refused")
                  )
                }
              >
                {t("bill.discount.refuse")}
              </Button>
              <Button
                size="sm"
                className="rounded-full"
                disabled={busy}
                onClick={() =>
                  run(
                    () =>
                      api(
                        `billing/bills/${bill.id}/discounts/${d.id}/approve`,
                        {}
                      ),
                    t("bill.discount.approved")
                  )
                }
              >
                {t("bill.discount.approve")}
              </Button>
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">
              {t("bill.discount.managerDecides")}
            </span>
          )}
        </div>
      ))}

      <div className="flex flex-wrap items-start gap-5">
        <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-3 rounded-[20px] border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col">
              <h3 className="text-base font-semibold">
                {t("bill.done.title")}
              </h3>
              <span className="text-xs text-muted-foreground">
                {t("bill.done.hint")}
              </span>
            </div>
            {cashier && open && (
              <Button
                variant="outline"
                className="rounded-full"
                onClick={() => setPopup("charge")}
              >
                <Plus className="size-3.5" aria-hidden />
                {t("bill.charge.title")}
              </Button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-[13px]">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="p-2 font-medium">{t("bill.col.item")}</th>
                  <th className="p-2 font-medium">{t("bill.col.from")}</th>
                  <th className="p-2 text-right font-medium">
                    {t("bill.col.qty")}
                  </th>
                  <th className="p-2 text-right font-medium">
                    {t("bill.col.price")}
                  </th>
                  <th className="p-2 text-right font-medium">
                    {t("bill.col.amount")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {!bill.charges.length && (
                  <tr>
                    <td colSpan={5} className="px-2 py-4 text-muted-foreground">
                      {t("bill.done.none")}
                    </td>
                  </tr>
                )}
                {GROUPS.map((g) => {
                  const lines = bill.charges.filter((c) => c.group === g)
                  if (!lines.length) return null
                  return [
                    <tr key={g}>
                      <td
                        colSpan={5}
                        className="px-2 pt-3.5 pb-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase"
                      >
                        {t(`bill.group.${g}`)}
                      </td>
                    </tr>,
                    ...lines.map((c, i) => (
                      <tr
                        key={`${g}${i}`}
                        className="border-t border-border/60"
                      >
                        <td
                          className={cn(
                            "px-2 py-2.5",
                            c.free ? "text-muted-foreground" : "font-medium"
                          )}
                        >
                          {g === "ward"
                            ? t("bill.wardNight", { ward: c.name })
                            : chargeName(t, c)}
                          {c.src.form && g === "med" && !c.free && (
                            <span className="font-normal text-muted-foreground">
                              {" "}
                              (
                              {t(`pharm.form.${c.src.form}`, {
                                defaultValue: c.src.form,
                              })}
                              )
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-muted-foreground">
                          {chargeFrom(t, i18n.language, c)}
                        </td>
                        <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums">
                          {c.qty}
                        </td>
                        <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums">
                          {c.free ? "—" : cdf(c.price)}
                        </td>
                        <td
                          className={cn(
                            "px-2 py-2.5 text-right whitespace-nowrap tabular-nums",
                            c.free
                              ? "text-xs text-muted-foreground"
                              : "font-medium"
                          )}
                        >
                          <span className="inline-flex items-center gap-1">
                            {c.free ? t("bill.notCharged") : cdf(c.amount)}
                            {c.src.extraId && cashier && open && (
                              <button
                                type="button"
                                aria-label={t("bill.charge.remove")}
                                title={t("bill.charge.remove")}
                                disabled={busy}
                                onClick={() =>
                                  run(
                                    () =>
                                      api(
                                        `billing/bills/${bill.id}/charges/${c.src.extraId}/remove`,
                                        {}
                                      ),
                                    t("bill.charge.removed")
                                  )
                                }
                                className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                              >
                                <X className="size-3.5" aria-hidden />
                              </button>
                            )}
                          </span>
                        </td>
                      </tr>
                    )),
                  ]
                })}
                <tr className="border-t-2 border-foreground">
                  <td colSpan={4} className="px-2 py-3 font-semibold">
                    {t("bill.split.total")}
                  </td>
                  <td className="px-2 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
                    {cdf(bill.total)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-1.5 rounded-2xl bg-muted/60 px-3.5 py-3">
            <span className="text-[13px] font-semibold">
              {t("bill.history")}
            </span>
            {bill.history.map((h, i) => (
              <span key={i} className="text-xs text-muted-foreground">
                <span className="text-foreground tabular-nums">
                  {h.kind === "nights"
                    ? t("bill.everyNight")
                    : `${shortDay(h.at, i18n.language)} ${clock(h.at)}`}
                </span>{" "}
                · {historyText(t, h)}
              </span>
            ))}
          </div>
        </section>

        <aside className="flex max-w-[440px] min-w-0 flex-[1_1_360px] flex-col gap-5">
          <section className="flex flex-col gap-3 rounded-[20px] border bg-card p-5">
            <h3 className="text-base font-semibold">{t("bill.col.payer")}</h3>
            <div
              role="radiogroup"
              aria-label={t("bill.col.payer")}
              className="grid grid-cols-2 gap-2"
            >
              {shares.map((p) => {
                const on = p.id === bill.payer
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={!cashier || busy || bill.paid > 0 || on}
                    onClick={() => setPayer(p.id)}
                    className={cn(
                      "flex flex-col items-start gap-px rounded-[14px] px-3 py-2.5 text-left disabled:cursor-default",
                      on
                        ? "border-[1.5px] border-primary bg-muted/60"
                        : "border bg-card",
                      !on && (bill.paid > 0 || !cashier) && "opacity-60"
                    )}
                  >
                    <span className="text-[13px] font-semibold">
                      {t(`bill.payer.${p.id}Short`)}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {p.id === "private"
                        ? t("bill.payer.allSub")
                        : t(
                            p.id === "mmi"
                              ? "bill.payer.mmiSub"
                              : "bill.payer.coversSub",
                            {
                              share: p.share,
                            }
                          )}
                    </span>
                  </button>
                )
              })}
            </div>
            <span className="text-xs text-muted-foreground">
              {bill.paid > 0
                ? t("bill.payer.locked")
                : t(`bill.payer.note.${bill.payer}`)}
            </span>
            <div className="flex flex-col gap-2 border-t pt-2 text-sm">
              <SplitLine
                label={t("bill.split.total")}
                value={cdf(bill.total)}
              />
              <SplitLine
                label={
                  bill.share
                    ? t("bill.split.insurerPaysPct", {
                        insurer: t(`bill.payer.${bill.payer}Short`),
                        share: bill.share,
                      })
                    : t("bill.split.insurerPays")
                }
                value={bill.share ? cdf(bill.insurerPart) : "—"}
              />
              {bill.discount > 0 && (
                <SplitLine
                  label={t("bill.split.discount")}
                  value={`−${cdf(bill.discount)}`}
                />
              )}
              <SplitLine
                label={t("bill.split.patientPart")}
                value={cdf(bill.patientPart)}
              />
              <SplitLine
                label={t("bill.split.alreadyPaid")}
                value={cdf(bill.paid)}
              />
            </div>
            <div className="flex items-baseline justify-between rounded-2xl bg-brand-700 px-4 py-3.5 text-brand-canvas">
              <span className="text-[13px] text-brand-canvas/80">
                {t(
                  open && !bill.closedAt
                    ? "bill.soFarOwed"
                    : "bill.patientPaysNow"
                )}
              </span>
              <span className="text-2xl font-semibold whitespace-nowrap tabular-nums">
                {cdf(bill.due)}
              </span>
            </div>
            {!bill.closedAt && (
              <span className="text-xs text-muted-foreground">
                {t("bill.stillInCare")}
              </span>
            )}
            {cashier && open && (toPay || !bill.closedAt) && (
              <Button
                className="h-11 rounded-full text-sm font-semibold"
                variant={toPay ? "default" : "outline"}
                onClick={() => setPopup("pay")}
              >
                {t(toPay ? "bill.action.pay" : "bill.action.deposit")}
              </Button>
            )}
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1 rounded-full"
                onClick={() => printBill(t, i18n.language, bill)}
              >
                <Printer className="size-3.5" aria-hidden />
                {t("bill.printBill")}
              </Button>
              {cashier && open && bill.patientPart > bill.paid && (
                <Button
                  variant="outline"
                  className="flex-1 rounded-full"
                  disabled={waiting.length > 0}
                  title={
                    waiting.length ? t("bill.discount.oneAtATime") : undefined
                  }
                  onClick={() => setPopup("discount")}
                >
                  {t("bill.discount.open")}
                </Button>
              )}
            </div>
          </section>

          <section className="flex flex-col gap-2 rounded-[20px] border bg-card p-5">
            <h3 className="text-base font-semibold">{t("bill.payments")}</h3>
            {!bill.payments.length && (
              <span className="text-[13px] text-muted-foreground">
                {t(bill.closedAt ? "bill.noPayments" : "bill.noPaymentsYet")}
              </span>
            )}
            {bill.payments.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-3 border-t border-border/60 py-2.5 first-of-type:border-t-0"
              >
                <div className="flex flex-1 flex-col">
                  <span
                    className={cn(
                      "text-[13px] font-medium tabular-nums",
                      p.cancelled && "text-muted-foreground line-through"
                    )}
                  >
                    {cdf(p.amount)}
                    {p.deposit && ` · ${t("bill.depositWord")}`}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {p.receipt} · {shortDay(p.at, i18n.language)} {clock(p.at)}{" "}
                    · {shortName(p.by)}
                  </span>
                  {p.cancelled && (
                    <span className="text-xs text-destructive">
                      {t("bill.cancelledBecause", {
                        reason: p.cancelled.reason,
                      })}
                    </span>
                  )}
                </div>
                {!p.cancelled && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-full"
                    onClick={() => printReceipt(t, i18n.language, bill, p)}
                  >
                    {t("bill.reprint")}
                  </Button>
                )}
              </div>
            ))}
            {bill.discounts.some((d) => d.status !== "waiting") && (
              <span className="text-xs text-muted-foreground">
                {bill.discounts
                  .filter((d) => d.status !== "waiting")
                  .map((d) =>
                    t(`bill.discount.line.${d.status}`, {
                      amount: cdf(d.amount),
                      by: shortName(d.decidedBy ?? d.by),
                    })
                  )
                  .join(" · ")}
              </span>
            )}
          </section>
        </aside>
      </div>

      {popup === "pay" && (
        <PaymentDialog bill={bill} onClose={() => setPopup(undefined)} />
      )}
      {popup === "charge" && (
        <AddChargeDialog bill={bill} onClose={() => setPopup(undefined)} />
      )}
      {popup === "discount" && (
        <DiscountDialog
          bill={bill}
          manager={admin}
          onClose={() => setPopup(undefined)}
        />
      )}
    </>
  )
}

function SplitLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  )
}
