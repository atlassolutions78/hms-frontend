import { AuthContext } from "@/lib/auth"
import { EMERGENCY, TRIAGE } from "./departments"
import { useContext, useState, type FormEvent } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { parseISO } from "date-fns"
import { Search, X } from "lucide-react"
import { useTranslation } from "react-i18next"
import type { TFunction } from "i18next"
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
import { ageOnDate, fullName, patientNumber } from "@/lib/patients"
import { bloodGroupLabel, rankLabel } from "@/lib/roster"
import { kigaliDate, kigaliMinutes, type Slot } from "@/lib/schedule"
import { cn } from "@/lib/utils"
import { ticketPreview, useTodayQueue } from "@/pages/queue/queue"
import { useDepartmentNames, unitLabel } from "@/lib/departments"
import type { IntakeEntry, IntakeMode } from "./intake"

/** Who the booking or check-in is for. */
export type PickedPatient = {
  id: string
  name: string
  number: number
  /** Rank, as mms records it, for soldiers. */
  rank?: string
  /** Sex, age, blood group, unit and phone, ready to show. */
  facts?: string[]
}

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
  const departmentNames = useDepartmentNames()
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
  // Where a walk-in goes: triage (the nurse picks the department) or,
  // for someone in danger, straight to the Emergency Department.
  const [route, setRoute] = useState<"triage" | "emergency">("triage")
  const emergency = route === "emergency"
  // An emergency patient nobody can name yet: a temporary record is made
  // from their sex and a guessed age, and completed later.
  const [unknown, setUnknown] = useState(false)
  const [unknownSex, setUnknownSex] = useState("")
  const [unknownAge, setUnknownAge] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  const doctors = useDoctors()
  const queue = useTodayQueue()
  // A walk-in goes to triage, where the nurse chooses the department, or
  // to the Emergency Department.
  const walkInTo = emergency ? EMERGENCY : TRIAGE
  const preview = !appointments
    ? ticketPreview(queue.data, doctors.data, walkInTo, urgent || emergency)
    : undefined
  const departmentDoctors = doctorsIn(doctors.data, department)
  const departments = [
    ...(appointments ? bookableDepartments(doctors.data) : departmentNames),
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
    const quick = !picked && unknown && emergency && !appointments
    if (!picked && !quick) {
      setError(t("intake.form.pickPatientFirst"))
      return
    }
    if (quick && (!unknownSex || unknownAge === "")) {
      setError(t("intake.unknown.required"))
      return
    }
    if (appointments && !chosen) {
      setError(t("intake.form.pickTime"))
      return
    }
    if (!appointments && (urgent || emergency) && !reason.trim()) {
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
      : emergency
        ? { department: EMERGENCY, urgentReason: reason.trim() }
        : { urgentReason: urgent ? reason.trim() : undefined }

    setPending(true)
    setError("")
    try {
      let who = picked
      if (!who) {
        const created = await api<Patient>("patients", {
          unidentified: true,
          gender: unknownSex,
          approximateAge: Number(unknownAge),
        })
        who = pickedFrom(t, created)
        setPicked(who)
        setUnknown(false)
      }
      if (editing) await api(`appointments/${editing.id}`, details, "PATCH")
      const saved = editing
        ? undefined
        : await api<{ ticket?: string }>(mode, {
            ...details,
            patientId: who.id,
          })
      for (const key of [
        "appointments",
        "queue",
        "intake-history",
        "slots",
        "patients",
      ])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(
        editing
          ? t("intake.toast.rescheduled", { name: who.name })
          : appointments
            ? t("intake.toast.booked", { name: who.name })
            : t("queue.toast.walkedIn", {
                name: who.name,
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
          {!appointments && (
            <div className="flex flex-col gap-2">
              <Segmented
                label={t("intake.form.sendTo")}
                value={route}
                options={(["triage", "emergency"] as const).map((option) => ({
                  value: option,
                  label: t(`intake.form.route.${option}`),
                }))}
                onChange={setRoute}
              />
              <p className="text-sm font-medium text-primary">
                {t(
                  emergency ? "intake.form.emergencyHint" : "triage.walkInHint"
                )}
              </p>
            </div>
          )}

          {!appointments && emergency && !picked && (
            <Segmented
              label={t("intake.unknown.kind")}
              value={unknown ? "unknown" : "registered"}
              options={[
                { value: "registered", label: t("intake.unknown.registered") },
                { value: "unknown", label: t("intake.unknown.title") },
              ]}
              onChange={(next) => {
                setError("")
                setUnknown(next === "unknown")
              }}
            />
          )}

          {picked ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
              <PatientSummary patient={picked} />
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
          ) : unknown && emergency ? (
            <UnknownPatient
              sex={unknownSex}
              age={unknownAge}
              onSex={setUnknownSex}
              onAge={setUnknownAge}
            />
          ) : (
            <PatientPicker onPick={setPicked} />
          )}

          {appointments && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("intake.department")} required>
                <OptionSelect
                  value={department}
                  placeholder={t("intake.selectDepartment")}
                  options={departments.map((name) => ({
                    value: name,
                    label: unitLabel(name),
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
          )}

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
              {!emergency && auth?.user.role !== "reception" && (
                <PriorityPicker urgent={urgent} onChange={setUrgent} />
              )}
              {(urgent || emergency) && (
                <Field
                  label={t(
                    emergency ? "intake.form.emergencyReason" : "queue.reason"
                  )}
                  required
                >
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
                            department: emergency ? EMERGENCY : t("nav.triage"),
                          })
                        : t("queue.preview.first", {
                            department: emergency ? EMERGENCY : t("nav.triage"),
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

/** Quick registration: what can be seen of a patient nobody can name. */
function UnknownPatient({
  sex,
  age,
  onSex,
  onAge,
}: {
  sex: string
  age: string
  onSex: (sex: string) => void
  onAge: (age: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {t("intake.unknown.hint")}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("intake.unknown.sex")} required>
          <OptionSelect
            value={sex}
            placeholder={t("patients.gender.select")}
            options={["Male", "Female"].map((value) => ({
              value,
              label: t(`patients.gender.${value}`),
            }))}
            onChange={onSex}
          />
        </Field>
        <Field label={t("intake.unknown.age")} required>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={120}
            value={age}
            onChange={(event) => onAge(event.target.value)}
          />
        </Field>
      </div>
    </div>
  )
}

/** Two choices side by side, one picked. */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid grid-cols-2 gap-0.5 rounded-full bg-muted p-1 ring-1 ring-border"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "h-8 rounded-full px-2 text-[13px] font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none",
            value === option.value
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:bg-background/60"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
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

/** Sex, age, blood group, unit and phone: what the desk checks to be sure
 *  it has the right person. */
export function patientFacts(t: TFunction, patient: Patient) {
  return [
    patient.sex &&
      t(`patients.gender.${patient.sex}`, { defaultValue: patient.sex }),
    patient.dateOfBirth &&
      t("roster.age", {
        count: ageOnDate(patient.dateOfBirth, kigaliDate(new Date())),
      }),
    patient.bloodGroup && bloodGroupLabel(patient.bloodGroup),
    patient.unit,
    patient.phone,
  ].filter((fact): fact is string => !!fact)
}

function pickedFrom(t: TFunction, patient: Patient): PickedPatient {
  return {
    id: patient.id,
    name: fullName(patient),
    number: patient.number,
    rank: patient.rank,
    facts: patientFacts(t, patient),
  }
}

/** A patient's initials, name with rank, number and key facts. */
export function PatientSummary({ patient }: { patient: PickedPatient }) {
  const initials = patient.name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">
        {initials}
      </span>
      <div className="min-w-0">
        <div className="truncate text-sm font-medium">
          {patient.rank && `${rankLabel(patient.rank)} `}
          {patient.name}
          <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">
            {patientNumber(patient.number)}
          </span>
        </div>
        {!!patient.facts?.length && (
          <div className="truncate text-xs text-muted-foreground">
            {patient.facts.join(" · ")}
          </div>
        )}
      </div>
    </div>
  )
}

/** Finding the patient: the same search as the Patients list, as you type,
 *  in a dropdown that shows enough about each person to pick the right one.
 *  Arrow keys move, Enter picks, Escape closes. */
export function PatientPicker({
  onPick,
}: {
  onPick: (patient: PickedPatient) => void
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState("")
  const [open, setOpen] = useState(true)
  const [active, setActive] = useState(0)
  const query = useDebouncedValue(search.trim())
  const results = useQuery({
    queryKey: ["patients", query],
    queryFn: () => api<Patient[]>(`patients?q=${encodeURIComponent(query)}`),
    enabled: !!query,
  })
  const rows = results.data?.slice(0, 8) ?? []
  const pick = (patient: Patient) => onPick(pickedFrom(t, patient))

  return (
    <Field label={t("intake.col.patient")} required>
      <div
        className="relative"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node))
            setOpen(false)
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          autoFocus
          autoComplete="off"
          role="combobox"
          aria-expanded={open && !!query}
          className="pl-9"
          placeholder={t("patients.searchPlaceholder")}
          value={search}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setSearch(event.target.value)
            setActive(0)
            setOpen(true)
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown")
              setActive((i) => Math.min(i + 1, rows.length - 1))
            else if (event.key === "ArrowUp")
              setActive((i) => Math.max(i - 1, 0))
            else if (event.key === "Enter" && rows[active]) pick(rows[active])
            else if (event.key === "Escape" && open) setOpen(false)
            else return
            event.preventDefault()
            event.stopPropagation()
          }}
        />
        {open && !!query && (
          <div
            role="listbox"
            className="absolute inset-x-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-2xl bg-popover p-1 text-sm shadow-md ring-1 ring-foreground/10"
          >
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
            {rows.map((patient, index) => (
              <button
                key={patient.id}
                type="button"
                role="option"
                aria-selected={index === active}
                className={cn(
                  "flex w-full rounded-xl px-2.5 py-2 text-left",
                  index === active && "bg-muted"
                )}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(patient)}
              >
                <PatientSummary patient={pickedFrom(t, patient)} />
              </button>
            ))}
          </div>
        )}
      </div>
    </Field>
  )
}
