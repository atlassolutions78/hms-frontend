import { useId, useState } from "react"
import { X } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Field } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { OFTEN, quantityFor } from "@/lib/medicines"
import { cn } from "@/lib/utils"
import {
  howText,
  nameWithForm,
  oftenLabel,
  unitCount,
  useMedicines,
  type MedicineRow,
} from "./pharmacy"

/** A medicine as the doctor writes it: picked from the list, or by hand. */
export type PickedMedicine = {
  outside?: boolean
  medicineId?: string
  medicine: string
  dose: string
  often: string
  days: string
}

const chip =
  "rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"

/** The stock chip in the list: in stock, low, or out. */
function stockChip(t: ReturnType<typeof useTranslation>["t"], m: MedicineRow) {
  if (m.onHand === 0) return { text: t("pharm.pick.out"), red: true }
  if (m.onHand < m.min)
    return {
      text: t("pharm.pick.low", {
        count: m.onHand,
        n: m.onHand.toLocaleString(),
      }),
      red: false,
    }
  return {
    text: t("pharm.pick.inStock", {
      count: m.onHand,
      n: m.onHand.toLocaleString(),
    }),
    red: false,
  }
}

/** What a written line will meet at the pharmacy. */
function rowStock(
  t: ReturnType<typeof useTranslation>["t"],
  row: PickedMedicine,
  m: MedicineRow | undefined,
  ward: boolean
) {
  if (row.outside) return { text: t("pharm.pick.external"), red: true }
  if (!m) return { text: t("pharm.pick.notListed"), red: true }
  if (m.onHand === 0) return { text: t("pharm.pick.outBuys"), red: true }
  const qty = quantityFor(m, row.often, ward ? 3 : Number(row.days) || 1)
  if (qty > m.onHand)
    return {
      text: t("pharm.pick.only", {
        count: m.onHand,
        n: m.onHand.toLocaleString(),
      }),
      red: true,
    }
  return { text: t("pharm.pick.inStockShort"), red: false }
}

/** The medicines written so far, with what the pharmacy has of each. */
export function PickedRows({
  rows,
  onRemove,
  ward = false,
}: {
  rows: PickedMedicine[]
  onRemove?: (index: number) => void
  ward?: boolean
}) {
  const { t } = useTranslation()
  const medicines = useMedicines()
  if (!rows.length) return null
  return (
    <div className="flex flex-col">
      {rows.map((row, index) => {
        const m = medicines.data?.find((x) => x.id === row.medicineId)
        const stock = rowStock(t, row, m, ward)
        const qty = m && quantityFor(m, row.often, Number(row.days) || 1)
        return (
          <div
            key={`${row.medicine}-${index}`}
            className="flex items-center gap-3 border-t py-3"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-semibold">
                {m ? nameWithForm(t, m.name, m.form) : row.medicine}
              </span>
              <span className="text-xs text-muted-foreground">
                {howText(t, row)}
              </span>
            </div>
            {qty !== undefined && (
              <span className="text-[13px] whitespace-nowrap">
                {unitCount(t, m?.form, qty)}
              </span>
            )}
            <span
              className={cn(
                chip,
                stock.red
                  ? "bg-destructive/10 text-destructive"
                  : "bg-muted text-brand-800"
              )}
            >
              {stock.text}
            </span>
            {onRemove && (
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                className="rounded-full"
                aria-label={t("pharm.pick.remove", { name: row.medicine })}
                onClick={() => onRemove(index)}
              >
                <X />
              </Button>
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * The doctor's "Add a medicine" box: search the pharmacy's list (with its
 * stock), then dose, how often and days; the amount to give is worked out.
 * Something not on the list can be written in by hand: the patient buys it.
 * `ward`: for the ward chart, where the pharmacy sends 3 days at a time.
 */
export function MedicineEntry({
  onAdd,
  ward = false,
  addLabel,
  onCancel,
}: {
  onAdd: (row: PickedMedicine) => void | Promise<void>
  ward?: boolean
  addLabel?: string
  onCancel?: () => void
}) {
  const { t } = useTranslation()
  const medicines = useMedicines()
  const listId = useId()
  const [query, setQuery] = useState("")
  const [picked, setPicked] = useState<MedicineRow>()
  const [byHand, setByHand] = useState(false)
  const [dose, setDose] = useState("")
  const [often, setOften] = useState<string>(OFTEN[2])
  const [days, setDays] = useState("5")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  const needle = query.trim().toLowerCase()
  const matches =
    picked || byHand || !needle
      ? []
      : (medicines.data ?? [])
          .filter((m) => m.name.toLowerCase().includes(needle))
          .slice(0, 5)
  const dayCount = ward ? 3 : Math.max(1, Number(days) || 1)
  const qty = picked && quantityFor(picked, often, dayCount)

  function choose(m: MedicineRow) {
    setPicked(m)
    setByHand(false)
    setQuery(m.name)
    setDose(m.dose)
    setError("")
  }

  function clear() {
    setQuery("")
    setPicked(undefined)
    setByHand(false)
    setDose("")
    setOften(OFTEN[2])
    setDays("5")
    setError("")
  }

  async function add() {
    if (!picked && !byHand) return setError(t("pharm.pick.pickFirst"))
    if (!dose.trim()) return setError(t("pharm.pick.doseFirst"))
    if (!ward && !(Number(days) >= 1))
      return setError(t("pharm.pick.daysFirst"))
    setPending(true)
    try {
      await onAdd({
        medicineId: picked?.id,
        medicine: picked?.name ?? query.trim(),
        dose: dose.trim(),
        often,
        days: ward ? "" : String(Number(days)),
      })
      clear()
    } catch {
      // the caller shows its own error
    } finally {
      setPending(false)
    }
  }

  let warn = ""
  let red = false
  if (byHand) {
    warn = t("pharm.pick.warnByHand")
    red = true
  } else if (picked && qty !== undefined) {
    if (picked.onHand === 0) {
      warn = t("pharm.pick.warnOut")
      red = true
    } else if (qty > picked.onHand) {
      warn = t("pharm.pick.warnShort", { count: picked.onHand })
      red = true
    } else warn = t(ward ? "pharm.pick.workedOutWard" : "pharm.pick.workedOut")
  }

  return (
    <div className="flex flex-col gap-3.5 rounded-2xl border bg-muted/30 p-4">
      <span className="text-[13px] font-semibold">
        {t("care.visit.addMedicine")}
      </span>
      <Field label={t("pharm.pick.medicine")}>
        <Input
          className="border-input bg-card"
          value={query}
          role="combobox"
          aria-expanded={matches.length > 0}
          aria-controls={listId}
          placeholder={t("pharm.pick.typeName")}
          onChange={(e) => {
            setQuery(e.target.value)
            setPicked(undefined)
            setByHand(false)
          }}
        />
      </Field>
      {needle && !picked && !byHand && (
        <div
          id={listId}
          role="listbox"
          aria-label={t("pharm.pick.list")}
          className="flex flex-col overflow-hidden rounded-xl border bg-card"
        >
          {matches.map((m) => {
            const stock = stockChip(t, m)
            return (
              <button
                key={m.id}
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => choose(m)}
                className="flex items-center justify-between gap-3 border-t px-3.5 py-2.5 text-left first:border-t-0 hover:bg-muted"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium">{m.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {t(`pharm.form.${m.form}`)}
                  </span>
                </span>
                <span
                  className={cn(
                    chip,
                    stock.red
                      ? "bg-destructive/10 text-destructive"
                      : "bg-muted text-brand-800"
                  )}
                >
                  {stock.text}
                </span>
              </button>
            )
          })}
          {!matches.length && (
            <p className="px-3.5 py-3 text-[13px] text-muted-foreground">
              {t("pharm.pick.notOnList")}{" "}
              <button
                type="button"
                className="text-primary underline"
                onClick={() => {
                  setByHand(true)
                  setError("")
                }}
              >
                {t("pharm.pick.byHand")}
              </button>
              {t("pharm.pick.buysOutside")}
            </p>
          )}
        </div>
      )}
      <div
        className={cn(
          "grid items-end gap-3",
          ward
            ? "sm:grid-cols-[1fr_1fr_140px]"
            : "sm:grid-cols-[1fr_1fr_110px_140px]"
        )}
      >
        <Field label={t("care.visit.med.dose")}>
          <Input
            className="border-input bg-card"
            value={dose}
            placeholder={t("care.visit.medHint.dose")}
            onChange={(e) => setDose(e.target.value)}
          />
        </Field>
        <Field label={t("care.visit.med.often")}>
          <OptionSelect
            className="border-input bg-card"
            value={often}
            onChange={setOften}
            options={OFTEN.map((o) => ({ value: o, label: oftenLabel(t, o) }))}
          />
        </Field>
        {!ward && (
          <Field label={t("care.visit.med.days")}>
            <Input
              className="border-input bg-card"
              type="number"
              min={1}
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
          </Field>
        )}
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">
            {t(ward ? "pharm.pick.toSend" : "pharm.pick.toGive")}
          </span>
          <span className="flex h-9 items-center rounded-lg bg-muted px-3 text-sm font-semibold text-brand-800">
            {qty !== undefined
              ? unitCount(t, picked?.form, qty)
              : byHand
                ? t("pharm.pick.outside")
                : "—"}
          </span>
        </div>
      </div>
      {(error || warn) && (
        <span
          role={error ? "alert" : undefined}
          className={cn(
            "text-xs",
            error || red
              ? "font-semibold text-destructive"
              : "text-muted-foreground"
          )}
        >
          {error || warn}
        </span>
      )}
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          className="rounded-full"
          onClick={onCancel ?? clear}
        >
          {onCancel ? t("common.cancel") : t("common.clear")}
        </Button>
        <Button
          type="button"
          className="rounded-full"
          disabled={pending}
          onClick={() => void add()}
        >
          {addLabel ?? t("pharm.pick.add")}
        </Button>
      </div>
    </div>
  )
}
