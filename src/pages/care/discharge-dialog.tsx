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
import { Textarea } from "@/components/ui/textarea"
import { api, errorText } from "@/lib/hms-api"
import {
  MedicineEntry,
  PickedRows,
  type PickedMedicine,
} from "@/pages/pharmacy/medicine-picker"
import type { Admission } from "./care"
import { unitLabel } from "@/lib/departments"

const NONE = "none"
const FOLLOW_UP_DAYS = [7, 14, 28]

/** Close a stay: what was done, what to take home, and when to come back. */
export function DischargeDialog({
  admission,
  onClose,
  onDone,
}: {
  admission: Pick<
    Admission,
    "id" | "patientName" | "wardName" | "bed" | "doctorId"
  >
  onClose: () => void
  onDone?: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [summary, setSummary] = useState("")
  const [homeMeds, setHomeMeds] = useState<PickedMedicine[]>([])
  const [followUp, setFollowUp] = useState(admission.doctorId ? "7" : NONE)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!summary.trim()) return setError(t("care.discharge.required"))
    setPending(true)
    setError("")
    try {
      await api(`admissions/${admission.id}/discharge`, {
        summary,
        homeMeds,
        followUpDays: followUp === NONE ? undefined : Number(followUp),
      })
      for (const key of [
        "admissions",
        "wards",
        "stay",
        "appointments",
        "prescriptions",
      ])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(
        t("care.discharge.done", {
          name: admission.patientName,
          ward: unitLabel(admission.wardName),
          bed: admission.bed,
        })
      )
      onClose()
      onDone?.()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {t("care.discharge.title", { name: admission.patientName })}
            </DialogTitle>
            <DialogDescription>
              {t("care.discharge.description", {
                ward: unitLabel(admission.wardName),
                bed: admission.bed,
              })}
            </DialogDescription>
          </DialogHeader>
          <Field label={t("care.discharge.summary")} required>
            <Textarea
              rows={4}
              maxLength={2000}
              placeholder={t("care.discharge.placeholder")}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </Field>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">
              {t("care.discharge.homeMedicines")}
            </span>
            <PickedRows
              rows={homeMeds}
              onRemove={(index) =>
                setHomeMeds((rows) => rows.filter((_, i) => i !== index))
              }
            />
            <MedicineEntry
              onAdd={(row) => setHomeMeds((rows) => [...rows, row])}
            />
            {homeMeds.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {t("pharm.pick.homeToPharmacy")}
              </p>
            )}
          </div>
          <Field label={t("care.discharge.followUp")}>
            <OptionSelect
              value={followUp}
              onChange={setFollowUp}
              options={[
                { value: NONE, label: t("care.discharge.noFollowUp") },
                ...(admission.doctorId
                  ? FOLLOW_UP_DAYS.map((d) => ({
                      value: String(d),
                      label: t("care.discharge.followUpIn", { count: d }),
                    }))
                  : []),
              ]}
            />
          </Field>
          {error && <ErrorNote>{error}</ErrorNote>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? t("common.saving") : t("care.discharge.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
