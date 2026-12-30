import { useQuery } from "@tanstack/react-query"
import { callingCodes } from "@/lib/calling-codes"
import { api, type Patient } from "@/lib/hms-api"

export { patientNumber } from "@/lib/hms-api"

export const GENDERS = ["Male", "Female", "Prefer not to say"] as const

/** First, middle and last names, as one. */
export function fullName(
  patient: Pick<Patient, "firstName" | "middleName" | "lastName">
) {
  return [patient.firstName, patient.middleName, patient.lastName]
    .filter(Boolean)
    .join(" ")
}

/** Today's date in Kigali, yyyy-MM-dd: what "today" means at the hospital. */
export function kigaliDate() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Africa/Kigali",
  }).format()
}

/** Whole years between a date of birth and `today` (both yyyy-MM-dd). */
export function ageOnDate(birthDate: string, today: string) {
  if (!birthDate || birthDate > today) return undefined
  return (
    Number(today.slice(0, 4)) -
    Number(birthDate.slice(0, 4)) -
    Number(today.slice(5) < birthDate.slice(5))
  )
}

/** "+243812…" → its region and the digits after the calling code.
 *  Congo (DRC) when there's no number yet. */
export function splitTelephone(value = "") {
  const compact = value.trim().replace(/[\s().-]/g, "")
  const code = callingCodes.find(({ code }) => compact.startsWith(code))
  const digits = code ? compact.slice(code.code.length) : compact
  const region = code?.code === "+1" ? "US" : (code?.region ?? "CD")
  return { region, digits: /^\d+$/.test(digits) ? digits : "" }
}

/** The full number from a region and its digits, or undefined when empty. */
export function joinTelephone(region: string, digits: string) {
  const code = callingCodes.find((entry) => entry.region === region)?.code
  const trimmed = digits.trim()
  return trimmed && code ? code + trimmed : undefined
}

export function formatKigaliDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    timeZone: "Africa/Kigali",
  })
}

export function usePatient(id: string | null | undefined) {
  return useQuery({
    queryKey: ["patient", id],
    queryFn: () => api<Patient>(`patients/${id}`),
    enabled: !!id,
  })
}
