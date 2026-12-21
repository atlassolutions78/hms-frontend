import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Info, Search } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { DatePicker } from "@/components/date-picker"
import { ErrorNote, Field } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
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
import { Textarea } from "@/components/ui/textarea"
import { api, errorText } from "@/lib/hms-api"
import { kigaliDate } from "@/lib/patients"
import { useDiscountLimit } from "@/lib/settings"
import { rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import {
  chargeName,
  money,
  refreshBilling,
  cdf,
  usePrices,
  type BillDetail,
  type PriceItem,
} from "./billing"

const who = (bill: BillDetail) =>
  [rankLabel(bill.rank), bill.patientName].filter(Boolean).join(" ")

/** "Add a charge": something done that the system didn't add by itself. */
export function AddChargeDialog({
  bill,
  onClose,
}: {
  bill: BillDetail
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const prices = usePrices()
  const [search, setSearch] = useState("")
  const [picked, setPicked] = useState<PriceItem>()
  const [qty, setQty] = useState("1")
  const [when, setWhen] = useState(kigaliDate())
  const [why, setWhy] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  const needle = search.trim().toLowerCase()
  const items = prices.data?.items ?? []
  const shown = (
    needle
      ? items.filter((i) => chargeName(t, i).toLowerCase().includes(needle))
      : items.filter((i) => i.group === "svc")
  ).slice(0, 6)
  const count = Math.max(0, Math.floor(Number(qty) || 0))

  async function save() {
    setPending(true)
    setError("")
    try {
      await api(`billing/bills/${bill.id}/charges`, {
        key: picked?.key,
        qty: count,
        when,
        why,
      })
      refreshBilling(queryClient)
      toast.success(
        t("bill.charge.done", { name: picked ? chargeName(t, picked) : "" })
      )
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
          <DialogTitle>{t("bill.charge.title")}</DialogTitle>
          <DialogDescription>
            {who(bill)} · {t("bill.billN", { number: bill.number })}
          </DialogDescription>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">{t("bill.charge.hint")}</p>
        <Field label={t("bill.charge.what")}>
          <label className="flex h-10 items-center gap-2 rounded-full border border-input bg-card px-3.5">
            <Search className="size-4 text-muted-foreground" aria-hidden />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("bill.charge.search")}
              className="flex-1 bg-transparent text-sm font-normal outline-none"
            />
          </label>
        </Field>
        <div
          role="listbox"
          aria-label={t("bill.charge.fromList")}
          className="-mt-2 overflow-hidden rounded-2xl border"
        >
          {shown.map((i) => {
            const on = picked?.key === i.key
            return (
              <button
                key={i.key}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => setPicked(i)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 border-t px-3.5 py-2.5 text-left text-[13px] first:border-t-0",
                  on ? "bg-muted" : "bg-card hover:bg-muted/50"
                )}
              >
                <span className="flex flex-col">
                  <span className="font-medium">{chargeName(t, i)}</span>
                  <span className="text-xs text-muted-foreground">
                    {i.group === "svc" && i.sub
                      ? t(`price.svcGroup.${i.sub}`, { defaultValue: i.sub })
                      : t(`price.tab.${i.group}`)}
                  </span>
                </span>
                <span className="tabular-nums">{cdf(i.price)}</span>
              </button>
            )
          })}
          {!shown.length && (
            <p className="px-3.5 py-3 text-sm text-muted-foreground">
              {t("bill.charge.noMatch")}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("bill.charge.qty")}>
            <Input
              className="border-input bg-card"
              inputMode="numeric"
              value={qty}
              onChange={(e) => setQty(e.target.value.replace(/[^\d]/g, ""))}
            />
          </Field>
          <Field label={t("bill.charge.when")}>
            <DatePicker
              value={when}
              onChange={(v) => setWhen(v ?? kigaliDate())}
              maxDate={new Date()}
            />
          </Field>
        </div>
        <Field label={t("bill.charge.why")}>
          <Textarea
            className="border-input bg-card"
            rows={2}
            value={why}
            onChange={(e) => setWhy(e.target.value)}
          />
        </Field>
        <div className="flex items-center justify-between rounded-xl bg-muted/60 px-3.5 py-2.5 text-sm">
          <span className="text-muted-foreground">
            {picked
              ? `${chargeName(t, picked)} × ${count}`
              : t("bill.charge.pickFirst")}
          </span>
          <span className="font-semibold tabular-nums">
            {picked ? cdf(picked.price * count) : "—"}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {t("bill.charge.trace")}
        </p>
        {error && <ErrorNote>{error}</ErrorNote>}
        <DialogFooter>
          <Button variant="outline" className="rounded-full" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            className="rounded-full"
            disabled={pending || !picked || count < 1}
            onClick={save}
          >
            {t("bill.charge.add")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const REASONS = ["hardship", "staff", "error", "other"] as const

/** "Discount": takes money off the patient's part, never the insurer's. */
export function DiscountDialog({
  bill,
  manager,
  onClose,
}: {
  bill: BillDetail
  /** Administrators give any discount without asking. */
  manager: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [kind, setKind] = useState<"amount" | "percent">("amount")
  const [value, setValue] = useState("")
  const [reason, setReason] = useState("")
  const [note, setNote] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  const owed = bill.patientPart - bill.paid
  const n = Number(value.replace(/[^\d.]/g, "")) || 0
  const amount =
    kind === "percent" ? Math.round((bill.patientPart * n) / 100) : n
  const limit = useDiscountLimit()
  const needsApproval = amount > limit && !manager

  async function save() {
    setPending(true)
    setError("")
    try {
      await api(`billing/bills/${bill.id}/discounts`, {
        kind,
        value: n,
        reason,
        note,
      })
      refreshBilling(queryClient)
      toast.success(
        t(needsApproval ? "bill.discount.sent" : "bill.discount.done", {
          amount: cdf(amount),
        })
      )
      onClose()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("bill.discount.title")}</DialogTitle>
          <DialogDescription>
            {who(bill)} · {t("bill.billN", { number: bill.number })}
          </DialogDescription>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          {t("bill.discount.hint")}
        </p>
        <div
          role="radiogroup"
          aria-label={t("bill.discount.how")}
          className="flex gap-1.5"
        >
          {(["amount", "percent"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={k === kind}
              onClick={() => setKind(k)}
              className={cn(
                "h-9 rounded-full border px-4 text-[13px]",
                k === kind
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card"
              )}
            >
              {t(`bill.discount.${k}`)}
            </button>
          ))}
        </div>
        <Field
          label={t(
            kind === "percent"
              ? "bill.discount.percentLabel"
              : "bill.discount.amountLabel"
          )}
        >
          <Input
            className="border-input bg-card"
            inputMode="numeric"
            value={kind === "amount" && n ? money(n) : value}
            onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, ""))}
          />
        </Field>
        <Field label={t("bill.discount.reason")}>
          <OptionSelect
            className="border-input bg-card"
            value={reason}
            onChange={setReason}
            placeholder={t("bill.discount.pickReason")}
            options={REASONS.map((r) => ({
              value: r,
              label: t(`bill.discount.reasons.${r}`),
            }))}
          />
        </Field>
        <Textarea
          aria-label={t("bill.discount.note")}
          placeholder={t("bill.discount.note")}
          className="border-input bg-card"
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="flex flex-col gap-2 rounded-xl bg-muted/60 px-3.5 py-3 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              {t("bill.discount.stillOwed")}
            </span>
            <span className="tabular-nums">{cdf(owed)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              {t("bill.split.discount")}
            </span>
            <span className="tabular-nums">−{cdf(amount)}</span>
          </div>
          <div className="flex justify-between border-t pt-2 font-semibold">
            <span>{t("bill.patientPaysNow")}</span>
            <span className="tabular-nums">
              {cdf(Math.max(0, owed - amount))}
            </span>
          </div>
        </div>
        <div
          className={cn(
            "flex gap-2.5 rounded-xl px-3.5 py-3 text-xs",
            needsApproval ? "bg-brand-gold/20" : "bg-muted/60"
          )}
        >
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {needsApproval
              ? t("bill.discount.needsManager", { limit: cdf(limit) })
              : manager
                ? t("bill.discount.managerGives")
                : t("bill.discount.youCan", { limit: cdf(limit) })}
          </span>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <DialogFooter>
          <Button variant="outline" className="rounded-full" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            className="rounded-full"
            disabled={pending || amount <= 0 || !reason}
            onClick={save}
          >
            {t(needsApproval ? "bill.discount.send" : "bill.discount.give")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
