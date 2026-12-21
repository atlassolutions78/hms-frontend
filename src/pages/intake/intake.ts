import type { StatusTone } from "@/components/status-badge"

export type IntakeMode = "appointments" | "queue"

/** A row of GET /appointments or GET /queue. */
export type IntakeEntry = {
  id: string
  patientId: string
  patientName: string
  patientNumber: number
  department: string
  /** Unset: any available doctor. */
  doctorId?: number
  doctorName?: string
  status: string
  reason?: string
  startsAt?: string
  arrivedAt?: string
  number?: number
}

export const APPOINTMENT_STATUSES = [
  "scheduled",
  "checked-in",
  "no-show",
  "cancelled",
] as const

/** Each status's badge colour: still to come, done, or out of the way. */
export const STATUS_TONE: Record<string, StatusTone> = {
  scheduled: "blue",
  "checked-in": "emerald",
  waiting: "amber",
  "no-show": "red",
  cancelled: "muted",
}

const kigaliTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Africa/Kigali",
  dateStyle: "short",
  timeStyle: "short",
})

/** "2026-12-16 10:00", in Kigali time. */
export function formatKigaliTime(value: string) {
  return kigaliTime.format(new Date(value))
}

/** The same, as a datetime-local input wants it: "2026-12-16T10:00". */
export function kigaliInputValue(value: string) {
  return formatKigaliTime(value).replace(" ", "T")
}
