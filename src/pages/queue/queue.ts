import { needsTriage, type Assessment } from "@/pages/care/triage"
import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/hms-api"
import { hoursOn, kigaliDate, type Doctor } from "@/lib/schedule"
import { departmentCode } from "@/pages/intake/departments"
import type { Consultation, Vitals } from "@/pages/care/care"
import type { IntakeEntry } from "@/pages/intake/intake"
import type { Acuity } from "@/pages/care/emergency"

/** waiting → called → with-doctor → done; cancelled when taken off. */
export type QueueStatus =
  "waiting" | "called" | "investigations" | "with-doctor" | "done" | "cancelled"

/** A row of GET /queue. */
export type QueueEntry = Assessment & {
  id: string
  /** Counts from 1 each day in each department. */
  number: number
  /** "GM-014". */
  ticket: string
  patientId: string
  patientName: string
  patientNumber: number
  department: string
  /** Set when the visit came from checking in an appointment. */
  appointmentId?: string
  arrivedAt: string
  status: QueueStatus
  priority: "normal" | "urgent"
  urgentReason?: string
  /** Emergency only: 1 (resuscitation) to 5 (non-urgent). */
  acuity?: Acuity
  acuityBy?: string
  acuityAt?: string
  acuityHistory?: { level: Acuity; by: string; at: string }[]
  doctorId?: number
  doctorName?: string
  room?: string
  calledAt?: string
  investigationStage?: "awaiting" | "processing" | "ready"
  pendingServices?: ("lab" | "imaging")[]
  checkout?: "pharmacy" | "payment" | "complete" | "ward" | "referral"
  returnedAt?: string
  startedAt?: string
  doneAt?: string
  bookedDoctorId?: number
  vitals?: Vitals
  consultation?: Consultation
  referredFrom?: string
}

/** Statuses of a patient still in the building. */
export const ACTIVE_STATUSES: QueueStatus[] = [
  "waiting",
  "investigations",
  "called",
  "with-doctor",
]

export const isActive = (status: string) =>
  ACTIVE_STATUSES.includes(status as QueueStatus)

/** Today's queue: everyone still here, and who was seen or taken off
 *  today, for the day's figures. Refreshed every few seconds, so the desk,
 *  the waiting-room screen and other computers stay in step. */
export function useTodayQueue(refetchInterval = 10_000) {
  return useQuery({
    queryKey: ["queue", "today"],
    queryFn: () => api<QueueEntry[]>("queue?scope=today"),
    refetchInterval,
  })
}

/** Today's appointments, for who is still expected. */
export function useExpectedToday() {
  const appointments = useQuery({
    queryKey: ["appointments"],
    queryFn: () => api<IntakeEntry[]>("appointments"),
    refetchInterval: 30_000,
  })
  const today = kigaliDate(new Date())
  return {
    ...appointments,
    data: appointments.data
      ?.filter(
        (a) =>
          a.status === "scheduled" &&
          !!a.startsAt &&
          kigaliDate(a.startsAt) === today
      )
      .sort((a, b) => (a.startsAt ?? "").localeCompare(b.startsAt ?? "")),
  }
}

/** One department's column on the board. */
export type Lane = {
  department: string
  /** Doctors working in the department today. */
  doctors: Doctor[]
  /** Called or with a doctor now. */
  serving: QueueEntry[]
  /** In order: urgent first, then by arrival (as the API sends them). */
  waiting: QueueEntry[]
}

/** The doctors working in a department today. */
export function doctorsOnDuty(
  doctors: Doctor[] | undefined,
  department: string
) {
  const today = kigaliDate(new Date())
  return (doctors ?? []).filter(
    (d) =>
      !!hoursOn(d.schedule, today) &&
      !!d.schedule?.departments.includes(department)
  )
}

/** A lane for each department with someone in it or a doctor on duty
 *  today: busiest first. */
export function buildLanes(
  entries: QueueEntry[] | undefined,
  doctors: Doctor[] | undefined
): Lane[] {
  const active = (entries ?? []).filter((e) => isActive(e.status))
  const today = kigaliDate(new Date())
  const names = new Set([
    ...active.map((e) => e.department),
    ...(doctors ?? [])
      .filter((d) => hoursOn(d.schedule, today))
      .flatMap((d) => d.schedule?.departments ?? []),
  ])
  return [...names]
    .map((department) => ({
      department,
      doctors: doctorsOnDuty(doctors, department),
      serving: active
        .filter(
          (e) =>
            e.department === department &&
            (e.status === "called" || e.status === "with-doctor")
        )
        .sort((a, b) => (b.calledAt ?? "").localeCompare(a.calledAt ?? "")),
      waiting: active
        .filter((e) => e.department === department && e.status === "waiting")
        .sort((a, b) => Number(needsTriage(a)) - Number(needsTriage(b))),
    }))
    .sort(
      (a, b) =>
        b.waiting.length +
          b.serving.length -
          (a.waiting.length + a.serving.length) ||
        a.department.localeCompare(b.department)
    )
}

/** The day's figures. */
export function queueFigures(entries: QueueEntry[] | undefined) {
  const all = entries ?? []
  const waiting = all.filter((e) => e.status === "waiting")
  const longest = [...waiting].sort((a, b) =>
    a.arrivedAt.localeCompare(b.arrivedAt)
  )[0]
  return {
    waiting: waiting.length,
    withDoctor: all.filter(
      (e) => e.status === "called" || e.status === "with-doctor"
    ).length,
    longest,
    seen: all.filter((e) => e.status === "done").length,
  }
}

/** Minutes since a time. */
export const minutesSince = (iso: string) =>
  Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000))

/** Minutes until a time; 0 once it has come. */
export const minutesUntil = (iso: string) =>
  Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60_000))

/** What the next walk-in in a department would get: their ticket, how
 *  many are ahead, and a rough wait going by the doctors on duty. */
export function ticketPreview(
  entries: QueueEntry[] | undefined,
  doctors: Doctor[] | undefined,
  department: string,
  urgent: boolean
) {
  const today = kigaliDate(new Date())
  const inDepartment = (entries ?? []).filter(
    (e) => e.department === department
  )
  const number =
    Math.max(
      0,
      ...inDepartment
        .filter((e) => kigaliDate(e.arrivedAt) === today)
        .map((e) => e.number)
    ) + 1
  const waiting = inDepartment.filter((e) => e.status === "waiting")
  const ahead = urgent
    ? waiting.filter((e) => e.priority === "urgent").length
    : waiting.length
  const onDuty = doctorsOnDuty(doctors, department)
  const slot =
    onDuty.reduce((sum, d) => sum + (d.schedule?.slotMinutes ?? 20), 0) /
      Math.max(1, onDuty.length) || 20
  return {
    ticket: `${departmentCode(department)}-${String(number).padStart(3, "0")}`,
    ahead,
    minutes: onDuty.length
      ? Math.round(((ahead + 1) * slot) / onDuty.length / 5) * 5
      : undefined,
  }
}

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Kigali",
  hour: "2-digit",
  minute: "2-digit",
})

/** "09:20", in Kigali time. */
export const timeLabel = (iso: string) => clock.format(new Date(iso))
