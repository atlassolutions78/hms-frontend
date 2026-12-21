import type { TFunction } from "i18next"
import { allPages } from "@/components/nav-items"
import { hasRole, type AuthContextProps } from "@/lib/auth"

type T = TFunction

export type Attention = {
  kind: "results" | "stock" | "beds" | "tillShort" | "owing" | "locked"
  count: number
  names: string[]
  link: string
  amount?: number
  till?: string
  by?: string
  day?: string
}

/** The whole hospital today, as the fake API's /dashboard sends it. */
export type HospitalDashboard = {
  kind: "hospital"
  patients: { today: number; done: number; here: number }
  waiting: { count: number; longest: number | null }
  beds: { used: number; total: number; free: number; goingHome: number }
  tests: {
    lab: number
    imaging: number
    toCollect: number
    testing: number
    doneToday: number
  }
  /** Only for the cash desk's managers. */
  money?: { taken: number; receipts: number; tillsOpen: number }
  week: { day: string; count: number }[]
  queue: {
    department: string
    waiting: number
    withDoctor: number
    longestWait: number | null
    doctors: string[]
  }[]
  wards: {
    id: string
    name: string
    beds: number
    used: number
    free: number
  }[]
  appointments: {
    booked: number
    came: number
    toCome: number
    late: number
    next?: { at: string; doctor?: string }
  }
  pharmacy: {
    toHandOut: number
    givenToday: number
    wardRequests: number
    low: number
  }
  attention: Attention[]
}

/** One doctor's day. */
export type DoctorDashboard = {
  kind: "doctor"
  doctorName?: string
  departments: string[]
  /** Today's working hours, as minutes from midnight; null: off today. */
  hours: { from: number; to: number } | null
  breakFrom?: string
  breakTo?: string
  waiting: {
    id: string
    ticket: string
    patientName: string
    sex?: string
    age?: number | null
    reason?: string
    department: string
    status: "waiting" | "called" | "with-doctor"
    urgent: boolean
    wait: number
  }[]
  seen: number
  minutesEach: number | null
  results: {
    id: string
    kind: "lab" | "imaging"
    patientName: string
    names: string[]
    abnormal: number
    critical: boolean
    isNew: boolean
    at?: string
    link: string
  }[]
  stays: {
    id: string
    patientName: string
    wardName: string
    bed?: number
    /** Day 1 is the day they came in. */
    day?: number
    condition: "stable" | "watch" | "ready"
    newResult: boolean
  }[]
  appointments: {
    booked: number
    left: { id: string; at: string; patientName: string; reason?: string }[]
  }
}

export type Dashboard = HospitalDashboard | DoctorDashboard

/** A wait longer than this shows in red. */
export const LONG_WAIT = 30

/** Whether the signed-in role opens the page at `url`. */
export function canOpen(auth: AuthContextProps, url: string) {
  const page = allPages().find((p) => p.url === url)
  return !!page && hasRole(auth, page.roles)
}

const KIGALI = "Africa/Kigali"

/** "Good morning" until noon, "afternoon" until 5 pm, then "evening". */
export function greetingKey(now = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: KIGALI,
    }).format(now)
  )
  return hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"
}

/** "Monday 21 December 2026 · 10:40". */
export function todayLine(language: string, now = new Date()) {
  const day = new Intl.DateTimeFormat(language, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: KIGALI,
  }).format(now)
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${timeOf(now.toISOString())}`
}

/** "10:40". */
export function timeOf(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: KIGALI,
  }).format(new Date(iso))
}

/** 510 → "08:30". */
export function clock(minutes: number) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

/** "Tue" for a "2026-12-15" day. */
export function weekday(day: string, language: string) {
  return new Intl.DateTimeFormat(language, {
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(`${day}T12:00:00Z`))
}

/** 52 → "52 min", 75 → "1 h 15 min", 3000 → "2 days". */
export function waitText(t: T, minutes: number) {
  if (minutes < 60) return t("dash.wait.min", { count: minutes })
  if (minutes < 24 * 60)
    return t("dash.wait.hours", {
      h: Math.floor(minutes / 60),
      m: minutes % 60,
    })
  return t("dash.wait.days", { count: Math.floor(minutes / (24 * 60)) })
}

/** "A, B, C and 2 more". */
export function someNames(t: T, names: string[], shown = 3) {
  if (names.length <= shown) return names.join(", ")
  return t("dash.andMore", {
    names: names.slice(0, shown).join(", "),
    count: names.length - shown,
  })
}
