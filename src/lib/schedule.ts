/**
 * When doctors see patients, and which appointment times are free. Pure
 * functions, used by the booking dialog and calendar to draw the day and by
 * the fake backend (src/lib/mock-api.ts) to check a booking, so both apply
 * the same rules:
 *
 * - a time must be on a working doctor's grid (their hours, in steps of their
 *   slot length, outside their break) and not in the past;
 * - a booking with a named doctor needs that doctor free;
 * - a booking for "any available doctor" takes one place in the department:
 *   there can't be more of them at a time than doctors working then who
 *   aren't already booked;
 * - a patient can't have two bookings that overlap.
 *
 * Times are Kigali wall time (UTC+2 all year, no daylight saving).
 */

/** The slot length a doctor gets unless an admin sets another. */
export const DEFAULT_SLOT_MINUTES = 20

/** Monday first, as the schedule form lists the days. */
export const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const
export type Weekday = (typeof WEEKDAYS)[number]

/** One day's hours, "08:00" to "16:00"; null when the doctor doesn't work. */
export type DayHours = { from: string; to: string } | null

export type Schedule = {
  departments: string[]
  /** The services they practise, inside those departments. */
  services?: string[]
  slotMinutes: number
  breakFrom?: string
  breakTo?: string
  days: Record<Weekday, DayHours>
}

/** A doctor from the military roster (mms Medical unit), with their
 *  schedule here once an admin has set one. */
export type Doctor = {
  id: number
  name: string
  rank: string
  serviceNumber: string
  speciality?: string
  schedule: Schedule | null
}

/** What the rules need to know of a booking. */
export type Booking = {
  id: string
  patientId: string
  department: string
  doctorId?: number
  startsAt: string
  status: string
}

/** "08:20" → 500. */
export function toMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number)
  return hours * 60 + minutes
}

/** 500 → "08:20". */
export function fromMinutes(total: number) {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}

const KIGALI_OFFSET_MINUTES = 120

/** The Kigali date of a moment: "2026-12-17". */
export function kigaliDate(value: string | Date) {
  const shifted = new Date(
    new Date(value).getTime() + KIGALI_OFFSET_MINUTES * 60_000
  )
  return shifted.toISOString().slice(0, 10)
}

/** Minutes since Kigali midnight. */
export function kigaliMinutes(value: string | Date) {
  const shifted = new Date(
    new Date(value).getTime() + KIGALI_OFFSET_MINUTES * 60_000
  )
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes()
}

/** A Kigali date and time as an ISO moment. */
export function kigaliIso(date: string, minutes: number) {
  return new Date(`${date}T${fromMinutes(minutes)}:00+02:00`).toISOString()
}

/** "2026-12-17" → "thursday". */
export function weekdayOf(date: string): Weekday {
  const sundayFirst = new Date(`${date}T12:00:00Z`).getUTCDay()
  return WEEKDAYS[(sundayFirst + 6) % 7]
}

/** Moves a date by whole days: ("2026-12-17", 1) → "2026-12-18". */
export function addDays(date: string, days: number) {
  const next = new Date(`${date}T12:00:00Z`)
  next.setUTCDate(next.getUTCDate() + days)
  return next.toISOString().slice(0, 10)
}

/** The Monday of a date's week. */
export function startOfWeek(date: string) {
  return addDays(date, -WEEKDAYS.indexOf(weekdayOf(date)))
}

/** A schedule's hours on a date, as minutes; null when off. */
export function hoursOn(schedule: Schedule | null, date: string) {
  const day = schedule?.days[weekdayOf(date)]
  return day ? { from: toMinutes(day.from), to: toMinutes(day.to) } : null
}

/** Whether [start, start+length) falls in the schedule's break. */
export function inBreak(schedule: Schedule, start: number, length: number) {
  if (!schedule.breakFrom || !schedule.breakTo) return false
  const from = toMinutes(schedule.breakFrom)
  const to = toMinutes(schedule.breakTo)
  return start < to && start + length > from
}

/** Where a doctor's slots start on a date, as minutes. */
export function doctorSlots(schedule: Schedule | null, date: string) {
  const hours = hoursOn(schedule, date)
  if (!schedule || !hours) return []
  const starts: number[] = []
  const step = schedule.slotMinutes || DEFAULT_SLOT_MINUTES
  for (let start = hours.from; start + step <= hours.to; start += step)
    if (!inBreak(schedule, start, step)) starts.push(start)
  return starts
}

/** Whether a doctor works a given time in a department. */
export function worksAt(
  doctor: Doctor,
  department: string,
  date: string,
  start: number,
  length: number
) {
  const schedule = doctor.schedule
  const hours = hoursOn(schedule, date)
  return (
    !!schedule &&
    !!hours &&
    schedule.departments.includes(department) &&
    start >= hours.from &&
    start + length <= hours.to &&
    !inBreak(schedule, start, length)
  )
}

/** Bookings that still hold their time. */
const holdsTime = (booking: Booking) =>
  booking.status === "scheduled" || booking.status === "checked-in"

/** How long a booking lasts: its doctor's slot, or the default. */
export function bookingLength(booking: Booking, doctors: Doctor[]) {
  const doctor = doctors.find((d) => d.id === booking.doctorId)
  return doctor?.schedule?.slotMinutes ?? DEFAULT_SLOT_MINUTES
}

const overlaps = (
  aStart: number,
  aLength: number,
  bStart: number,
  bLength: number
) => aStart < bStart + bLength && bStart < aStart + aLength

export type SlotState = "free" | "past" | "taken" | "full" | "clash"

export type Slot = {
  /** "08:20" */
  time: string
  startsAt: string
  state: SlotState
  /** For "any available doctor": how many places are left. */
  left?: number
}

/**
 * Every bookable time on a date, for one doctor or for "any available
 * doctor" in a department, and whether each can be taken.
 */
export function slotsFor({
  doctors,
  bookings,
  department,
  date,
  doctorId,
  patientId,
  ignoreId,
  now = new Date(),
}: {
  doctors: Doctor[]
  bookings: Booking[]
  department: string
  date: string
  doctorId?: number
  patientId?: string
  /** The booking being moved, which doesn't count against itself. */
  ignoreId?: string
  now?: Date
}): Slot[] {
  const sameDay = bookings.filter(
    (b) => b.id !== ignoreId && holdsTime(b) && kigaliDate(b.startsAt) === date
  )
  const spans = sameDay.map((b) => ({
    booking: b,
    start: kigaliMinutes(b.startsAt),
    length: bookingLength(b, doctors),
  }))
  const inDepartment = doctors.filter((d) =>
    d.schedule?.departments.includes(department)
  )
  const today = kigaliDate(now)
  const nowMinutes = kigaliMinutes(now)
  const isPast = (start: number) =>
    date < today || (date === today && start <= nowMinutes)
  const doctorBusy = (id: number, start: number, length: number) =>
    spans.some(
      (s) =>
        s.booking.doctorId === id && overlaps(start, length, s.start, s.length)
    )
  const patientBusy = (start: number, length: number) =>
    !!patientId &&
    spans.some(
      (s) =>
        s.booking.patientId === patientId &&
        overlaps(start, length, s.start, s.length)
    )

  if (doctorId !== undefined) {
    const doctor = inDepartment.find((d) => d.id === doctorId)
    if (!doctor) return []
    const length = doctor.schedule!.slotMinutes
    return doctorSlots(doctor.schedule, date).map((start) => ({
      time: fromMinutes(start),
      startsAt: kigaliIso(date, start),
      state: isPast(start)
        ? "past"
        : doctorBusy(doctor.id, start, length)
          ? "taken"
          : patientBusy(start, length)
            ? "clash"
            : "free",
    }))
  }

  // Any available doctor: the department's times, each with the places left.
  const length = DEFAULT_SLOT_MINUTES
  const starts = [
    ...new Set(inDepartment.flatMap((d) => doctorSlots(d.schedule, date))),
  ].sort((a, b) => a - b)
  return starts.map((start) => {
    const freeDoctors = inDepartment.filter(
      (d) =>
        worksAt(d, department, date, start, length) &&
        !doctorBusy(d.id, start, length)
    ).length
    const anyBooked = spans.filter(
      (s) =>
        s.booking.doctorId === undefined &&
        s.booking.department === department &&
        overlaps(start, length, s.start, s.length)
    ).length
    const left = Math.max(0, freeDoctors - anyBooked)
    return {
      time: fromMinutes(start),
      startsAt: kigaliIso(date, start),
      left,
      state: isPast(start)
        ? "past"
        : left === 0
          ? "full"
          : patientBusy(start, length)
            ? "clash"
            : "free",
    }
  })
}

/** Why a booking can't be made, or null when it can. */
export function bookingProblem(
  args: Parameters<typeof slotsFor>[0] & { startsAt: string }
): string | null {
  const slot = slotsFor(args).find(
    (s) => new Date(s.startsAt).getTime() === new Date(args.startsAt).getTime()
  )
  if (!slot)
    return args.doctorId !== undefined
      ? "The doctor doesn't work at that time."
      : "No doctor in this department works at that time."
  switch (slot.state) {
    case "past":
      return "That time has already passed."
    case "taken":
      return "The doctor is already booked at that time."
    case "full":
      return "Every doctor in the department is booked at that time."
    case "clash":
      return "This patient already has a booking at that time."
    default:
      return null
  }
}
