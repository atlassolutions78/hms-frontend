import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/hms-api"
import { rankLabel } from "@/lib/roster"
import type { Doctor } from "@/lib/schedule"

/** The doctors (the mms Medical unit), each with their schedule here. */
export function useDoctors() {
  return useQuery({
    queryKey: ["doctors"],
    queryFn: () => api<Doctor[]>("doctors"),
  })
}

/** "Capt Dr. Jean Paul Nkurunziza". */
export function doctorName(doctor: Pick<Doctor, "rank" | "name">) {
  return `${rankLabel(doctor.rank)} Dr. ${doctor.name}`
}

/** The doctors who can be booked in a department. */
export function doctorsIn(doctors: Doctor[] | undefined, department: string) {
  return (doctors ?? []).filter((doctor) =>
    doctor.schedule?.departments.includes(department)
  )
}

/** Every department at least one doctor is scheduled for, A to Z. */
export function bookableDepartments(doctors: Doctor[] | undefined) {
  return [
    ...new Set(
      (doctors ?? []).flatMap((doctor) => doctor.schedule?.departments ?? [])
    ),
  ].sort()
}
