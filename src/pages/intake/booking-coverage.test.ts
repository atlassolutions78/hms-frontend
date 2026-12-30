import { expect, it, vi } from "vitest"
import { mockApi } from "@/lib/mock-api"
import {
  addDays,
  kigaliDate,
  slotsFor,
  weekdayOf,
  type Booking,
  type Doctor,
} from "@/lib/schedule"
import { DEPARTMENTS } from "./departments"

it("leaves free slots in every department and with every doctor all week", async () => {
  const storage = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  })
  try {
    await mockApi("session", "POST", {
      email: "reception@hms.test",
      password: "demo1234",
    })
    const doctors = (await mockApi("doctors", "GET")) as Doctor[]
    expect(doctors.every((d) => d.schedule)).toBe(true)
    const today = kigaliDate(new Date())
    const bookings = (await mockApi(
      `appointments?from=${addDays(today, -6)}&to=${addDays(today, 7)}`,
      "GET"
    )) as Booking[]
    const free = (department: string, date: string, doctorId?: number) => {
      const list = slotsFor({ doctors, bookings, department, date, doctorId })
      return {
        all: list.length,
        free: list.filter((s) => s.state === "free").length,
      }
    }
    const gaps: string[] = []
    for (let offset = 1; offset <= 6; offset++) {
      const date = addDays(today, offset)
      const weekday = weekdayOf(date)
      for (const department of DEPARTMENTS) {
        // Specialists don't work Sundays; the emergency team does.
        if (weekday === "sunday" && department !== "Emergency Department")
          continue
        if (!free(department, date).free) gaps.push(`${department} ${date}`)
      }
      if (weekday === "saturday" || weekday === "sunday") continue
      for (const doctor of doctors)
        for (const department of doctor.schedule!.departments) {
          const slots = free(department, date, doctor.id)
          if (slots.all && !slots.free) gaps.push(`doctor ${doctor.id} ${date}`)
        }
    }
    expect(gaps).toEqual([])
    expect(bookings.length).toBeGreaterThan(150)
  } finally {
    vi.unstubAllGlobals()
  }
}, 30000)
