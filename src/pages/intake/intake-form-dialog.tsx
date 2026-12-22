import { AuthContext } from "@/lib/auth"
import { requiresTriage, EMERGENCY } from "./departments"
import { useContext, useState, type FormEvent } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { parseISO } from "date-fns"
import { X } from "lucide-react"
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
import { useDebouncedValue } from "@/hooks/use-debounced-value"
import {
  bookableDepartments,
  doctorName,
  doctorsIn,
  useDoctors,
} from "@/lib/doctors"
import { api, errorText, type Patient } from "@/lib/hms-api"
import { fullName, patientNumber } from "@/lib/patients"
import { kigaliDate, kigaliMinutes, type Slot } from "@/lib/schedule"
import { cn } from "@/lib/utils"
import { ticketPreview, useTodayQueue } from "@/pages/queue/queue"
import { DEPARTMENTS } from "./departments"
import type { IntakeEntry, IntakeMode } from "./intake"

/** Who the booking or check-in is for. */
export type PickedPatient = { id: string; name: string; number: number }

/** What a click on the calendar fills in. */
export type BookingPreset = {
  department?: string
  doctorId?: number
  date?: string
  startsAt?: string
}

/** The doctor select's "Any available doctor" choice. */
const ANY_DOCTOR = "any"

const dayLabel = new Intl.DateTimeFormat(undefined, {
  timeZone: "Africa/Kigali",
  weekday: "short",
  day: "numeric",
  month: "short",
})

/**
 * Booking an appointment, rescheduling one, or checking a walk-in into the
 * queue: one dialog. Opened from a patient's record it already knows the
 * patient; from the list it asks for one first. A booking picks a
 * department, a doctor if the patient wants one (else any available doctor)
 * and one of the free times (src/lib/schedule.ts has the rules).
 */
export function IntakeFormDialog({
  mode,
  open,
  onOpenChange,
  patient: initialPatient,
  editing,
  preset,
}: {
  mode: IntakeMode
  open: boolean
  onOpenChange: (open: boolean) => void
  patient?: PickedPatient
  /** The appointment being rescheduled. */
  editing?: IntakeEntry
  preset?: BookingPreset
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const appointments = mode === "appointments"
  const fixed =
    editing &&
    ({
      id: editing.patientId,
      name: editing.patientName,
      number: editing.patientNumber,
    } satisfies PickedPatient)
  const [picked, setPicked] = useState<PickedPatient | undefined>(
    fixed ?? initialPatient
  )
  const today = kigaliDate(new Date())
  const [department, setDepartment] = useState(
    preset?.department ?? editing?.department ?? ""
  )
  // "" is any available doctor.
  const [doctorId, setDoctorId] = useState(
    String(preset?.doctorId ?? editing?.doctorId ?? "")
  )
  const [date, setDate] = useState(
    preset?.date ??
      (editing?.startsAt && kigaliDate(editing.startsAt) >= today
        ? kigaliDate(editing.startsAt)
        : today)
  )
  // Rescheduling keeps the booked time picked while its day is shown.
  const [startsAt, setStartsAt] = useState(
    preset?.startsAt ??
      (editing?.startsAt && kigaliDate(editing.startsAt) === date
        ? new Date(editing.startsAt).toISOString()
        : "")
  )
  const [reason, setReason] = useState(editing?.reason ?? "")
  // A walk-in: urgent ones go to the top of the list, with a reason.
  const auth = useContext(AuthContext)
  const [urgent, setUrgent] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  const doctors = useDoctors()
  const queue = useTodayQueue()
  const preview =
    !appointments && department
      ? ticketPreview(queue.data, doctors.data, department, urgent)
      : undefined
  const departmentDoctors = doctorsIn(doctors.data, department)
  const departments = [
    ...(appointments ? bookableDepartments(doctors.data) : DEPARTMENTS),
  ]
  if (editing && department && !departments.includes(department))
    departments.push(department)

  const slotParams = new URLSearchParams({ department, date })
  if (doctorId) slotParams.set("doctorId", doctorId)
  if (picked) slotParams.set("patientId", picked.id)
  if (editing) slotParams.set("ignore", editing.id)
  const slots = useQuery({
    queryKey: ["slots", slotParams.toString()],
    queryFn: () => api<Slot[]>(`slots?${slotParams}`),
    enabled: appointments && !!department && !!date,
  })

  const title = editing
    ? t("intake.form.reschedule")
    : appointments
      ? t("intake.form.book")
      : t("intake.form.walkIn")
  const chosenDoctor = departmentDoctors.find((d) => String(d.id) === doctorId)
  // A time only counts while it is still free (a calendar click or an old
  // booking may name one that isn't, for this patient or any more).
  const chosen =
    slots.data?.find((slot) => slot.startsAt === startsAt)?.state === "free"
      ? startsAt
      : ""

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!picked) {
      setError(t("intake.form.pickPatientFirst"))
      return
    }
    if (appointments && !chosen) {
      setError(t("intake.form.pickTime"))
      return
    }
    if (!appointments && !department) {
      setError(t("intake.selectDepartment"))
      return
    }
    if (!appointments && urgent && !reason.trim()) {
      setError(t("queue.reasonRequired"))
      return
    }
    const details = appointments
      ? {
          department,
          doctorId: doctorId ? Number(doctorId) : null,
          startsAt: chosen,
          reason: reason.trim() || undefined,
        }
      : { department, urgentReason: urgent ? reason.trim() : undefined }

    setPending(true)
    setError("")
    try {
      if (editing) await api(`appointments/${editing.id}`, details, "PATCH")
      const saved = editing
        ? undefined
        : await api<{ ticket?: string }>(mode, {
            ...details,
            patientId: picked.id,
          })
      for (const key of ["appointments", "queue", "intake-history", "slots"])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(
        editing
          ? t("intake.toast.rescheduled", { name: picked.name })
          : appointments
            ? t("intake.toast.booked", { name: picked.name })
            : t("queue.toast.walkedIn", {
                name: picked.name,
                ticket: saved?.ticket,
              })
      )
      onOpenChange(false)
    } catch (cause) {
      setError(errorText(cause))
      void queryClient.invalidateQueries({ queryKey: ["slots"] })
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {appointments
              ? t("intake.form.bookIntro")
              : t("intake.form.walkInIntro")}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => void submit(event)}
        >
          {picked ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
              <div>
                <div className="text-sm font-medium">{picked.name}</div>
                <div className="font-mono text-xs text-muted-foreground">
                  {patientNumber(picked.number)}
                </div>
              </div>
              {!fixed && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("intake.form.changePatient")}
                  onClick={() => {
                    setPicked(undefined)
                    setStartsAt("")
                  }}
                >
                  <X />
                </Button>
              )}
            </div>
          ) : (
            <PatientPicker onPick={setPicked} />
          )}

          <div className={appointments ? "grid gap-3 sm:grid-cols-2" : ""}>
            <Field label={t("intake.department")} required>
              <OptionSelect
                value={department}
                placeholder={t("intake.selectDepartment")}
                options={departments.map((name) => ({
                  value: name,
                  label: name,
                }))}
                onChange={(next) => {
                  setDepartment(next)
                  if (
                    !doctorsIn(doctors.data, next).some(
                      (d) => String(d.id) === doctorId
                    )
                  )
                    setDoctorId("")
                  setStartsAt("")
                }}
              />
            </Field>
            {appointments && (
              <Field label={t("intake.form.doctorOptional")}>
                <OptionSelect
                  value={doctorId || ANY_DOCTOR}
                  disabled={!department}
                  options={[
                    { value: ANY_DOCTOR, label: t("intake.anyDoctor") },
                    ...departmentDoctors.map((doctor) => ({
                      value: String(doctor.id),
                      label: doctorName(doctor),
                    })),
                  ]}
                  onChange={(next) => {
                    setDoctorId(next === ANY_DOCTOR ? "" : next)
                    setStartsAt("")
                  }}
                />
              </Field>
            )}
          </div>

          {appointments && (
            <>
              {department && !doctorId && (
                <p className="-mt-1 rounded-xl border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  {t("intake.form.anyDoctorHint")}
                </p>
              )}
              <Field
                label={t("intake.form.date")}
                required
                className="sm:w-1/2"
              >
                <DatePicker
                  value={date}
                  minDate={parseISO(today)}
                  onChange={(next) => {
                    setDate(next)
                    setStartsAt("")
                  }}
                />
              </Field>
              {department && date && (
                <SlotPicker
                  slots={slots.data}
                  loading={slots.isPending}
                  error={slots.error}
                  anyDoctor={!doctorId}
                  value={chosen}
                  onChange={setStartsAt}
                />
              )}
              <Field label={t("intake.reason")}>
                <Input
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </Field>
            </>
          )}

          {!appointments && (
            <>
              {department && (
                <p className="text-sm font-medium text-primary">
                  {t(
                    requiresTriage(department)
                      ? "triage.wait"
                      : department === EMERGENCY
                        ? "triage.emergency"
                        : "triage.ready"
                  )}
                </p>
              )}
              {auth?.user.role !== "reception" && (
                <PriorityPicker urgent={urgent} onChange={setUrgent} />
              )}
              {urgent && (
                <Field label={t("queue.reason")} required>
                  <Input
                    maxLength={200}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </Field>
              )}
              {preview && (
                <div className="flex items-center gap-4 rounded-2xl bg-sidebar p-4 text-sidebar-foreground">
                  <div className="flex flex-col items-center rounded-xl border border-dashed border-brand-gold/80 px-3.5 py-1.5">
                    <span className="text-[11px] text-brand-gold">
                      {t("queue.ticket")}
                    </span>
                    <span className="font-mono text-xl font-bold">
                      {preview.ticket}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium">
                      {preview.ahead
                        ? t("queue.preview.ahead", {
                            count: preview.ahead,
                            department,
                          })
                        : t("queue.preview.first", { department })}
                    </span>
                    <span className="text-xs text-sidebar-foreground/75">
                      {preview.minutes === undefined
                        ? t("queue.preview.noDoctor")
                        : t("queue.preview.about", {
                            count: preview.minutes,
                          })}
                    </span>
                  </div>
                </div>
              )}
            </>
          )}

          {error && <ErrorNote>{error}</ErrorNote>}

          <DialogFooter className="items-center">
            {appointments && chosen && (
              <span className="mr-auto text-xs text-muted-foreground">
                {dayLabel.format(new Date(chosen))}, {kigaliTimeLabel(chosen)} ·{" "}
                {chosenDoctor
                  ? doctorName(chosenDoctor)
                  : t("intake.anyDoctor")}
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending
                ? t("common.saving")
                : editing
                  ? t("intake.saveAppointment")
                  : appointments
                    ? t("intake.form.book")
                    : t("intake.checkIn")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Normal or urgent, as two big choices. */
function PriorityPicker({
  urgent,
  onChange,
}: {
  urgent: boolean
  onChange: (urgent: boolean) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{t("queue.priority")}</span>
      <div role="radiogroup" className="grid grid-cols-2 gap-2">
        {[false, true].map((value) => (
          <button
            key={String(value)}
            type="button"
            role="radio"
            aria-checked={urgent === value}
            onClick={() => onChange(value)}
            className={cn(
              "flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2.5 text-left transition-colors",
              urgent === value
                ? "border-primary bg-brand-50 ring-1 ring-primary dark:bg-primary/15"
                : "hover:bg-muted"
            )}
          >
            <span className="text-sm font-medium">
              {value ? t("queue.urgent") : t("queue.normal")}
            </span>
            <span className="text-xs text-muted-foreground">
              {value ? t("queue.urgentHint") : t("queue.normalHint")}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

/** "10:40", in Kigali time. */
function kigaliTimeLabel(value: string) {
  const minutes = kigaliMinutes(value)
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
}

/** The day's times as buttons: free ones can be picked, the rest say why
 *  not. For "any available doctor" each says how many places are left. */
function SlotPicker({
  slots,
  loading,
  error,
  anyDoctor,
  value,
  onChange,
}: {
  slots?: Slot[]
  loading: boolean
  error: unknown
  anyDoctor: boolean
  value: string
  onChange: (startsAt: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium">
          {t("intake.form.freeTimes")}
          <span className="text-destructive"> *</span>
        </span>
        <span className="flex gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="size-2.5 rounded-sm border bg-background" />
            {t("intake.slot.free")}
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2.5 rounded-sm bg-muted" />
            {t("intake.slot.unavailable")}
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2.5 rounded-sm bg-primary" />
            {t("intake.slot.selected")}
          </span>
        </span>
      </div>
      {loading ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("intake.slot.loading")}
        </p>
      ) : error ? (
        <ErrorNote>{errorText(error)}</ErrorNote>
      ) : !slots?.length ? (
        <p className="rounded-xl border border-dashed px-3 py-3 text-sm text-muted-foreground">
          {anyDoctor
            ? t("intake.slot.noneDepartment")
            : t("intake.slot.noneDoctor")}
        </p>
      ) : (
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
          {slots.map((slot) => {
            const selected = slot.startsAt === value
            const free = slot.state === "free"
            return (
              <button
                key={slot.startsAt}
                type="button"
                disabled={!free}
                aria-pressed={selected}
                title={free ? undefined : t(`intake.slot.${slot.state}`)}
                onClick={() => onChange(slot.startsAt)}
                className={cn(
                  "flex flex-col items-center justify-center rounded-xl border text-xs transition-colors",
                  anyDoctor ? "h-11" : "h-9",
                  selected
                    ? "border-primary bg-primary font-semibold text-primary-foreground"
                    : free
                      ? "bg-background hover:border-primary/50 hover:bg-accent"
                      : "cursor-not-allowed border-transparent bg-muted text-muted-foreground"
                )}
              >
                <span className={cn(!free && "line-through")}>{slot.time}</span>
                {anyDoctor && (
                  <span className="text-[10px] opacity-80">
                    {slot.state === "past"
                      ? t("intake.slot.past")
                      : slot.state === "full"
                        ? t("intake.slot.full")
                        : slot.state === "clash"
                          ? t("intake.slot.busy")
                          : t("intake.slot.left", { count: slot.left })}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Finding the patient: the same search as the Patients list, as you type. */
export function PatientPicker({
  onPick,
}: {
  onPick: (patient: PickedPatient) => void
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState("")
  const query = useDebouncedValue(search.trim())
  const results = useQuery({
    queryKey: ["patients", query],
    queryFn: () => api<Patient[]>(`patients?q=${encodeURIComponent(query)}`),
    enabled: !!query,
  })

  return (
    <Field label={t("intake.col.patient")} required>
      <div className="flex flex-col gap-1">
        <Input
          type="search"
          autoFocus
          autoComplete="off"
          placeholder={t("patients.searchPlaceholder")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {!!query && (
          <div className="max-h-56 overflow-y-auto rounded-xl border text-sm">
            {results.isPending && (
              <p role="status" className="px-3 py-2 text-muted-foreground">
                {t("patients.finding")}
              </p>
            )}
            {results.error && (
              <p className="px-3 py-2 text-destructive">
                {errorText(results.error)}
              </p>
            )}
            {results.data?.length === 0 && (
              <p className="px-3 py-2 text-muted-foreground">
                {t("patients.noMatches")}
              </p>
            )}
            {results.data?.slice(0, 8).map((patient) => (
              <button
                key={patient.id}
                type="button"
                className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                onClick={() =>
                  onPick({
                    id: patient.id,
                    name: fullName(patient),
                    number: patient.number,
                  })
                }
              >
                <span className="font-medium">{fullName(patient)}</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {patientNumber(patient.number)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Field>
  )
}
