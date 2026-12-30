import { useQuery } from "@tanstack/react-query"
import { api, type Patient } from "@/lib/hms-api"
import { kigaliMinutes } from "@/lib/schedule"
import type { Rx } from "@/pages/pharmacy/pharmacy"
import type { QueueEntry } from "@/pages/queue/queue"

/** What the nurse measured while the patient waited. */
export type Vitals = {
  takenAt: string
  takenBy: string
  systolic?: number
  diastolic?: number
  pulse?: number
  temperature?: number
  spo2?: number
  respiration?: number
  sugar?: number
  weight?: number
  height?: number
  pain?: number
  note?: string
}

export type Diagnosis = { code: string; label: string; main?: boolean }

export type Prescription = {
  outside?: boolean
  /** Set when picked from the pharmacy's list. */
  medicineId?: string
  medicine: string
  dose: string
  often: string
  days: string
}

export const OUTCOMES = ["home", "follow-up", "refer", "admit"] as const
/** How only an Emergency Department visit can also end. */
export const EMERGENCY_OUTCOMES = ["theatre", "transfer", "died"] as const
export type Outcome =
  (typeof OUTCOMES)[number] | (typeof EMERGENCY_OUTCOMES)[number]

/** The doctor's record of one visit. */
export type Consultation = {
  provisional?: string
  followUpDays?: number
  complaint?: string
  history?: string
  examination?: string
  diagnoses: Diagnosis[]
  prescriptions: Prescription[]
  outcome?: Outcome
  followUpAt?: string
  referTo?: string
  admitWard?: string
  admitReason?: string
  theatreReason?: string
  transferTo?: string
  transferReason?: string
  deathCause?: string
  deathAt?: string
}

/** GET visits/:id: the ticket, the patient and their earlier visits. */
export type Visit = QueueEntry & {
  patient: Patient
  history: QueueEntry[]
  /** What the pharmacy did with the prescription, once the visit is done. */
  pharmacy?: Rx
}

export function useVisit(id: string) {
  return useQuery({
    queryKey: ["visit", id],
    queryFn: () => api<Visit>(`visits/${id}`),
  })
}

/** The readings a nurse takes. Normal ranges are for adults; a reading
 *  outside them shows in red with "high" or "low". */
export type VitalKey =
  | "pulse"
  | "temperature"
  | "spo2"
  | "respiration"
  | "sugar"
  | "weight"
  | "height"

export const VITAL_FIELDS: {
  key: VitalKey
  unit: string
  step: string
  normal?: [number, number]
}[] = [
  { key: "pulse", unit: "/min", step: "1", normal: [60, 100] },
  { key: "temperature", unit: "°C", step: "0.1", normal: [35.5, 37.9] },
  { key: "spo2", unit: "%", step: "1", normal: [95, 100] },
  { key: "respiration", unit: "/min", step: "1", normal: [12, 20] },
  { key: "sugar", unit: "mmol/L", step: "0.1", normal: [3.9, 11] },
  { key: "weight", unit: "kg", step: "0.1" },
  { key: "height", unit: "cm", step: "1" },
]

export type Flag = "high" | "low" | undefined

/** Whether a reading is out of its normal range. */
export function flagOf(
  key: VitalKey | "systolic" | "diastolic",
  value?: number
): Flag {
  if (value === undefined || Number.isNaN(value)) return undefined
  const range =
    key === "systolic"
      ? [90, 139]
      : key === "diastolic"
        ? [60, 89]
        : VITAL_FIELDS.find((f) => f.key === key)?.normal
  if (!range) return undefined
  return value > range[1] ? "high" : value < range[0] ? "low" : undefined
}

/** Blood pressure's flag: the worse of its two numbers. */
export function pressureFlag(vitals?: Partial<Vitals>): Flag {
  return (
    flagOf("systolic", vitals?.systolic) ??
    flagOf("diastolic", vitals?.diastolic)
  )
}

/** BMI from weight and height, to one decimal. */
export function bmiOf(vitals?: Partial<Vitals>) {
  if (!vitals?.weight || !vitals.height) return undefined
  const metres = vitals.height / 100
  return Math.round((vitals.weight / (metres * metres)) * 10) / 10
}

/** The readings out of range, as keys: for the "mark urgent?" prompt. */
export function outOfRange(vitals: Partial<Vitals>) {
  const keys: string[] = []
  if (pressureFlag(vitals)) keys.push("pressure")
  for (const field of VITAL_FIELDS)
    if (flagOf(field.key, vitals[field.key])) keys.push(field.key)
  return keys
}

export const WARD_KINDS = ["adults", "men", "women", "children", "mixed"]

/** A ward, with how its beds stand. `free` counts beds ready for a patient:
 *  not in use, not being cleaned and not closed. */
export type Ward = {
  id: string
  name: string
  where: string
  kind: string
  beds: number
  price: number
  nurse: string
  open: boolean
  taken: number[]
  cleaning: number[]
  closed: number[]
  free: number
}

export function useWards() {
  return useQuery({
    queryKey: ["wards"],
    queryFn: () => api<Ward[]>("wards"),
  })
}

export type BedState = "used" | "free" | "cleaning" | "closed"

/** One bed on the bed map. */
export type Bed = {
  n: number
  state: BedState
  /** Why it is being cleaned or closed, by whom and since when. */
  reason?: string
  by?: string
  at?: string
  stay?: Admission & { expectedHome?: string }
}

/** GET wards/:id: one ward bed by bed, and who is waiting to come in. */
export type BedMap = Ward & { beds: Bed[]; coming: Admission[] }

export function useBedMap(id: string | undefined) {
  return useQuery({
    queryKey: ["wards", id],
    queryFn: () => api<BedMap>(`wards/${id}`),
    enabled: Boolean(id),
    refetchInterval: 30_000,
  })
}

export type AdmissionStatus =
  "requested" | "admitted" | "discharged" | "cancelled"
export type Condition = "stable" | "watch" | "ready"

/** A row of GET /admissions. */
export type Admission = {
  id: string
  patientId: string
  patientName: string
  patientNumber: number
  rank?: string
  encounterId?: string
  ward: string
  wardName: string
  bed?: number
  status: AdmissionStatus
  reason: string
  source: string
  requestedBy?: number
  requestedByName?: string
  doctorId?: number
  doctorName?: string
  requestedAt: string
  admittedAt?: string
  expectedDays?: number
  note?: string
  condition: Condition
  diagnosis?: string
}

export function useAdmissions() {
  return useQuery({
    queryKey: ["admissions"],
    queryFn: () => api<Admission[]>("admissions"),
    refetchInterval: 15_000,
  })
}

/** Which day of a stay it is: 1 on the day of admission. */
export function stayDay(since: string) {
  return Math.floor((Date.now() - new Date(since).getTime()) / 86_400_000) + 1
}

/** Minutes since midnight in Kigali, now. */
export function nowMinutes() {
  return kigaliMinutes(new Date())
}

/** A medicine on the ward chart; `times` empty means when needed. */
export type Order = {
  id: string
  medicine: string
  dose: string
  often: string
  times: string[]
  startedAt: string
  by: string
}

export type Dose = {
  orderId: string
  day: string
  time: string
  status: "given" | "missed"
  reason?: string
  by: string
  at: string
}

export type StayNote = {
  id: string
  kind: "round" | "nursing" | "admission"
  text: string
  by: string
  role: string
  at: string
}

/** GET admissions/:id: one stay and its chart. */
export type Stay = Admission & {
  patient: Patient
  visit?: {
    id: string
    ticket: string
    department: string
    complaint?: string
    diagnoses: Diagnosis[]
  }
  orders: Order[]
  doses: Dose[]
  notes: StayNote[]
  observations: Vitals[]
  expectedHome?: string
  dischargedAt?: string
  dischargeSummary?: string
  homeMedicines?: string
  followUpAt?: string
  /** Ward supplies and medicines to take home, newest first. */
  pharmacy: Rx[]
}

export function useStay(id: string) {
  return useQuery({
    queryKey: ["stay", id],
    queryFn: () => api<Stay>(`admissions/${id}`),
    refetchInterval: 30_000,
  })
}

/** Where a fixed-time dose stands: given or not given (recorded), or due
 *  within the hour, late past it, or later today. */
export type DoseState = "given" | "missed" | "due" | "late" | "later"

export function doseState(
  time: string,
  dose: Dose | undefined,
  now: number
): DoseState {
  if (dose) return dose.status
  const [h, m] = time.split(":").map(Number)
  const at = h * 60 + m
  if (now >= at + 60) return "late"
  if (now >= at - 60) return "due"
  return "later"
}

/** An order's dose times that count today: not the ones before it was
 *  started, when that was today. */
export function timesToday(order: Order) {
  if (kigaliDateOf(order.startedAt) !== kigaliDateOf(new Date().toISOString()))
    return order.times
  const start = kigaliMinutes(order.startedAt)
  return order.times.filter((t) => {
    const [h, m] = t.split(":").map(Number)
    return h * 60 + m >= start - 60
  })
}

const kigaliDateOf = (iso: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Kigali" }).format(
    new Date(iso)
  )
