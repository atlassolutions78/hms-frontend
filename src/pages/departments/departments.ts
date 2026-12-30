import { useDepartments } from "@/lib/departments"
import { useDoctors } from "@/lib/doctors"
import type { Doctor } from "@/lib/schedule"
import { hoursOn, kigaliDate } from "@/lib/schedule"
import { useTodayQueue, isActive } from "@/pages/queue/queue"
import type { Department } from "@/pages/intake/departments"

/** One department today: who is waiting, who is being seen, who works. */
export type DepartmentToday = Department & {
  waiting: number
  withDoctor: number
  doctors: Doctor[]
  onDuty: Doctor[]
}

/** Every department with today's figures, in the hospital's order. */
export function useDepartmentsToday() {
  const departments = useDepartments()
  const doctors = useDoctors()
  const queue = useTodayQueue()
  const today = kigaliDate(new Date())
  const list: DepartmentToday[] = (departments.data ?? []).map((d) => {
    const entries = (queue.data ?? []).filter(
      (e) => e.department === d.name && isActive(e.status)
    )
    const staff = (doctors.data ?? []).filter((doc) =>
      doc.schedule?.departments.includes(d.name)
    )
    return {
      ...d,
      waiting: entries.filter((e) => e.status === "waiting").length,
      withDoctor: entries.filter(
        (e) => e.status === "called" || e.status === "with-doctor"
      ).length,
      doctors: staff,
      onDuty: staff.filter((doc) => !!hoursOn(doc.schedule, today)),
    }
  })
  return {
    list,
    isLoading: departments.isLoading || doctors.isLoading,
    error: departments.error ?? doctors.error,
  }
}

/** The ICU is a ward: its id in Wards & beds. */
export const ICU_WARD = "icu"
