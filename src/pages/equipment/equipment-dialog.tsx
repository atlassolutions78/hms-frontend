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
import { PLACES, type EquipmentGroup } from "@/lib/stores"
import { EQUIPMENT_KEYS, type EquipmentItem } from "./equipment"

/** "Add equipment", or editing one: its name, serial number and where it
 *  is. Its condition is changed straight from the list. */
export function EquipmentDialog({
  group,
  item,
  onClose,
}: {
  group: EquipmentGroup
  /** The item being edited; none when adding. */
  item?: EquipmentItem
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [name, setName] = useState(item?.name ?? "")
  const [serial, setSerial] = useState(item?.serial ?? "")
  const [place, setPlace] = useState<string>(item?.place ?? "")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || !place) return setError(t("equip.form.required"))
    setPending(true)
    setError("")
    try {
      const saved = await api<EquipmentItem>(
        item ? `equipment/${item.id}` : "equipment",
        item ? { name, serial, place } : { group, name, serial, place },
        item ? "PATCH" : "POST"
      )
      for (const key of EQUIPMENT_KEYS)
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(
        t(item ? "equip.toast.saved" : "equip.toast.added", {
          code: saved.code,
          name: saved.name,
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
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {item
                ? t("equip.form.editTitle", { code: item.code })
                : t("equip.form.addTitle")}
            </DialogTitle>
            <DialogDescription>
              {item
                ? t(`equip.group.${group}`)
                : t("equip.form.addHint", {
                    group: t(`equip.group.${group}`),
                  })}
            </DialogDescription>
          </DialogHeader>
          <Field label={t("equip.col.name")} required>
            <Input
              className="border-input bg-card"
              autoFocus
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("equip.col.serial")}>
              <Input
                className="border-input bg-card"
                maxLength={60}
                value={serial}
                onChange={(e) => setSerial(e.target.value)}
              />
            </Field>
            <Field label={t("equip.col.place")} required>
              <OptionSelect
                className="border-input bg-card"
                value={place}
                onChange={setPlace}
                placeholder={t("pharm.receive.pick")}
                options={PLACES.map((p) => ({
                  value: p,
                  label: t(`equip.place.${p}`),
                }))}
              />
            </Field>
          </div>
          {!item && (
            <p className="text-xs text-muted-foreground">
              {t("equip.form.startsWorking")}
            </p>
          )}
          {error && <ErrorNote>{error}</ErrorNote>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending
                ? t("common.saving")
                : item
                  ? t("equip.form.save")
                  : t("equip.form.add")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
