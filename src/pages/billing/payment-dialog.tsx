import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Check } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote, Field } from "@/components/field"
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
import { rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import {
  money,
  refreshBilling,
  cdf,
  type BillDetail,
  type BillRow,
  type Payment,
} from "./billing"
import { printReceipt } from "./print"

/** Notes a patient might hand over for `amount`: exact, then round sums. */
function notesFor(amount: number) {
  const out = [amount]
  for (const step of [1000, 5000, 10000, 20000]) {
    const n = Math.ceil(amount / step) * step
    if (n > out.at(-1)!) out.push(n)
  }
  return out.slice(0, 4)
}

const digits = (value: string) => value.replace(/[^\d]/g, "")

/**
 * "Take payment": the patient's part, how they pay and the receipt. While
 * the patient is still in care it takes a deposit instead.
 */
export function PaymentDialog({
  bill,
  onClose,
}: {
  bill: BillRow
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const deposit = !bill.closedAt
  const [amount, setAmount] = useState(deposit ? "" : String(bill.due))
  const [given, setGiven] = useState(deposit ? "" : String(bill.due))
  const [print, setPrint] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  const value = Number(digits(amount)) || 0
  const handed = Number(digits(given)) || 0
  const who = [rankLabel(bill.rank), bill.patientName].filter(Boolean).join(" ")
  const short = !deposit && value > 0 && value < bill.due

  async function save() {
    setPending(true)
    setError("")
    try {
      const result = await api<{ payment: Payment; bill: BillDetail }>(
        `billing/bills/${bill.id}/payments`,
        {
          amount: value,
          method: "cash",
          given: handed || undefined,
        }
      )
      refreshBilling(queryClient)
      toast.success(
        t(deposit ? "bill.pay.doneDeposit" : "bill.pay.done", {
          amount: cdf(value),
          receipt: result.payment.receipt,
        })
      )
      if (print) printReceipt(t, i18n.language, result.bill, result.payment)
      onClose()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {t(deposit ? "bill.pay.titleDeposit" : "bill.pay.title")}
          </DialogTitle>
          <DialogDescription>
            {who} · {t("bill.billN", { number: bill.number })}
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-3 rounded-2xl bg-brand-700 px-4 py-3.5 text-brand-canvas">
          <div className="flex flex-col">
            <span className="text-[13px] text-brand-canvas/80">
              {t(deposit ? "bill.pay.soFar" : "bill.pay.partDue")}
            </span>
            <span className="text-xs text-brand-gold">
              {bill.insurerPart
                ? t("bill.pay.totalSplit", {
                    total: money(bill.total),
                    name: t(`bill.payer.${bill.payer}`),
                    part: money(bill.insurerPart),
                  })
                : t("bill.pay.totalOnly", { total: money(bill.total) })}
            </span>
          </div>
          <span className="text-2xl font-semibold whitespace-nowrap tabular-nums">
            {cdf(
              deposit ? Math.max(0, bill.patientPart - bill.paid) : bill.due
            )}
          </span>
        </div>

        <Field label={t("bill.pay.amount")}>
          <Input
            className="border-input bg-card"
            inputMode="numeric"
            value={value ? money(value) : ""}
            placeholder={deposit ? t("bill.pay.depositHint") : undefined}
            onChange={(e) => {
              setAmount(digits(e.target.value))
              setGiven(digits(e.target.value))
            }}
          />
        </Field>
        {short && (
          <p className="-mt-2 text-xs text-muted-foreground">
            {t("bill.pay.partNote", { rest: cdf(bill.due - value) })}
          </p>
        )}
        {deposit && (
          <p className="-mt-2 text-xs text-muted-foreground">
            {t("bill.pay.depositNote")}
          </p>
        )}

        {value > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t("bill.pay.handed")}</span>
            <div className="flex flex-wrap gap-1.5">
              {notesFor(value).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setGiven(String(n))}
                  className={cn(
                    "h-9 rounded-full border px-3.5 text-[13px]",
                    handed === n
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card"
                  )}
                >
                  {n === value ? t("bill.pay.exact") : money(n)}
                </button>
              ))}
              <Input
                aria-label={t("bill.pay.handed")}
                className="h-9 w-32 border-input bg-card"
                inputMode="numeric"
                value={handed ? money(handed) : ""}
                onChange={(e) => setGiven(digits(e.target.value))}
              />
            </div>
            <div
              className={cn(
                "flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm",
                handed && handed < value
                  ? "bg-destructive/10 text-destructive"
                  : "bg-muted/60"
              )}
            >
              <span>{t("bill.pay.giveBack")}</span>
              <span className="font-semibold tabular-nums">
                {handed && handed < value
                  ? t("bill.pay.notEnough")
                  : cdf(Math.max(0, handed - value))}
              </span>
            </div>
          </div>
        )}
        <label className="flex items-center gap-2.5 text-sm">
          <button
            type="button"
            role="checkbox"
            aria-checked={print}
            onClick={() => setPrint(!print)}
            className={cn(
              "flex size-5 items-center justify-center rounded-md border",
              print && "border-primary bg-primary text-primary-foreground"
            )}
          >
            {print && <Check className="size-3.5" aria-hidden />}
          </button>
          {t("bill.pay.print")}
        </label>

        {error && <ErrorNote>{error}</ErrorNote>}
        <DialogFooter>
          <Button variant="outline" className="rounded-full" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            className="rounded-full"
            disabled={pending || value <= 0}
            onClick={save}
          >
            {t("bill.pay.record", {
              amount: cdf(value),
              how: t("bill.method.cashIn"),
            })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
