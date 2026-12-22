import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/hms-api"
import type { IntakeEntry } from "@/pages/intake/intake"

/** One of the patient's appointments, as GET /appointments shows it. */
export type HistoryAppointment = IntakeEntry & { startsAt: string }

/** One of the patient's visits: a place in the queue. */
export type HistoryVisit = {
  id: string
  number: number
  /** "GM-014". */
  ticket: string
  department: string
  priority?: "normal" | "urgent"
  doctorName?: string
  room?: string
  /** Set when the visit came from checking in an appointment. */
  appointmentId?: string
  arrivedAt: string
  investigationStage?: "awaiting" | "processing" | "ready"
  returnedAt?: string
  status: string
}

export function usePatientHistory(id: string) {
  return useQuery({
    queryKey: ["intake-history", id],
    queryFn: () =>
      api<{ appointments: HistoryAppointment[]; visits: HistoryVisit[] }>(
        `patients/${id}/intake-history`
      ),
  })
}

/** Where a waiting patient stands in their department's queue (1 = next). */
export function useQueuePosition(visit?: HistoryVisit) {
  const queue = useQuery({
    queryKey: ["queue", visit?.department],
    queryFn: () =>
      api<IntakeEntry[]>(
        `queue?department=${encodeURIComponent(visit?.department ?? "")}`
      ),
    enabled: !!visit,
  })
  // Only those still waiting are ahead; called ones are on their way in.
  const index =
    queue.data
      ?.filter((entry) => entry.status === "waiting")
      .findIndex((entry) => entry.id === visit?.id) ?? -1
  return index >= 0 ? index + 1 : undefined
}

/** What the timeline's filters pick out. */
export const TIMELINE_FILTERS = [
  "all",
  "upcoming",
  "visits",
  "missed",
  "cancelled",
] as const
export type TimelineFilter = (typeof TIMELINE_FILTERS)[number]

/**
 * One line of the care timeline: a booking, a walk-in visit, or a booking
 * that became a visit when the patient was checked in (shown once).
 */
export type TimelineItem = {
  id: string
  at: string
  department: string
  appointment?: HistoryAppointment
  visit?: HistoryVisit
  /** The status shown: the visit's while it's open or was cancelled. */
  status: string
  filters: TimelineFilter[]
}

export function buildTimeline(
  appointments: HistoryAppointment[],
  visits: HistoryVisit[]
) {
  const visitFor = new Map(
    visits.filter((v) => v.appointmentId).map((v) => [v.appointmentId, v])
  )
  const items: TimelineItem[] = appointments.map((appointment) => {
    const visit = visitFor.get(appointment.id)
    const status =
      visit && visit.status !== "checked-in" ? visit.status : appointment.status
    const filters: TimelineFilter[] = ["all"]
    if (appointment.status === "scheduled") filters.push("upcoming")
    if (visit) filters.push("visits")
    if (status === "no-show") filters.push("missed")
    if (status === "cancelled") filters.push("cancelled")
    return {
      id: appointment.id,
      at: appointment.startsAt,
      department: appointment.department,
      appointment,
      visit,
      status,
      filters,
    }
  })
  const linked = new Set(appointments.map((a) => a.id))
  for (const visit of visits)
    if (!visit.appointmentId || !linked.has(visit.appointmentId))
      items.push({
        id: visit.id,
        at: visit.arrivedAt,
        department: visit.department,
        visit,
        status: visit.status,
        filters: [
          "all",
          "visits",
          ...(visit.status === "cancelled" ? (["cancelled"] as const) : []),
        ],
      })

  const upcoming = items
    .filter((item) => item.appointment?.status === "scheduled")
    .sort((a, b) => a.at.localeCompare(b.at))
  const past = items
    .filter((item) => item.appointment?.status !== "scheduled")
    .sort((a, b) => b.at.localeCompare(a.at))
  return { upcoming, past }
}

/** Whether a scheduled appointment's time has come and gone. */
export const isOverdue = (a: HistoryAppointment, now = new Date()) =>
  a.status === "scheduled" && new Date(a.startsAt) <= now

const KIGALI = "Africa/Kigali"
const dayKey = new Intl.DateTimeFormat("sv-SE", { timeZone: KIGALI })

/** yyyy-MM-dd in Kigali. */
export const kigaliDay = (iso: string | Date) => dayKey.format(new Date(iso))

export const isToday = (iso: string) => kigaliDay(iso) === kigaliDay(new Date())

/** The weekday, day and month of `iso` in Kigali, in the given language. */
function dayParts(iso: string, locale: string) {
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone: KIGALI,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(new Date(iso))
  const part = (type: string) =>
    (parts.find((p) => p.type === type)?.value ?? "").replace(".", "")
  return { weekday: part("weekday"), day: part("day"), month: part("month") }
}

/** "Mon 21", in Kigali time. */
export function shortDay(iso: string, locale: string) {
  const { weekday, day } = dayParts(iso, locale)
  return `${weekday} ${day}`
}

/** "Thu 17 Dec", in Kigali time. */
export function mediumDay(iso: string, locale: string) {
  const { weekday, day, month } = dayParts(iso, locale)
  return `${weekday} ${day} ${month}`
}

/** "December 2026", in Kigali time. */
export function monthLabel(iso: string, locale: string) {
  return new Date(iso).toLocaleDateString(locale, {
    timeZone: KIGALI,
    month: "long",
    year: "numeric",
  })
}

/** "09:20", in Kigali time. */
export function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: KIGALI,
    hour: "2-digit",
    minute: "2-digit",
  })
}

/** Whole minutes since `iso`. */
export function minutesSince(iso: string, now = new Date()) {
  return Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / 60000))
}
