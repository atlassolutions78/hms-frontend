import { useQuery, type QueryClient } from "@tanstack/react-query"
import type { TFunction } from "i18next"
import { api } from "@/lib/hms-api"
import { hasRole, type AuthContextProps, type Role } from "@/lib/auth"
import { testName } from "@/pages/diagnostics/diagnostics"
import { doctorShort } from "@/pages/pharmacy/pharmacy"

type T = TFunction

export type Status =
  | "ready"
  | "part"
  | "overdue"
  | "paid"
  | "deposit"
  | "pharmacy"
  | "doctor"
  | "waiting"
  | "bed"
  | "care"

export type BillRow = {
  id: string
  number: string
  patientId: string
  patientName: string
  patientNumber: number
  rank?: string
  unit?: string
  serviceNumber?: string
  kind: "opd" | "stay"
  ticket?: string
  department?: string
  wardName?: string
  bed?: number
  nights: number
  admittedAt?: string
  dischargedAt?: string
  doneAt?: string
  reason?: string
  pharmacyStatus?: "waiting" | "ready"
  payer: string
  share: number
  total: number
  insurerPart: number
  discount: number
  discountWaiting: boolean
  patientPart: number
  paid: number
  due: number
  status: Status
  closedAt?: string
  openedAt: string
  lastPaidAt?: string
  lastMethod?: "cash"
}

export type Charge = {
  group: "consult" | "lab" | "img" | "ward" | "med" | "svc"
  key: string
  name: string
  src: {
    kind:
      | "visit"
      | "sample"
      | "scan"
      | "nights"
      | "given"
      | "sent"
      | "out"
      | "extra"
      | "past"
    at: string
    ticket?: string
    doctor?: string
    by?: string
    bed?: number
    ward?: string
    swapFor?: string
    form?: string
    why?: string
    extraId?: string
  }
  qty: number
  price: number
  amount: number
  free?: boolean
}

export type Payment = {
  id: string
  receipt: string
  billId: string
  amount: number
  method: "cash"
  given?: number
  deposit: boolean
  at: string
  by: string
  till: string
  cancelled?: { reason: string; by: string; at: string }
}

export type Discount = {
  id: string
  amount: number
  reason: string
  note?: string
  by: string
  at: string
  status: "given" | "waiting" | "refused"
  decidedBy?: string
  decidedAt?: string
}

export type BillDetail = BillRow & {
  charges: Charge[]
  history: { at: string; kind: string; params?: Record<string, unknown> }[]
  discounts: Discount[]
  payments: Payment[]
  followUpAt?: string
}

export type ClaimSummary = {
  insurer: string
  month: string
  status: "open" | "sent" | "paid"
  bills: number
  total: number
  part: number
  toCheck: number
}

export type BillsResponse = {
  rows: BillRow[]
  claims: ClaimSummary[]
  figures: {
    collected: number
    collectedCount: number
    billed: number
    billedCount: number
    owe: number
    oweCount: number
    insurers: { insurer: string; amount: number }[]
  }
}

export type TillPayment = Payment & {
  billNumber: string
  patientName: string
  rank?: string
}
export type Till = {
  id: string
  day: string
  name: string
  by: string
  float: number
  openedAt: string
  closedAt?: string
  counted?: number
  reason?: string
  cash: number
  expected: number
}
export type TillResponse = {
  till?: Till
  payments: TillPayment[]
  float: number
  name: string
}

export type ClaimRow = {
  id: string
  number: string
  patientName: string
  rank?: string
  member: boolean
  serviceNumber?: string
  kind: "opd" | "stay"
  nights: number
  closedAt?: string
  total: number
  part: number
  check?: "serviceNumber"
}
export type Claim = {
  insurer: string
  month: string
  share: number
  status: "open" | "sent" | "paid"
  number: string
  sentAt?: string
  sentBy?: string
  paidAt?: string
  paidAmount?: number
  paidBy?: string
  note?: string
  rows: ClaimRow[]
  total: number
  part: number
  stays: number
  toCheck: number
  owedBefore: number
  lastPaid?: { month: string; paidAt?: string }
  earlier: {
    month: string
    bills: number
    sentAt: string
    paidAt?: string
    paidAmount?: number
    part: number
    note?: string
  }[]
}

export type PriceItem = {
  key: string
  group: "consult" | "lab" | "img" | "med" | "svc"
  id: string
  name: string
  form?: string
  sub?: string
  price: number
  changedAt: string
  changedBy?: string
  was?: number
}
export type Prices = {
  items: PriceItem[]
  wards: { id: string; name: string; where: string; price: number }[]
  insurers: { id: string; needs: string; share: number }[]
}

export type Report = {
  period: string
  from: string
  billed: number
  collected: number
  owe: number
  insurersOwe: number
  sources: Record<"ward" | "med" | "consult" | "lab" | "img" | "svc", number>
  insurers: { insurer: string; amount: number; sent: string[]; month: string }[]
  tills: Till[]
  overdue: {
    id: string
    number: string
    patientName: string
    rank?: string
    kind: "opd" | "stay"
    closedAt?: string
    payer: string
    member: boolean
    due: number
  }[]
}

// ── Who can do what ─────────────────────────────────────────────────────────

export const CASHIER: Role[] = ["admin", "billing"]
export const MANAGER: Role[] = ["admin", "management"]
export const isCashier = (auth: AuthContextProps | null | undefined) =>
  hasRole(auth, CASHIER)
export const isManager = (auth: AuthContextProps | null | undefined) =>
  hasRole(auth, MANAGER)

// ── Data ────────────────────────────────────────────────────────────────────

export function useBills() {
  return useQuery({
    queryKey: ["bills"],
    queryFn: () => api<BillsResponse>("billing/bills"),
    refetchInterval: 30_000,
  })
}

export function useBill(id: string) {
  return useQuery({
    queryKey: ["bills", id],
    queryFn: () => api<BillDetail>(`billing/bills/${id}`),
  })
}

export function useTill(enabled = true) {
  return useQuery({
    queryKey: ["till"],
    queryFn: () => api<TillResponse>("billing/till"),
    enabled,
  })
}

export function useClaim(insurer: string, month: string) {
  return useQuery({
    queryKey: ["claims", insurer, month],
    queryFn: () => api<Claim>(`billing/claims/${insurer}/${month}`),
  })
}

export function usePrices() {
  return useQuery({
    queryKey: ["prices"],
    queryFn: () => api<Prices>("billing/prices"),
  })
}

export function useReport(period: string) {
  return useQuery({
    queryKey: ["reports", period],
    queryFn: () => api<Report>(`reports?period=${period}`),
  })
}

/** Everything billing shows: refresh after any change. */
export function refreshBilling(queryClient: QueryClient) {
  for (const key of ["bills", "till", "claims", "reports", "prices"])
    void queryClient.invalidateQueries({ queryKey: [key] })
}

// ── Words and numbers ───────────────────────────────────────────────────────

/** "12,750". */
export const money = (n: number) => Math.round(n).toLocaleString("en-US")
/** "CDF 12,750". */
export const cdf = (n: number) => `CDF ${money(n)}`

/** Payer chip: "MMI · 85%". */
export function payerText(t: T, payer: string, share: number) {
  return payer === "private"
    ? t("bill.payer.privateChip")
    : `${t(`bill.payer.${payer}Short`)} · ${share}%`
}

/** Statuses that ask the cashier for money now. */
export const TO_PAY: Status[] = ["ready", "part", "overdue"]
/** Still in care: charges are still being added. */
export const IN_CARE: Status[] = [
  "deposit",
  "pharmacy",
  "doctor",
  "waiting",
  "bed",
  "care",
]

export function statusTone(status: Status) {
  if (status === "ready") return "bg-primary text-primary-foreground"
  if (status === "part" || status === "deposit")
    return "bg-brand-gold/25 text-brand-800 dark:text-brand-gold"
  if (status === "overdue") return "bg-destructive/10 text-destructive"
  return "bg-muted text-muted-foreground"
}

/** "OPD visit GM-004" or "Medical ward, 3 nights". */
export function forText(t: T, b: BillRow) {
  if (b.kind === "opd")
    return b.ticket
      ? t("bill.for.opd", { ticket: b.ticket })
      : t("bill.for.opdPlain")
  if (!b.wardName) return t("bill.for.stayPlain", { count: b.nights })
  return b.dischargedAt || b.closedAt
    ? t("bill.for.stay", { ward: b.wardName, count: b.nights })
    : t("bill.for.stayNight", { ward: b.wardName, n: b.nights + 1 })
}

/** A short date: "Fri 4 Dec". */
export function shortDay(iso: string | undefined, language: string) {
  if (!iso) return ""
  return new Intl.DateTimeFormat(language, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Africa/Kigali",
  }).format(new Date(iso))
}

/** "December 2026" from "2026-12". */
export function monthName(month: string, language: string, withYear = false) {
  return new Intl.DateTimeFormat(language, {
    month: "long",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  }).format(new Date(`${month}-15T12:00:00Z`))
}

/** The item's name in the reader's language where we have one. */
export function chargeName(t: T, c: Pick<Charge, "group" | "key" | "name">) {
  const id = c.key.slice(c.key.indexOf(":") + 1)
  if (c.group === "lab" || c.group === "img") return testName(t, id, c.name)
  if (c.group === "svc") return t(`price.service.${id}`, { defaultValue: id })
  if (c.group === "consult") return t("bill.consultIn", { department: c.name })
  return c.name
}

/** Who did it, shortened: "Dr. Mukamana". */
export const doctorOf = (name?: string) => (name ? doctorShort(name) : "")

/** A CSV file the browser downloads, for Excel. */
export function downloadCsv(name: string, rows: (string | number)[][]) {
  const text = rows
    .map((r) =>
      r
        .map((cell) => {
          const s = String(cell ?? "")
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
        })
        .join(",")
    )
    .join("\n")
  const url = URL.createObjectURL(
    new Blob([`\uFEFF${text}`], { type: "text/csv;charset=utf-8" })
  )
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}
