import { useQuery } from "@tanstack/react-query"
import type { TFunction } from "i18next"
import { api } from "@/lib/hms-api"
import type { DepartmentId, StoreId } from "@/lib/stores"
import { cn } from "@/lib/utils"
import { clock, dayOf } from "@/pages/diagnostics/diagnostics"
import {
  OFTEN,
  PACK_FORMS,
  timesPerDay,
  type Form,
  type Group,
  type Medicine,
  type SupplyUnit,
} from "@/lib/medicines"

type T = TFunction

export type StockStatus = "ok" | "low" | "out"

/** GET medicines: the list with what is on the shelf. */
export type MedicineRow = Medicine & {
  onHand: number
  status: StockStatus
  nearestExpiry?: string
  soon: boolean
  soonBatches: number
  weekly: number
  asked: number
}

export type Batch = {
  id: string
  medicineId: string
  batchNo: string
  expiry: string
  left: number
  receivedAt: string
  /** Days to the end of the expiry month. */
  days: number
}

export type Movement = {
  id: string
  itemId: string
  change: number
  kind:
    | "given"
    | "ward"
    | "delivery"
    | "count"
    | "damaged"
    | "expired"
    | "returned"
    | "putBack"
    | "issued"
  text: string
  batchNo?: string
  by: string
  at: string
}

export type MedicineDetail = MedicineRow & {
  batches: Batch[]
  movements: Movement[]
}

export type Outcome = "give" | "part" | "out" | "swap"

export type SwapOption = {
  id: string
  name: string
  form: Form
  perDose: number
  onHand: number
  qty: number
  batches: Batch[]
}

export type RxLine = {
  id: string
  medicineId?: string
  medicine: string
  dose: string
  often: string
  days: string
  qty: number
  orderId?: string
  outcome?: Outcome
  given?: number
  batchId?: string
  batchNo?: string
  swapTo?: string
  swapName?: string
  swapForm?: Form
  form?: Form
  perDose?: number
  group?: Group
  onHand: number
  batches?: Batch[]
  swaps?: SwapOption[]
}

export type RxStatus = "waiting" | "ready" | "given" | "returned" | "cancelled"

/** A prescription at the pharmacy, with the patient and where it came from. */
export type Rx = {
  id: string
  patientId: string
  source: "opd" | "discharge" | "ward"
  encounterId?: string
  admissionId?: string
  doctorName: string
  sentAt: string
  status: RxStatus
  lines: RxLine[]
  /** Prescribed but not stocked here: the patient buys these outside. */
  outside?: { medicine: string; dose: string; often: string; days: string }[]
  readyAt?: string
  readyBy?: string
  givenAt?: string
  givenBy?: string
  returnedAt?: string
  patientName: string
  patientNumber: number
  rank?: string
  sex?: string
  age?: number
  weight?: number
  ticket?: string
  wardName?: string
  bed?: number
  diagnosis?: string
}

export type SupplyRow = {
  id: string
  name: string
  store: StoreId
  unit: SupplyUnit
  min: number
  onHand: number
  status: StockStatus
  weekly: number
}

export type SupplyRequest = {
  id: string
  store: StoreId
  /** A ward's id, or empty when a department asked. */
  ward: string
  wardName?: string
  department?: DepartmentId
  by: string
  at: string
  status: "waiting" | "issued" | "declined"
  doneAt?: string
  doneBy?: string
  reason?: string
  items: {
    supplyId: string
    asked: number
    given?: number
    name: string
    unit?: SupplyUnit
    onHand: number
  }[]
}

export type Delivery = {
  id: string
  kind: "medicine" | "supply"
  supplier: string
  note: string
  lines: number
  at: string
  by: string
}

export function useMedicines() {
  return useQuery({
    queryKey: ["medicines"],
    queryFn: () => api<MedicineRow[]>("medicines"),
  })
}

export function useMedicine(id: string | undefined) {
  return useQuery({
    queryKey: ["medicines", id],
    queryFn: () => api<MedicineDetail>(`medicines/${id}`),
    enabled: Boolean(id),
  })
}

export function usePrescriptions() {
  return useQuery({
    queryKey: ["prescriptions"],
    queryFn: () => api<Rx[]>("prescriptions"),
    refetchInterval: 30_000,
  })
}

export function usePrescription(id: string) {
  return useQuery({
    queryKey: ["prescriptions", id],
    queryFn: () => api<Rx>(`prescriptions/${id}`),
  })
}

/** One store's items, or every store's when no store is given. */
export function useSupplies(store?: StoreId, enabled = true) {
  return useQuery({
    queryKey: ["supplies", store ?? "all"],
    queryFn: () =>
      api<SupplyRow[]>(store ? `supplies?store=${store}` : "supplies"),
    enabled,
  })
}

/** The wards' requests to one store. */
export function useSupplyRequests(store: StoreId) {
  return useQuery({
    queryKey: ["supply-requests", store],
    queryFn: () => api<SupplyRequest[]>(`supply-requests?store=${store}`),
    refetchInterval: 30_000,
  })
}

export function useDeliveries(kind: "medicine" | "supply") {
  return useQuery({
    queryKey: ["deliveries", kind],
    queryFn: () => api<Delivery[]>(`deliveries?kind=${kind}`),
  })
}

/** Everything a stock change touches, to refresh after it. */
export const STOCK_KEYS = [
  "medicines",
  "prescriptions",
  "supplies",
  "supply-requests",
  "stores",
  "deliveries",
  "visit",
  "stay",
]

/** "3 times a day" in the reader's language; free text as written. */
export function oftenLabel(t: T, often: string) {
  const index = OFTEN.indexOf(often as (typeof OFTEN)[number])
  return index >= 0 ? t(`pharm.often.${index}`) : often
}

/** "21 capsules", "1,782 tablets", "1 inhaler". */
export function unitCount(t: T, form: Form | undefined, count: number) {
  return t(`pharm.unit.${form ?? "tablet"}`, {
    count,
    n: count.toLocaleString("en"),
  })
}

/** "Amoxicillin 500 mg capsule", but "Salbutamol inhaler" as it is. */
export function nameWithForm(t: T, name: string, form?: Form) {
  if (!form) return name
  const word = t(`pharm.form.${form}`).toLowerCase()
  return name.toLowerCase().includes(word) ? name : `${name} ${word}`
}

/** "500 mg · 3 times a day · 7 days". */
export function howText(
  t: T,
  line: Pick<RxLine, "dose" | "often" | "days">,
  ward = false
) {
  return [
    line.dose,
    line.often && oftenLabel(t, line.often),
    line.days &&
      (ward
        ? t("pharm.forWardDays", { count: Number(line.days) })
        : t("pharm.days", { count: Number(line.days) })),
  ]
    .filter(Boolean)
    .join(" · ")
}

/** What the label tells the patient. */
export function labelText(
  t: T,
  line: Pick<RxLine, "dose" | "often" | "days" | "group">,
  form: Form | undefined,
  perDose: number | undefined
) {
  const often = line.often ? oftenLabel(t, line.often).toLowerCase() : ""
  const take =
    perDose && form && !PACK_FORMS.includes(form)
      ? t("pharm.label.takeCount", {
          what: unitCount(t, form, perDose),
          often,
        })
      : t("pharm.label.take", { dose: line.dose, often })
  const days =
    line.days && !/when|needed/i.test(line.often)
      ? ` ${t("pharm.label.forDays", { count: Number(line.days) })}`
      : ""
  const finish =
    line.group === "antibiotic" ? ` ${t("pharm.label.finish")}` : ""
  return `${take}${days}.${finish}`
}

/** "Capt Dr. Jean Paul Nkurunziza" → "Dr. Nkurunziza". */
export function doctorShort(name: string) {
  const last = name.trim().split(" ").at(-1)
  return last ? `Dr. ${last}` : ""
}

/** How many the line comes to, for any dose rule. */
export function dosesADay(often: string) {
  return timesPerDay(often)
}

/** Over 20 minutes waiting is late at the pharmacy window. */
export const LATE_MINUTES = 20

/** Why a count changed. */
export const REASONS = ["count", "damaged", "expired", "returned"] as const

export const statusChip = (status: StockStatus) =>
  cn(
    "rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
    status === "out"
      ? "bg-destructive/10 text-destructive"
      : status === "low"
        ? "bg-brand-gold/20 text-[#6b5c2e] dark:text-brand-gold"
        : "bg-muted text-brand-800"
  )

/** "Today 10:52" or "14 Dec". */
export function whenText(t: T, iso: string, language: string) {
  return dayOf(iso, language) ?? t("pharm.todayAt", { time: clock(iso) })
}

/** "Given · SLt Claudine Uwase". */
export function movementText(t: T, m: Movement) {
  return [t(`pharm.move.${m.kind}`), m.text].filter(Boolean).join(" · ")
}
