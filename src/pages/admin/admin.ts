import { useQuery, type QueryClient } from "@tanstack/react-query"
import type { TFunction } from "i18next"
import { api } from "@/lib/hms-api"
import { fromBackendRole } from "@/lib/auth"
import type { EquipmentExtra, StoreExtra } from "@/lib/stores"
import { money } from "@/pages/billing/billing"

type T = TFunction

export const BACKEND_ROLES = [
  "administrator",
  "receptionist",
  "doctor",
  "nurse",
  "lab",
  "pharmacist",
  "storekeeper",
  "billing",
  "management",
] as const

export const WORKS_IN = [
  "hospital",
  "frontDesk",
  "generalMedicine",
  "surgery",
  "paediatrics",
  "maternity",
  "medicalWard",
  "surgicalWard",
  "laboratory",
  "radiology",
  "pharmacy",
  "cashDesk",
  "stores",
] as const

/** Where someone in each role usually works, picked when the role is. */
export const DEFAULT_WORKS_IN: Record<string, string> = {
  administrator: "hospital",
  receptionist: "frontDesk",
  doctor: "generalMedicine",
  nurse: "medicalWard",
  lab: "laboratory",
  pharmacist: "pharmacy",
  storekeeper: "stores",
  billing: "cashDesk",
  management: "hospital",
}

export const OFF_REASONS = ["left", "leave", "misuse", "other"] as const
export const AREAS = [
  "signin",
  "front",
  "care",
  "diag",
  "pharm",
  "stores",
  "finance",
  "admin",
  "other",
] as const

export type Extra =
  "labSenior" | "radiologist" | "till" | StoreExtra | EquipmentExtra
export type Session = { id: string; device: string; since: string }
export type Link = { token: string; until: string }

export type UserRow = {
  id: string
  email: string
  name: string
  role: string
  doctorId?: number
  label?: string
  phone?: string
  worksIn: string
  extras: Extra[]
  till?: string
  status: "active" | "invited" | "off"
  lockedAt?: string
  wrongTries: number
  passwordSetAt?: string
  createdAt: string
  createdBy?: string
  off?: { reason: string; note?: string; at: string; by: string }
  lastSignIn?: { at: string; device: string }
  hasPassword: boolean
  linkUntil?: string
  sessionCount: number
}

export type Doctor = { id: number; name: string; rank: string }

export type UsersData = {
  users: UserRow[]
  figures: {
    active: number
    roles: number
    signedToday: number
    last?: { name: string; at: string }
    locked: { name: string; at: string; tries: number }[]
    invited: { name: string; until?: string }[]
  }
  doctors: Doctor[]
}

export type Change = { field: string; before: string; after: string }

export type AuditLine = {
  id: string
  at: string
  by?: string
  byName: string
  byRole?: string
  action: string
  params?: Record<string, string | number>
  record?: string
  href?: string
  area: string
  from: string
  refused?: boolean
  changes?: Change[]
  why?: string
  whyText?: string
}

export type UserDetail = UserRow & {
  sessions: Session[]
  doctorName?: string
  activity: AuditLine[]
}

export type Rules = {
  discountLimit: number
  idleMinutes: number
  lockAfter: number
  minPassword: number
  linkHours: number
}

export type AuditData = {
  from: string
  to: string
  total: number
  lines: AuditLine[]
  figures: {
    lines: number
    people: number
    signIns: number
    signInPeople: number
    signInPhones: number
    refused: number
    refusedPasswords: number
    refusedPages: number
    changed: number
    changedBy: string[]
  }
  people: { id: string; name: string }[]
}

export type RolesData = {
  counts: Record<string, number>
  people: { id: string; name: string; role: string; extras: Extra[] }[]
}

// ── Queries ─────────────────────────────────────────────────────────────────

export const useUsers = () =>
  useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => api<UsersData>("admin/users"),
  })

export const useUser = (id: string) =>
  useQuery({
    queryKey: ["admin", "user", id],
    queryFn: () => api<UserDetail>(`admin/users/${id}`),
  })

export const useRoles = () =>
  useQuery({
    queryKey: ["admin", "roles"],
    queryFn: () => api<RolesData>("admin/roles"),
  })

export const useRules = () =>
  useQuery({
    queryKey: ["admin", "rules"],
    queryFn: () => api<Rules>("admin/rules"),
  })

export type AuditQuery = {
  period: "today" | "week" | "month" | "range"
  from?: string
  to?: string
  user?: string
  area?: string
  q?: string
  refused?: boolean
  limit: number
}

export function auditPath(q: AuditQuery) {
  const p = new URLSearchParams({ period: q.period, limit: String(q.limit) })
  if (q.period === "range") {
    if (q.from) p.set("from", q.from)
    if (q.to) p.set("to", q.to)
  }
  if (q.user) p.set("user", q.user)
  if (q.area) p.set("area", q.area)
  if (q.q?.trim()) p.set("q", q.q.trim())
  if (q.refused) p.set("refused", "1")
  return `admin/audit?${p}`
}

export const useAudit = (q: AuditQuery) =>
  useQuery({
    queryKey: ["admin", "audit", q],
    queryFn: () => api<AuditData>(auditPath(q)),
    placeholderData: (previous) => previous,
  })

/** After any change: users, the audit trail, rules and the shared settings. */
export function refreshAdmin(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ["admin"] })
  void queryClient.invalidateQueries({ queryKey: ["settings"] })
}

/** Makes a new password link for `user`; LinkDialog shows it. */
export const sendLink = (user: { id: string }) =>
  api<{ user: UserRow; link: Link }>(`admin/users/${user.id}/link`, {})

/** "Till 2": the first till nobody active holds. */
export function freeTill(users: UserRow[]) {
  const used = new Set(
    users.filter((u) => u.status !== "off").map((u) => u.till)
  )
  for (let n = 1; ; n++) if (!used.has(`Till ${n}`)) return `Till ${n}`
}

// ── Words ───────────────────────────────────────────────────────────────────

/** "System administrator", from the backend's role name. */
export const roleText = (t: T, role?: string) =>
  t(`role.${role ? (fromBackendRole(role) ?? "none") : "none"}`)

/** "Dr Grace Mukamana" for a doctor, the name alone for everyone else. */
export const shownName = (t: T, u: { name: string; role?: string }) =>
  u.role === "doctor" ? t("admin.drName", { name: u.name }) : u.name

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()

const KIGALI = "Africa/Kigali"
const dayKey = (d: Date) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: KIGALI }).format(d)

export const timeOf = (iso: string, lang: string) =>
  new Intl.DateTimeFormat(lang, {
    timeZone: KIGALI,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso))

/** "Mon 14 Dec", in the reader's language. */
export const shortDay = (iso: string, lang: string) =>
  new Intl.DateTimeFormat(lang, {
    timeZone: KIGALI,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(iso))

/** "Today 07:58", "Yesterday 17:20", "Mon 14 Dec 14:20". */
export function whenText(t: T, lang: string, iso: string) {
  const d = new Date(iso)
  const key = dayKey(d)
  const time = timeOf(iso, lang)
  if (key === dayKey(new Date())) return t("admin.todayAt", { time })
  if (key === dayKey(new Date(Date.now() - 86_400_000)))
    return t("admin.yesterdayAt", { time })
  return `${shortDay(iso, lang)} ${time}`
}

/** "Saturday 19 December 11:40". */
export const longWhen = (iso: string, lang: string) =>
  new Intl.DateTimeFormat(lang, {
    timeZone: KIGALI,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso))

/** The extra rights a person holds, in words: "Senior: checks results". */
export function extrasText(
  t: T,
  u: Pick<UserRow, "extras" | "till" | "role" | "doctorId">
) {
  const out = u.extras
    .filter((x) => x !== "till")
    .map((x) => t(`admin.extra.${x}`))
  if (u.till) out.push(u.till)
  if (u.role === "doctor" && u.doctorId) out.push(t("admin.onRoster"))
  return out.join(" · ")
}

export const linkUrl = (token: string) =>
  `${window.location.origin}/set-password/${token}`

/** A line of the audit trail, said in words. */
export function actionText(t: T, line: AuditLine) {
  const p = { ...(line.params ?? {}) } as Record<string, string | number>
  if (typeof p.amount === "number") p.amount = `CDF ${money(p.amount)}`
  if (typeof p.method === "string") p.method = t(`bill.method.${p.method}`)
  if (line.action === "signInRefused" && line.why)
    return t(`audit.refusedSignIn.${line.why}`)
  return t(`audit.act.${line.action}`, {
    ...p,
    defaultValue: t("audit.act.other", { what: line.action }),
  })
}

/** One changed value, in words: roles and places translated, rules with
 *  their unit. */
export function changeValue(t: T, field: string, value: string) {
  if (!value) return "—"
  if (field === "role") return roleText(t, value)
  if (field === "worksIn") return t(`admin.place.${value}`)
  if (field === "status") return t(`admin.status.${value}`)
  if (field === "extras")
    return value
      .split(",")
      .map((x) => t(`admin.extra.${x}`))
      .join(", ")
  if (field === "discountLimit") return `CDF ${money(Number(value))}`
  if (field in RULE_UNITS)
    return t(`admin.unit.${RULE_UNITS[field]}`, { count: Number(value) })
  return value
}

const RULE_UNITS: Record<string, string> = {
  idleMinutes: "minutes",
  lockAfter: "tries",
  minPassword: "characters",
  linkHours: "hours",
}

/** Prints a password link to hand over. */
export function printLink(t: T, lang: string, name: string, link: Link) {
  const w = window.open("", "_blank", "width=480,height=640")
  if (!w) return
  const esc = (s: string) =>
    s.replace(
      /[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!
    )
  w.document.write(
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(
      t("admin.link.printTitle", { name })
    )}</title><style>body{font-family:system-ui,sans-serif;padding:32px;color:#1e241c}h1{font-size:20px;margin:0 0 4px}p{font-size:14px;line-height:1.5}code{display:block;font-size:16px;padding:12px;border:1px solid #999;border-radius:8px;margin:16px 0;word-break:break-all}</style></head><body><h1>HMS</h1><p>${esc(
      t("admin.link.printHello", { name })
    )}</p><code>${esc(linkUrl(link.token))}</code><p>${esc(
      t("admin.link.printUntil", { when: longWhen(link.until, lang) })
    )}</p><p>${esc(t("admin.link.printNever"))}</p></body></html>`
  )
  w.document.close()
  w.focus()
  w.print()
}
