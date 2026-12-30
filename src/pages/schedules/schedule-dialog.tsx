import { useState, type FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { X } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote, Field } from "@/components/field"
import { OptionSelect, TimeSelect } from "@/components/option-select"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { doctorName } from "@/lib/doctors"
import { api, errorText } from "@/lib/hms-api"
import {
  DEFAULT_SLOT_MINUTES,
  WEEKDAYS,
  type Doctor,
  type Schedule,
  type Weekday,
} from "@/lib/schedule"
import {
  useDepartmentNames,
  useDepartments,
  unitLabel,
} from "@/lib/departments"

const SLOT_LENGTHS = [10, 15, 20, 30, 40, 60]

/** What a doctor with no schedule starts from: weekdays, 08:00–16:00. */
const STARTING_SCHEDULE: Schedule = {
  departments: [],
  slotMinutes: DEFAULT_SLOT_MINUTES,
  breakFrom: "12:00",
  breakTo: "13:00",
  days: {
    monday: { from: "08:00", to: "16:00" },
    tuesday: { from: "08:00", to: "16:00" },
    wednesday: { from: "08:00", to: "16:00" },
    thursday: { from: "08:00", to: "16:00" },
    friday: { from: "08:00", to: "16:00" },
    saturday: null,
    sunday: null,
  },
}

/** Setting when a doctor can be booked: departments, slot length, break
 *  and hours for each day of the week. Who the doctor is comes from mms
 *  and can't be changed here. */
export function ScheduleDialog({
  doctor,
  onClose,
}: {
  doctor: Doctor
  onClose: () => void
}) {
  const departmentNames = useDepartmentNames()
  const departmentList = useDepartments()
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [schedule, setSchedule] = useState<Schedule>(
    doctor.schedule ?? STARTING_SCHEDULE
  )
  // Hours to put back when a day is switched off and on again.
  const [lastHours, setLastHours] = useState<
    Partial<Record<Weekday, { from: string; to: string }>>
  >({})
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const name = doctorName(doctor)

  const update = (changes: Partial<Schedule>) =>
    setSchedule((current) => ({ ...current, ...changes }))
  const setDay = (day: Weekday, value: Schedule["days"][Weekday]) =>
    setSchedule((current) => ({
      ...current,
      days: { ...current.days, [day]: value },
    }))

  function toggleDay(day: Weekday, on: boolean) {
    const hours = schedule.days[day]
    if (!on && hours) setLastHours((saved) => ({ ...saved, [day]: hours }))
    setDay(day, on ? (lastHours[day] ?? { from: "08:00", to: "16:00" }) : null)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const days = WEEKDAYS.map((day) => schedule.days[day])
    if (!schedule.departments.length)
      return setError(t("schedules.dialog.needDepartment"))
    if (!days.some(Boolean)) return setError(t("schedules.dialog.needDay"))
    if (days.some((day) => day && day.from >= day.to))
      return setError(t("schedules.dialog.badDay"))
    setPending(true)
    setError("")
    try {
      await api(`doctors/${doctor.id}/schedule`, schedule, "PUT")
      for (const key of ["doctors", "slots"])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(t("schedules.toast.saved", { name }))
      onClose()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  const servicesIn = (names: string[]) =>
    (departmentList.data ?? [])
      .filter((d) => names.includes(d.name))
      .flatMap((d) => d.services)
  const services = schedule.services ?? []
  const otherServices = servicesIn(schedule.departments).filter(
    (x) => !services.includes(x)
  )

  const otherDepartments = departmentNames.filter(
    (department) => !schedule.departments.includes(department)
  )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {doctor.schedule ? t("schedules.edit") : t("schedules.set")}
          </DialogTitle>
          <DialogDescription>{t("schedules.dialog.intro")}</DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
          <div className="flex items-center gap-3 rounded-2xl border bg-muted/40 px-4 py-3">
            <div className="flex-1">
              <div className="font-medium">{name}</div>
              <div className="text-xs text-muted-foreground">
                {[doctor.serviceNumber, "Medical", doctor.speciality]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
            <span className="text-right text-xs text-muted-foreground">
              {t("schedules.dialog.fromMms")}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">
              {t("schedules.dialog.departments")}
              <span className="text-destructive"> *</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {schedule.departments.map((department) => (
                <span
                  key={department}
                  className="flex items-center gap-1 rounded-full bg-accent py-1 pr-1 pl-3 text-sm"
                >
                  {unitLabel(department)}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={t("schedules.dialog.removeDepartment", {
                      name: unitLabel(department),
                    })}
                    onClick={() => {
                      const dropped = servicesIn([department])
                      update({
                        departments: schedule.departments.filter(
                          (d) => d !== department
                        ),
                        services: (schedule.services ?? []).filter(
                          (x) => !dropped.includes(x)
                        ),
                      })
                    }}
                  >
                    <X />
                  </Button>
                </span>
              ))}
              <div className="w-56">
                <OptionSelect
                  aria-label={t("schedules.dialog.addDepartment")}
                  value=""
                  placeholder={`+ ${t("schedules.dialog.addDepartment")}`}
                  disabled={!otherDepartments.length}
                  options={otherDepartments.map((department) => ({
                    value: department,
                    label: unitLabel(department),
                  }))}
                  onChange={(department) =>
                    department &&
                    update({
                      departments: [...schedule.departments, department],
                    })
                  }
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">
              {t("schedules.dialog.services")}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {services.map((service) => (
                <span
                  key={service}
                  className="flex items-center gap-1 rounded-full bg-muted py-1 pr-1 pl-3 text-sm"
                >
                  {unitLabel(service)}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={t("schedules.dialog.removeService", {
                      name: unitLabel(service),
                    })}
                    onClick={() =>
                      update({
                        services: services.filter((x) => x !== service),
                      })
                    }
                  >
                    <X />
                  </Button>
                </span>
              ))}
              <div className="w-56">
                <OptionSelect
                  aria-label={t("schedules.dialog.addService")}
                  value=""
                  placeholder={`+ ${t("schedules.dialog.addService")}`}
                  disabled={!otherServices.length}
                  options={otherServices.map((service) => ({
                    value: service,
                    label: unitLabel(service),
                  }))}
                  onChange={(service) =>
                    service && update({ services: [...services, service] })
                  }
                />
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t("schedules.dialog.slot")}>
              <OptionSelect
                value={String(schedule.slotMinutes)}
                onChange={(minutes) => update({ slotMinutes: Number(minutes) })}
                options={SLOT_LENGTHS.map((minutes) => ({
                  value: String(minutes),
                  label:
                    minutes === DEFAULT_SLOT_MINUTES
                      ? t("schedules.dialog.slotDefault", { count: minutes })
                      : t("schedules.minutes", { count: minutes }),
                }))}
              />
            </Field>
            <Field label={t("schedules.dialog.breakFrom")}>
              <TimeSelect
                value={schedule.breakFrom ?? ""}
                noneLabel={t("schedules.dialog.noBreak")}
                onChange={(time) => update({ breakFrom: time || undefined })}
              />
            </Field>
            <Field label={t("schedules.dialog.breakTo")}>
              <TimeSelect
                value={schedule.breakTo ?? ""}
                noneLabel={t("schedules.dialog.noBreak")}
                onChange={(time) => update({ breakTo: time || undefined })}
              />
            </Field>
          </div>

          <fieldset className="flex flex-col gap-1">
            <legend className="mb-2 text-sm font-medium">
              {t("schedules.dialog.days")}
            </legend>
            {WEEKDAYS.map((day) => {
              const hours = schedule.days[day]
              const label = t(`schedules.day.${day}`)
              return (
                <div
                  key={day}
                  className="grid grid-cols-[9rem_1fr_1fr] items-center gap-3 py-1"
                >
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={!!hours}
                      onCheckedChange={(on) => toggleDay(day, on)}
                    />
                    <span
                      className={
                        hours ? "font-medium" : "text-muted-foreground"
                      }
                    >
                      {label}
                    </span>
                  </label>
                  {hours ? (
                    <>
                      <TimeSelect
                        aria-label={`${label}: ${t("schedules.dialog.start")}`}
                        value={hours.from}
                        onChange={(from) => setDay(day, { ...hours, from })}
                      />
                      <TimeSelect
                        aria-label={`${label}: ${t("schedules.dialog.end")}`}
                        value={hours.to}
                        onChange={(to) => setDay(day, { ...hours, to })}
                      />
                    </>
                  ) : (
                    <span className="col-span-2 text-sm text-muted-foreground">
                      {t("schedules.dialog.notWorking")}
                    </span>
                  )}
                </div>
              )
            })}
          </fieldset>

          {error && <ErrorNote>{error}</ErrorNote>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? t("common.saving") : t("schedules.dialog.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
