import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/hms-api"

/**
 * The military roster, as mms-frontend's DSS module gets it (DssPerson):
 * only what the hospital needs of each soldier, never the whole military
 * record. Patients are registered from it, so their identity, rank, unit
 * and blood group come from mms rather than being typed in again.
 *
 * Until the mms integration exists, the fake backend (src/lib/mock-api.ts)
 * answers GET /roster with sample soldiers.
 */
export type RosterPerson = {
  /** The soldier's id in mms. */
  id: number
  name: string
  rank: string
  serviceNumber: string
  /** Their unit (formation). */
  unit: string
  serviceStatus: string
  healthStatus?: string
  gender?: "MALE" | "FEMALE"
  /** DSS gets the age only; the hospital needs the date of birth too. */
  dateOfBirth?: string
  bloodGroup?: string
  phone?: string
  /** Who to call in an emergency: name, relationship and phone only. */
  nextOfKin?: { name?: string; relationship?: string; phone?: string }
  /** Medical staff only: what they practise, as mms records their trade. */
  speciality?: string
  /** Set when the soldier is already a patient here. */
  patientId?: string
}

// The lists below are mms-frontend's (src/pages/military/model.ts), so the
// stored values match it.

/** Most senior first. */
export const RANKS = [
  { label: "Gen Maj", value: "MAJOR_GENERAL" },
  { label: "Gen Bde", value: "BRIGADIER_GENERAL" },
  { label: "Col", value: "COLONEL" },
  { label: "Lt Col", value: "LIEUTENANT_COLONEL" },
  { label: "Maj", value: "MAJOR" },
  { label: "Capt", value: "CAPTAIN" },
  { label: "Lt", value: "LIEUTENANT" },
  { label: "SLt", value: "SECOND_LIEUTENANT" },
  { label: "AC", value: "AC" },
  { label: "A1", value: "A1" },
  { label: "Adj", value: "ADJUDANT" },
  { label: "1SM", value: "FIRST_SERGEANT_MAJOR" },
  { label: "SM", value: "SERGEANT_MAJOR" },
  { label: "1Sgt", value: "FIRST_SERGEANT" },
  { label: "Sgt", value: "SERGEANT" },
  { label: "Cpl", value: "CORPORAL" },
  { label: "Pte", value: "PRIVATE" },
] as const

export const BLOOD_GROUPS = [
  { label: "A+", value: "A_POSITIVE" },
  { label: "A-", value: "A_NEGATIVE" },
  { label: "B+", value: "B_POSITIVE" },
  { label: "B-", value: "B_NEGATIVE" },
  { label: "AB+", value: "AB_POSITIVE" },
  { label: "AB-", value: "AB_NEGATIVE" },
  { label: "O+", value: "O_POSITIVE" },
  { label: "O-", value: "O_NEGATIVE" },
] as const

export const HEALTH_STATUSES = [
  "FIT",
  "UNFIT",
  "ADMITTED",
  "DISCHARGED",
] as const

/** "CAPTAIN" → "Capt". */
export function rankLabel(value?: string) {
  if (!value) return undefined
  return RANKS.find((rank) => rank.value === value)?.label ?? value
}

/** "O_POSITIVE" → "O+". */
export function bloodGroupLabel(value?: string) {
  if (!value) return undefined
  return BLOOD_GROUPS.find((group) => group.value === value)?.label ?? value
}

/** "Capt Eric Habimana", as mms writes a soldier's name. */
export function nameWithRank(person: { rank?: string; name: string }) {
  return [rankLabel(person.rank), person.name].filter(Boolean).join(" ")
}

/** Still serving: not retired, deserted or deceased. */
export function isOnActiveDuty(person: { serviceStatus: string }) {
  return person.serviceStatus === "ACTIVE_DUTY"
}

/** "Jeanne Uwase (Spouse) · +250788123456". */
export function emergencyContactLine(kin: RosterPerson["nextOfKin"]) {
  if (!kin) return undefined
  const who = [kin.name, kin.relationship && `(${kin.relationship})`]
    .filter(Boolean)
    .join(" ")
  return [who, kin.phone].filter(Boolean).join(" · ") || undefined
}

export function useRoster() {
  return useQuery({
    queryKey: ["roster"],
    queryFn: () => api<RosterPerson[]>("roster"),
  })
}
