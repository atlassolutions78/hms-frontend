import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Plus, X } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote, Field } from "@/components/field"
import { DatePicker } from "@/components/date-picker"
import { MonthPicker } from "@/components/month-picker"
import { OptionSelect } from "@/components/option-select"
import { Checkbox } from "@/components/ui/checkbox"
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
import { SUPPLIERS, daysToExpiry } from "@/lib/medicines"
import { kigaliDate } from "@/lib/patients"
import type { StoreId } from "@/lib/stores"
import { cn } from "@/lib/utils"
import {
  STOCK_KEYS,
  useMedicines,
  useSupplies,
  type MedicineRow,
  type SupplyRow,
} from "./pharmacy"

type Line = { itemId: string; batchNo: string; expiry: string; qty: string }
const blank = (): Line => ({ itemId: "", batchNo: "", expiry: "", qty: "" })

/** Batches shorter than this get a warning before they are accepted. */
const SHORT_DAYS = 180

/**
 * "Receive a delivery": what is on the supplier's delivery note. Medicines
 * come in batches with an expiry; a store's supplies are only counted.
 */
export function ReceiveDialog({
  kind,
  store,
  onClose,
}: {
  kind: "medicine" | "supply"
  /** For supplies: the store the delivery goes into. */
  store?: StoreId
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const medicines = useMedicines()
  const supplies = useSupplies(store, kind === "supply")
  const items: (MedicineRow | SupplyRow)[] =
    (kind === "medicine" ? medicines.data : supplies.data) ?? []
  const [supplier, setSupplier] = useState<string>(SUPPLIERS[0])
  const [note, setNote] = useState("")
  const [date, setDate] = useState(kigaliDate())
  const [lines, setLines] = useState<Line[]>([blank()])
  const [counted, setCounted] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const medicine = kind === "medicine"

  const setLine = (index: number, next: Partial<Line>) =>
    setLines((current) =>
      current.map((l, i) => (i === index ? { ...l, ...next } : l))
    )

  const filled = lines.filter((l) => l.itemId && Number(l.qty) > 0)
  const units = filled.reduce((n, l) => n + Number(l.qty), 0)
  const effects = filled
    .map((l) => {
      const item = items.find((x) => x.id === l.itemId)
      if (!item) return ""
      const after = item.onHand + Number(l.qty)
      if (item.onHand === 0) {
        const asked = "asked" in item ? item.asked : 0
        return asked
          ? t("pharm.receive.backAsked", { name: item.name, count: asked })
          : t("pharm.receive.back", { name: item.name })
      }
      if (item.onHand < item.min && after >= item.min)
        return t("pharm.receive.noLongerLow", {
          name: item.name,
          from: item.onHand.toLocaleString("en"),
          to: after.toLocaleString("en"),
        })
      return ""
    })
    .filter(Boolean)
    .slice(0, 3)

  async function save() {
    setPending(true)
    setError("")
    try {
      const result = await api<{ lines: number; units: number }>("deliveries", {
        kind,
        store,
        supplier,
        note,
        date,
        lines: lines.filter((l) => l.itemId || l.qty || l.batchNo),
      })
      for (const key of STOCK_KEYS)
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(
        t("pharm.receive.done", {
          count: result.lines,
          units: result.units.toLocaleString("en"),
        })
      )
      onClose()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  const cols = medicine
    ? "sm:grid-cols-[2fr_1fr_1.5fr_0.8fr_32px]"
    : "sm:grid-cols-[3fr_1fr_32px]"

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("pharm.receive.title")}</DialogTitle>
          <DialogDescription>{t("pharm.receive.hint")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
          <Field label={t("pharm.receive.supplier")}>
            <OptionSelect
              className="border-input bg-card"
              value={supplier}
              onChange={setSupplier}
              options={SUPPLIERS.map((s) => ({
                value: s,
                label: t(`pharm.supplier.${s}`),
              }))}
            />
          </Field>
          <Field label={t("pharm.receive.note")}>
            <Input
              className="border-input bg-card"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          <Field label={t("pharm.receive.on")}>
            <DatePicker
              value={date}
              maxDate={new Date(kigaliDate())}
              onChange={setDate}
            />
          </Field>
        </div>

        <div className="flex flex-col gap-2">
          <div
            className={cn(
              "hidden gap-2 px-0.5 text-xs text-muted-foreground sm:grid",
              cols
            )}
          >
            <span>
              {t(medicine ? "pharm.receive.medicine" : "pharm.receive.item")}
            </span>
            {medicine && <span>{t("pharm.prepare.batch")}</span>}
            {medicine && <span>{t("pharm.prepare.expires")}</span>}
            <span>{t("pharm.prepare.quantity")}</span>
            <span />
          </div>
          {lines.map((l, index) => {
            const days = l.expiry ? daysToExpiry(l.expiry) : Infinity
            const short = medicine && days >= 0 && days < SHORT_DAYS
            return (
              <div key={index} className="flex flex-col gap-1">
                <div className={cn("grid items-center gap-2", cols)}>
                  <OptionSelect
                    className="border-input bg-card"
                    aria-label={t(
                      medicine ? "pharm.receive.medicine" : "pharm.receive.item"
                    )}
                    value={l.itemId}
                    placeholder={t("pharm.receive.pick")}
                    onChange={(itemId) => setLine(index, { itemId })}
                    options={items.map((x) => ({ value: x.id, label: x.name }))}
                  />
                  {medicine && (
                    <Input
                      className="border-input bg-card"
                      aria-label={t("pharm.prepare.batch")}
                      value={l.batchNo}
                      onChange={(e) =>
                        setLine(index, { batchNo: e.target.value })
                      }
                    />
                  )}
                  {medicine && (
                    <MonthPicker
                      aria-label={t("pharm.prepare.expires")}
                      value={l.expiry}
                      fromYear={new Date().getFullYear()}
                      toYear={new Date().getFullYear() + 10}
                      className={cn(short && "border-brand-gold font-semibold")}
                      onChange={(expiry) => setLine(index, { expiry })}
                    />
                  )}
                  <Input
                    className="border-input bg-card"
                    type="number"
                    min={1}
                    aria-label={t("pharm.prepare.quantity")}
                    value={l.qty}
                    onChange={(e) => setLine(index, { qty: e.target.value })}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    className="rounded-full"
                    aria-label={t("pharm.receive.removeLine")}
                    disabled={lines.length === 1}
                    onClick={() =>
                      setLines((current) =>
                        current.filter((_, i) => i !== index)
                      )
                    }
                  >
                    <X />
                  </Button>
                </div>
                {short && (
                  <span className="px-0.5 text-xs text-[#6b5c2e] dark:text-brand-gold">
                    {t("pharm.receive.short", {
                      count: Math.max(1, Math.round(days / 30)),
                    })}
                  </span>
                )}
              </div>
            )
          })}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start rounded-full border-dashed border-brand-gold"
            onClick={() => setLines((current) => [...current, blank()])}
          >
            <Plus />
            {t("pharm.receive.addLine")}
          </Button>
        </div>

        <div className="flex flex-col gap-1 rounded-xl bg-muted/60 px-4 py-3 text-[13px]">
          <span className="font-semibold">
            {t("pharm.receive.summary", {
              count: filled.length,
              units: units.toLocaleString("en"),
            })}
          </span>
          {effects.length > 0 && (
            <span className="text-muted-foreground">{effects.join(" ")}</span>
          )}
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 text-[13px]">
          <Checkbox
            className="mt-0.5"
            checked={counted}
            onCheckedChange={(checked) => setCounted(!!checked)}
          />
          {t("pharm.receive.counted")}
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <DialogFooter>
          <Button variant="outline" className="rounded-full" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            className="rounded-full"
            disabled={!counted || pending}
            onClick={() => void save()}
          >
            {t("pharm.receive.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
