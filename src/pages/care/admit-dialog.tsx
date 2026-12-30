import { useState, type FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { X } from "lucide-react"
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
import { Textarea } from "@/components/ui/textarea"
import { doctorName, useDoctors } from "@/lib/doctors"
import { api, errorText } from "@/lib/hms-api"
import { cn } from "@/lib/utils"
import {
  PatientPicker,
  PatientSummary,
  type PickedPatient,
} from "@/pages/intake/intake-form-dialog"
import { useWards, type Admission } from "./care"
import { unitLabel } from "@/lib/departments"
import { ageOnDate, kigaliDate, usePatient } from "@/lib/patients"

/**
 * Give a bed: to a doctor's request (`request`), or straight from the
 * front desk when no request exists (then a patient and a reason are needed).
 */
export function AdmitDialog({
  request,
  moving,
  start,
  onClose,
}: {
  request?: Admission
  /** Move `request`, already in a bed, to another one. */
  moving?: boolean
  /** A bed picked already, from the bed map. */
  start?: { ward: string; bed: number }
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const wards = useWards()
  const doctors = useDoctors()
  const [patient, setPatient] = useState<PickedPatient | undefined>()
  const [ward, setWard] = useState(start?.ward ?? request?.ward ?? "")
  const [bed, setBed] = useState<number | undefined>(start?.bed)
  const [doctorId, setDoctorId] = useState(request?.doctorId?.toString() ?? "")
  const [expectedDays, setExpectedDays] = useState("")
  const [reason, setReason] = useState("")
  const [note, setNote] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const chosen = wards.data?.find((w) => w.id === ward)
  const person = usePatient(request?.patientId ?? patient?.id)
  const age = ageOnDate(person.data?.dateOfBirth ?? "", kigaliDate())
  const childrenWard = wards.data?.find((w) => w.kind === "children")
  const childHint =
    age !== undefined &&
    age < 15 &&
    !!chosen &&
    !!childrenWard &&
    chosen.kind !== "children"

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!request && !patient) return setError(t("care.admit.pickPatient"))
    if (!chosen) return setError(t("care.admit.pickWard"))
    if (!bed) return setError(t("care.admit.pickBed"))
    setPending(true)
    setError("")
    const extra = {
      doctorId: doctorId ? Number(doctorId) : undefined,
      expectedDays: expectedDays ? Number(expectedDays) : undefined,
      note,
    }
    try {
      if (request && moving)
        await api(`admissions/${request.id}/move`, { ward, bed })
      else if (request)
        await api(`admissions/${request.id}/admit`, { ward, bed, ...extra })
      else
        await api("admissions", {
          patientId: patient!.id,
          ward,
          bed,
          reason,
          ...extra,
        })
      for (const key of ["admissions", "wards", "stay"])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(
        t(moving ? "care.admit.moved" : "care.admit.done", {
          name: request?.patientName ?? patient!.name,
          ward: chosen.name,
          bed,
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
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {request && moving
                ? t("care.admit.moveTitle", { name: request.patientName })
                : request
                  ? t("care.admit.titleFor", { name: request.patientName })
                  : t("care.admit.title")}
            </DialogTitle>
            <DialogDescription>
              {request && moving
                ? t("care.admit.nowIn", {
                    ward: unitLabel(request.wardName),
                    bed: request.bed,
                  })
                : request
                  ? [
                      request.requestedByName &&
                        t("care.admit.requestedBy", {
                          name: request.requestedByName,
                        }),
                      request.reason,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : t("care.admit.directHint")}
            </DialogDescription>
          </DialogHeader>

          {!request &&
            (patient ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
                <PatientSummary patient={patient} />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("care.admit.changePatient")}
                  onClick={() => setPatient(undefined)}
                >
                  <X />
                </Button>
              </div>
            ) : (
              <PatientPicker onPick={setPatient} />
            ))}

          <Field label={t("care.admit.ward")} required>
            <div
              role="radiogroup"
              aria-label={t("care.admit.ward")}
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {(wards.data ?? []).map((w) => {
                const free = w.free
                const shut = !w.open && !(moving && request?.ward === w.id)
                return (
                  <button
                    key={w.id}
                    type="button"
                    role="radio"
                    aria-checked={ward === w.id}
                    disabled={free === 0 || shut}
                    onClick={() => {
                      setWard(w.id)
                      setBed(undefined)
                    }}
                    className={cn(
                      "flex flex-col items-start rounded-xl border px-3 py-2 text-left disabled:opacity-50",
                      ward === w.id
                        ? "border-primary bg-brand-50 ring-1 ring-primary dark:bg-primary/15"
                        : "hover:bg-muted"
                    )}
                  >
                    <span className="text-sm font-medium">
                      {unitLabel(w.name)}
                    </span>
                    <span
                      className={cn(
                        "text-xs",
                        free === 0 || shut
                          ? "text-destructive"
                          : "text-muted-foreground"
                      )}
                    >
                      {shut
                        ? t("wards.notTaking")
                        : t("care.admit.free", { count: free })}
                    </span>
                  </button>
                )
              })}
            </div>
            {childHint && (
              <p className="text-xs text-muted-foreground">
                {t("care.admit.childHint", {
                  ward: unitLabel(childrenWard.name),
                })}
              </p>
            )}
          </Field>

          {chosen && (
            <Field label={t("care.admit.bed")} required>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-10">
                {Array.from({ length: chosen.beds }, (_, i) => i + 1).map(
                  (n) => {
                    const taken =
                      chosen.taken.includes(n) ||
                      chosen.cleaning.includes(n) ||
                      chosen.closed.includes(n)
                    return (
                      <button
                        key={n}
                        type="button"
                        disabled={taken}
                        title={
                          chosen.cleaning.includes(n)
                            ? t("wards.state.cleaning")
                            : chosen.closed.includes(n)
                              ? t("wards.state.closed")
                              : undefined
                        }
                        aria-pressed={bed === n}
                        aria-label={t("care.admit.bedN", { n })}
                        onClick={() => setBed(n)}
                        className={cn(
                          "h-9 rounded-lg border text-sm font-medium tabular-nums",
                          taken
                            ? "cursor-not-allowed border-transparent bg-muted text-muted-foreground/50 line-through"
                            : bed === n
                              ? "border-primary bg-primary text-primary-foreground"
                              : "hover:bg-muted"
                        )}
                      >
                        {n}
                      </button>
                    )
                  }
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {t("care.admit.bedHint")}
              </p>
            </Field>
          )}

          {!moving && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("care.admit.doctor")}>
                  <OptionSelect
                    value={doctorId}
                    onChange={setDoctorId}
                    placeholder={t("care.admit.anyDoctor")}
                    options={(doctors.data ?? []).map((d) => ({
                      value: String(d.id),
                      label: doctorName(d),
                    }))}
                  />
                </Field>
                <Field label={t("care.admit.stay")}>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={365}
                      className="w-28"
                      value={expectedDays}
                      onChange={(e) =>
                        setExpectedDays(e.target.value.replace(/\D/g, ""))
                      }
                      placeholder={t("care.admit.stayUnknown")}
                    />
                    <span className="text-sm text-muted-foreground">
                      {t("care.admit.stayUnit", {
                        count: Number(expectedDays) || 2,
                      })}
                    </span>
                  </div>
                </Field>
              </div>

              {!request && (
                <Field label={t("care.admit.reason")} required>
                  <Input
                    maxLength={300}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </Field>
              )}
              <Field label={t("care.admit.note")}>
                <Textarea
                  rows={2}
                  maxLength={1000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </Field>
            </>
          )}

          {error && <ErrorNote>{error}</ErrorNote>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending
                ? t("common.saving")
                : bed && chosen
                  ? t(moving ? "care.admit.moveTo" : "care.admit.submitBed", {
                      ward: chosen.name,
                      bed,
                    })
                  : t("care.admit.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
