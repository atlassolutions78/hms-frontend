import { useState, type FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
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
import { api, errorText } from "@/lib/hms-api"
import { FORMS, GROUPS, SUPPLY_UNITS } from "@/lib/medicines"
import type { StoreId } from "@/lib/stores"
import { REASONS, STOCK_KEYS, useSupplies } from "./pharmacy"

/** "Add a medicine" or "Add an item": a new line on the pharmacy's list. */
export function AddItemDialog({
  kind,
  store,
  onClose,
}: {
  kind: "medicine" | "supply"
  /** For a supply: the store it is kept in. */
  store?: StoreId
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const medicine = kind === "medicine"
  const [name, setName] = useState("")
  const [form, setForm] = useState<string>(FORMS[0])
  const [group, setGroup] = useState<string>(GROUPS[0])
  const [dose, setDose] = useState("")
  const [perDose, setPerDose] = useState("1")
  const [unit, setUnit] = useState<string>(SUPPLY_UNITS[0])
  const [min, setMin] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function submit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError("")
    try {
      await api(
        medicine ? "medicines" : "supplies",
        medicine
          ? {
              name,
              form,
              group,
              dose,
              perDose: Number(perDose),
              min: Number(min),
            }
          : { name, unit, min: Number(min), store }
      )
      for (const key of STOCK_KEYS)
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(t("pharm.add.done", { name: name.trim() }))
      onClose()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {t(medicine ? "pharm.add.medicine" : "pharm.add.item")}
            </DialogTitle>
            <DialogDescription>
              {t(medicine ? "pharm.add.medicineHint" : "pharm.add.itemHint")}
            </DialogDescription>
          </DialogHeader>
          <Field
            label={t(medicine ? "pharm.add.nameStrength" : "pharm.add.name")}
            required
          >
            <Input
              className="border-input bg-card"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          {medicine ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("pharm.add.form")}>
                  <OptionSelect
                    className="border-input bg-card"
                    value={form}
                    onChange={setForm}
                    options={FORMS.map((f) => ({
                      value: f,
                      label: t(`pharm.form.${f}`),
                    }))}
                  />
                </Field>
                <Field label={t("pharm.add.group")}>
                  <OptionSelect
                    className="border-input bg-card"
                    value={group}
                    onChange={setGroup}
                    options={GROUPS.map((g) => ({
                      value: g,
                      label: t(`pharm.group.${g}`),
                    }))}
                  />
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label={t("pharm.add.dose")}>
                  <Input
                    className="border-input bg-card"
                    value={dose}
                    placeholder="500 mg"
                    onChange={(e) => setDose(e.target.value)}
                  />
                </Field>
                <Field label={t("pharm.add.perDose")}>
                  <Input
                    className="border-input bg-card"
                    type="number"
                    min={0}
                    value={perDose}
                    onChange={(e) => setPerDose(e.target.value)}
                  />
                </Field>
                <Field label={t("pharm.add.min")} required>
                  <Input
                    className="border-input bg-card"
                    type="number"
                    min={0}
                    value={min}
                    onChange={(e) => setMin(e.target.value)}
                  />
                </Field>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("pharm.add.stockNote")}
              </p>
            </>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("pharm.add.unit")}>
                <OptionSelect
                  className="border-input bg-card"
                  value={unit}
                  onChange={setUnit}
                  options={SUPPLY_UNITS.map((u) => ({
                    value: u,
                    label: t(`pharm.supplyUnit.${u}`),
                  }))}
                />
              </Field>
              <Field label={t("pharm.add.min")} required>
                <Input
                  className="border-input bg-card"
                  type="number"
                  min={0}
                  value={min}
                  onChange={(e) => setMin(e.target.value)}
                />
              </Field>
            </div>
          )}
          {error && <ErrorNote>{error}</ErrorNote>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {t("pharm.add.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** "Adjust stock" for one of a store's items: the count, and why it
 *  changed. */
export function AdjustSupplyDialog({
  store,
  onClose,
}: {
  store: StoreId
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const supplies = useSupplies(store)
  const [itemId, setItemId] = useState("")
  const [counted, setCounted] = useState("")
  const [reason, setReason] = useState<string>(REASONS[0])
  const [note, setNote] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const item = supplies.data?.find((s) => s.id === itemId)
  const diff = item && counted !== "" ? Number(counted) - item.onHand : 0

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!item) return setError(t("pharm.adjust.pickItem"))
    setPending(true)
    setError("")
    try {
      await api(`supplies/${item.id}/adjust`, { counted, reason, note })
      for (const key of STOCK_KEYS)
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(t("pharm.adjust.done", { name: item.name }))
      onClose()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("pharm.adjust.title")}</DialogTitle>
            <DialogDescription>{t("pharm.adjust.hint")}</DialogDescription>
          </DialogHeader>
          <Field label={t("pharm.receive.item")}>
            <OptionSelect
              className="border-input bg-card"
              value={itemId}
              placeholder={t("pharm.receive.pick")}
              onChange={setItemId}
              options={(supplies.data ?? []).map((s) => ({
                value: s.id,
                label: `${s.name} · ${s.onHand.toLocaleString("en")}`,
              }))}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("pharm.adjust.counted")}>
              <Input
                className="border-input bg-card"
                type="number"
                min={0}
                value={counted}
                onChange={(e) => setCounted(e.target.value)}
              />
            </Field>
            <Field label={t("pharm.adjust.reason")}>
              <OptionSelect
                className="border-input bg-card"
                value={reason}
                onChange={setReason}
                options={REASONS.map((r) => ({
                  value: r,
                  label: t(`pharm.reason.${r}`),
                }))}
              />
            </Field>
          </div>
          <Field label={t("pharm.adjust.note")}>
            <Input
              className="border-input bg-card"
              value={note}
              placeholder={t("pharm.adjust.noteHint")}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          {diff !== 0 && (
            <span className="text-xs font-semibold text-destructive">
              {t(diff < 0 ? "pharm.adjust.fewer" : "pharm.adjust.more", {
                count: Math.abs(diff),
              })}
            </span>
          )}
          {error && <ErrorNote>{error}</ErrorNote>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {t("pharm.adjust.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
