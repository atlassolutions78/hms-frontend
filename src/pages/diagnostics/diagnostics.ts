import { useQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { api } from "@/lib/hms-api"
import { rangeOf, type ResultField, type Results } from "@/lib/tests"
import { unitLabel } from "@/lib/departments"

export type OrderStatus =
  | "ordered"
  | "collected"
  | "entered"
  | "checked"
  | "arrived"
  | "imaged"
  | "reported"

/** A doctor's order, as the API returns it: lab tests on one sample, or
 *  one imaging exam, with the patient and where it came from. */
export type TestOrder = {
  id: string
  kind: "lab" | "imaging"
  patientId: string
  encounterId?: string
  admissionId?: string
  tests: string[]
  names: string[]
  urgent: boolean
  note?: string
  orderedBy?: number
  orderedByName: string
  orderedAt: string
  status: OrderStatus
  sampleNo?: string
  collectedAt?: string
  collectedBy?: string
  results?: Results
  comment?: string
  savedAt?: string
  enteredAt?: string
  enteredBy?: string
  checkedAt?: string
  checkedBy?: string
  sentBack?: { reason: string; by: string; at: string }
  arrivedAt?: string
  imagedAt?: string
  imagedBy?: string
  pregnancyAsked?: boolean
  findings?: string
  conclusion?: string
  urgentFinding?: boolean
  reportedAt?: string
  reportedBy?: string
  corrections?: { text: string; by: string; at: string }[]
  reviewedAt?: string
  seenAt?: string
  patientName: string
  patientNumber: number
  rank?: string
  sex?: string
  age?: number
  woman: boolean
  askPregnancy: boolean
  wardName?: string
  bed?: number
  ticket?: string
  abnormal: number
  critical: boolean
  done: boolean
  isNew: boolean
  alert: boolean
}

/** The orders of one visit or one stay, newest first. */
export function useOrders(scope: {
  encounterId?: string
  admissionId?: string
}) {
  const query = scope.admissionId
    ? `admissionId=${scope.admissionId}`
    : `encounterId=${scope.encounterId}`
  return useQuery({
    queryKey: ["orders", query],
    queryFn: () => api<TestOrder[]>(`orders?${query}`),
    refetchInterval: 5000,
  })
}

/** The lab's or radiology's list: open orders and those done today. */
export function useWorklist(kind: "lab" | "radiology") {
  return useQuery({
    queryKey: ["worklist", kind],
    queryFn: () => api<TestOrder[]>(`${kind}/orders`),
    refetchInterval: 5000,
  })
}

export function useLabOrder(id: string) {
  return useQuery({
    queryKey: ["worklist", "lab", id],
    queryFn: () => api<TestOrder>(`lab/orders/${id}`),
  })
}

/** Patients with a result their doctor must see at once: a red dot. */
export function useAlerts(enabled = true) {
  return useQuery({
    queryKey: ["alerts"],
    queryFn: () => api<string[]>("alerts"),
    refetchInterval: 30_000,
    enabled,
  })
}

/** Where the order came from: "Medical ward · Bed 12" or "OPD · GM-014". */
export function placeOf(o: TestOrder, opd: string, bed: (n: number) => string) {
  if (o.wardName)
    return [unitLabel(o.wardName), o.bed && bed(o.bed)]
      .filter(Boolean)
      .join(" · ")
  return [opd, o.ticket].filter(Boolean).join(" · ")
}

/** Minutes since an ISO time, from outside a component (no Date.now in
 *  render). */
export function minutesAgo(iso?: string) {
  return iso
    ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
    : 0
}

/** A time in Kigali, "09:12". */
export function clock(iso?: string) {
  return iso
    ? new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Africa/Kigali",
      }).format(new Date(iso))
    : ""
}

/** "Today" or a short date, for older results. */
export function dayOf(iso: string, language: string) {
  const day = (d: Date) =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Kigali" }).format(d)
  if (day(new Date(iso)) === day(new Date())) return undefined
  return new Intl.DateTimeFormat(language, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Africa/Kigali",
  }).format(new Date(iso))
}

/** A number with thousands separators, as typed: "24000" → "24,000". */
export function grouped(value: string) {
  const n = Number(value.replace(/,/g, ""))
  return value.trim() && !Number.isNaN(n) && Math.abs(n) >= 1000
    ? n.toLocaleString("en-US")
    : value
}

type T = (key: string, options?: Record<string, unknown>) => string

/** "A+" → "a-plus", "below 1:80" → "below-1-80". */
export const choiceSlug = (value: string) =>
  value
    .replace(/\+/g, " plus")
    .replace(/[−-]$/, " minus")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()

/** Test names, result fields and choices in the reader's language. */
export const testName = (t: T, id: string, fallback?: string) =>
  t(`test.name.${id}`, { defaultValue: fallback ?? id })
export const fieldName = (
  t: T,
  testId: string,
  fieldId: string,
  fallback: string
) => t(`test.field.${testId}.${fieldId}`, { defaultValue: fallback })
export const choiceName = (t: T, value: string) =>
  t(`test.choice.${choiceSlug(value)}`, {
    defaultValue: value,
  })

/** A result as read: a choice in the reader's language, a number with
 *  its unit. */
export function valueText(t: T, field: ResultField, value: string) {
  if (field.choices) return choiceName(t, value)
  if (field.text) return value
  if (field.unit?.startsWith("/")) return `${grouped(value)}${field.unit}`
  return [grouped(value), field.unit].filter(Boolean).join(" ")
}

/** The normal range, or the normal choice. */
export function rangeText(t: T, field: ResultField, woman: boolean) {
  if (field.choices) {
    const normal =
      field.abnormal && field.choices.find((c) => !field.abnormal!.includes(c))
    return normal ? choiceName(t, normal) : ""
  }
  const { lo, hi } = rangeOf(field, woman)
  if (lo === 0 && hi === 0) return t("diag.none")
  return lo !== undefined && hi !== undefined ? `${lo} – ${hi}` : ""
}

/** "Diane I." */
export function shortName(name?: string) {
  if (!name) return ""
  const [first, ...rest] = name.split(" ")
  return rest.length ? `${first} ${rest.at(-1)![0]}.` : first
}

/** "1 h 05 min" or "37 min". */
export function useDuration() {
  const { t } = useTranslation()
  return (minutes: number) =>
    minutes >= 60
      ? t("diag.duration.hm", {
          h: Math.floor(minutes / 60),
          m: String(minutes % 60).padStart(2, "0"),
        })
      : t("diag.duration.m", { m: minutes })
}
