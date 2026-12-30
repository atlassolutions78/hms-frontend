/**
 * The fake backend's administration: staff accounts, the rules every
 * account follows, and the audit trail. Like mock-billing, it keeps its
 * records in the same in-browser database (src/lib/mock-api.ts).
 *
 * Passwords: the sample accounts take any password of 8+ characters, as
 * before. An account whose owner chose a password through a one-time link
 * keeps only its SHA-256 hash.
 */
import {
  EQUIPMENT_EXTRA,
  STORE_EXTRA,
  equipmentOf,
  storesOf,
  type EquipmentExtra,
  type StoreExtra,
} from "./stores"
import type { Db, Staff } from "@/lib/mock-api"

export type AccountStatus = "active" | "invited" | "off"
export type Extra =
  "labSenior" | "radiologist" | "till" | StoreExtra | EquipmentExtra

export type Session = { id: string; device: string; since: string }

export type Account = Staff & {
  phone?: string
  worksIn: string
  extras: Extra[]
  till?: string
  status: AccountStatus
  lockedAt?: string
  wrongTries: number
  /** Unset: a sample account, any 8+ characters sign in. */
  passwordHash?: string
  passwordSetAt?: string
  createdAt: string
  createdBy?: string
  off?: { reason: string; note?: string; at: string; by: string }
  link?: { token: string; until: string }
  sessions: Session[]
  lastSignIn?: { at: string; device: string }
}

export type Change = { field: string; before: string; after: string }

export type AuditLine = {
  id: string
  at: string
  by?: string
  byName: string
  byRole?: string
  /** A key under audit.act.* */
  action: string
  params?: Record<string, string | number>
  record?: string
  href?: string
  area: string
  from: string
  refused?: boolean
  changes?: Change[]
  /** A key under audit.why.*, or free text the person typed. */
  why?: string
  whyText?: string
}

export type Rules = {
  discountLimit: number
  idleMinutes: number
  lockAfter: number
  minPassword: number
  linkHours: number
}

export type AdminData = {
  users: Account[]
  audit: AuditLine[]
  rules: Rules
  /** The session this browser holds, among the signed-in user's. */
  sessionId: string | null
}

export const DEFAULT_RULES: Rules = {
  discountLimit: 10000,
  idleMinutes: 30,
  lockAfter: 5,
  minPassword: 12,
  linkHours: 24,
}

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
]

const ROLES = [
  "administrator",
  "receptionist",
  "doctor",
  "nurse",
  "lab",
  "pharmacist",
  "storekeeper",
  "billing",
  "management",
]
const OFF_REASONS = ["left", "leave", "misuse", "other"]
const ADMIN = ["administrator"]

export type AdminCtx = {
  fail: (status: number, message: string) => never
  newId: () => string
  kigaliDay: (iso: string) => string
  persist: () => void
  /** Doctors on the roster who can be linked to an account. */
  doctors: () => { id: number; name: string; rank: string }[]
  doctorName: (id?: number) => string | undefined
}

// ── Helpers ─────────────────────────────────────────────────────────────────

/** "Chrome on macOS", from this browser. */
export function deviceName() {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser"
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : ""
  return os ? `${browser} on ${os}` : browser
}

async function sha256(text: string) {
  const bytes = new TextEncoder().encode(text)
  const hash = await crypto.subtle.digest("SHA-256", bytes)
  return [...new Uint8Array(hash)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
}

/** A readable one-time code: 4-4-4 letters and digits, no look-alikes. */
function linkToken() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  const pick = crypto.getRandomValues(new Uint8Array(12))
  const chars = [...pick].map((n) => abc[n % abc.length])
  return [0, 4, 8].map((i) => chars.slice(i, i + 4).join("")).join("-")
}

const minutesAgo = (n: number) =>
  new Date(Date.now() - n * 60_000).toISOString()
const hoursFrom = (iso: string, h: number) =>
  new Date(new Date(iso).getTime() + h * 3_600_000).toISOString()

/** A past day at a Kigali time, for the sample data. */
function dayAt(kigaliDay: (iso: string) => string, days: number, time: string) {
  const day = kigaliDay(new Date(Date.now() - days * 86_400_000).toISOString())
  return new Date(`${day}T${time}:00+02:00`).toISOString()
}

function areaOf(action: string) {
  const head = action.split(".")[0]
  if (
    [
      "signIn",
      "signOut",
      "wrongPassword",
      "locked",
      "signInRefused",
      "actAs",
      "actAsEnd",
    ].includes(head)
  )
    return "signin"
  if (["user", "rules", "schedule"].includes(head)) return "admin"
  if (["patient", "record", "appointment", "queue"].includes(head))
    return "front"
  if (["visit", "stay", "ward", "bed"].includes(head)) return "care"
  if (["order", "lab"].includes(head)) return "diag"
  if (["supply", "storeDelivery", "equip"].includes(head)) return "stores"
  if (["med", "rx", "delivery"].includes(head)) return "pharm"
  if (["bill", "pay", "till", "claim", "price"].includes(head)) return "finance"
  return "other"
}

function pageArea(page: string) {
  const head = page.split("/")[1] ?? ""
  if (["patients", "appointments", "queue"].includes(head)) return "front"
  if (["opd", "ipd", "triage"].includes(head)) return "care"
  if (["laboratory", "radiology"].includes(head)) return "diag"
  if (head === "pharmacy") return "pharm"
  if (head === "stores" || head === "equipment") return "stores"
  if (["billing", "reports"].includes(head)) return "finance"
  if (head === "admin") return "admin"
  return "other"
}

export function log(
  db: Db,
  who: Account | undefined,
  line: Omit<AuditLine, "id" | "at" | "byName" | "area" | "from"> & {
    at?: string
    from?: string
    area?: string
    byName?: string
  }
) {
  db.audit.push({
    id: crypto.randomUUID(),
    at: line.at ?? new Date().toISOString(),
    by: who?.id,
    byName: line.byName ?? who?.name ?? "",
    byRole: who?.role,
    area: line.area ?? areaOf(line.action),
    from: line.from ?? deviceName(),
    ...line,
  })
}

/** The signed-in account, or 401; 403 (written to the audit trail) when its
 *  role isn't one of `roles`. */
export function currentUser(db: Db, ctx: AdminCtx, roles?: string[]) {
  const real = realUser(db, ctx)
  // An administrator acting as someone is them, for every request.
  const acting = db.actingAsId
    ? db.users.find(
        (u) => u.id === db.actingAsId && u.status === "active" && !u.lockedAt
      )
    : undefined
  if (db.actingAsId && !acting) db.actingAsId = null
  const user = acting ?? real
  if (roles && !roles.includes(user!.role)) {
    log(db, user, { action: "refusedAction", refused: true })
    ctx.persist()
    ctx.fail(403, "Forbidden resource")
  }
  return user!
}

/** The account actually signed in on this device, or 401. */
function realUser(db: Db, ctx: AdminCtx) {
  const user = db.users.find((u) => u.id === db.sessionUserId)
  const live =
    user &&
    user.status === "active" &&
    !user.lockedAt &&
    user.sessions.some((s) => s.id === db.sessionId)
  if (!live) ctx.fail(401, "Sign in to continue.")
  return user!
}

function publicUser(u: Account) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    doctorId: u.doctorId,
    label: u.label,
    stores: storesOf(u),
    equipment: equipmentOf(u),
    worksIn: u.worksIn,
  }
}

function labelFor(role: string, extras: Extra[]) {
  if (role !== "lab") return undefined
  if (extras.includes("labSenior")) return "role.labSenior"
  if (extras.includes("radiologist")) return "role.radiologist"
  return undefined
}

function userRow(u: Account) {
  const { passwordHash, link, sessions, ...rest } = u
  return {
    ...rest,
    hasPassword: !!passwordHash || !!u.passwordSetAt,
    linkUntil: link?.until,
    sessionCount: sessions.length,
  }
}

function userDetail(db: Db, ctx: AdminCtx, u: Account) {
  return {
    ...userRow(u),
    sessions: [...u.sessions].sort((a, b) => b.since.localeCompare(a.since)),
    doctorName: ctx.doctorName(u.doctorId),
    activity: db.audit
      .filter((l) => l.by === u.id)
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 12),
  }
}

function newLink(db: Db, u: Account) {
  const at = new Date().toISOString()
  u.link = { token: linkToken(), until: hoursFrom(at, db.rules.linkHours) }
  return u.link
}

// ── The sample accounts ─────────────────────────────────────────────────────

const PHONES: Record<string, string> = {
  u1: "+243812100201",
  u2: "+243812100202",
  u3: "+243812123456",
  u4: "+243812100204",
  u5: "+243812100205",
  u6: "+243812100206",
  u7: "+243812100207",
  u8: "+243812100208",
  u9: "+243812100209",
  u10: "+243812100210",
  u15: "+243812100215",
  u16: "+243812100216",
  u17: "+243812100217",
  u18: "+243812100218",
}
const WHERE: Record<string, string> = {
  u1: "hospital",
  u2: "frontDesk",
  u3: "paediatrics",
  u4: "medicalWard",
  u5: "laboratory",
  u6: "pharmacy",
  u7: "cashDesk",
  u8: "hospital",
  u9: "laboratory",
  u10: "radiology",
  u15: "stores",
  u16: "stores",
  u17: "stores",
  u18: "stores",
}
const SEEN: Record<string, [number, string] | number> = {
  // minutes ago (today), or [days ago, time]
  u1: 95,
  u2: 108,
  u3: 82,
  u4: 122,
  u5: 97,
  u6: 92,
  u7: 87,
  u8: [4, "14:20"],
  u9: [1, "17:20"],
  u10: 40,
  u15: 64,
  u16: [1, "15:05"],
  u17: 51,
  u18: [2, "10:30"],
}
const PLACES: Record<string, string> = {
  u1: "Admin office PC",
  u2: "Reception PC 1",
  u3: "Consult room 2",
  u4: "Medical ward station",
  u5: "Lab bench PC",
  u6: "Pharmacy counter",
  u7: "Cash desk PC",
  u8: "Office laptop",
  u9: "Lab office",
  u10: "X-ray room",
  u15: "Central store PC",
  u16: "Office store PC",
  u17: "Biomedical workshop",
  u18: "Logistics office",
}

export function adminSeed(
  db: Db,
  staff: Staff[],
  ctx: Pick<AdminCtx, "kigaliDay">
): void {
  const day = (d: number, t: string) => dayAt(ctx.kigaliDay, d, t)
  const users: Account[] = staff.map((s) => {
    const seen = SEEN[s.id]
    const at = typeof seen === "number" ? minutesAgo(seen) : day(...seen)
    const today = typeof seen === "number"
    const sessions: Session[] = today
      ? [{ id: `seed-${s.id}`, device: PLACES[s.id], since: at }]
      : []
    if (s.id === "u3")
      sessions.push({
        id: "seed-u3-phone",
        device: "Chrome on Android",
        since: day(1, "19:40"),
      })
    return {
      ...s,
      phone: PHONES[s.id],
      worksIn: WHERE[s.id] ?? "hospital",
      extras:
        s.id === "u9"
          ? ["labSenior"]
          : s.id === "u10"
            ? ["radiologist"]
            : s.id === "u7"
              ? ["till"]
              : s.id === "u15"
                ? ["storeConsumables", "storeHygiene"]
                : s.id === "u16"
                  ? ["storeOffice"]
                  : s.id === "u17"
                    ? ["equipMedical", "equipMachines"]
                    : s.id === "u18"
                      ? [
                          "equipFurniture",
                          "equipPower",
                          "equipIt",
                          "equipTransport",
                        ]
                      : [],
      till: s.id === "u7" ? "Till 1" : undefined,
      status: "active",
      wrongTries: 0,
      passwordSetAt: day(36, "09:10"),
      createdAt: day(137, "10:00"),
      createdBy: "Alice Mukamana",
      sessions,
      lastSignIn: { at, device: PLACES[s.id] },
    }
  })
  users.push(
    {
      id: "u11",
      email: "p.habyarimana@hms.test",
      name: "Patrick Habyarimana",
      role: "doctor",
      doctorId: 119,
      phone: "+243812100211",
      worksIn: "surgery",
      extras: [],
      status: "active",
      wrongTries: 0,
      passwordSetAt: day(20, "08:00"),
      createdAt: day(60, "10:00"),
      createdBy: "Alice Mukamana",
      sessions: [
        { id: "seed-u11", device: "Theatre office", since: minutesAgo(70) },
      ],
      lastSignIn: { at: minutesAgo(70), device: "Theatre office" },
    },
    {
      id: "u12",
      email: "o.nsengimana@hms.test",
      name: "Olivier Nsengimana",
      role: "nurse",
      phone: "+243812100212",
      worksIn: "surgicalWard",
      extras: [],
      status: "active",
      lockedAt: minutesAgo(179),
      wrongTries: 5,
      passwordSetAt: day(50, "07:00"),
      createdAt: day(90, "10:00"),
      createdBy: "Alice Mukamana",
      sessions: [],
      lastSignIn: { at: day(2, "19:02"), device: "Surgical ward station" },
    },
    {
      id: "u13",
      email: "a.mutoni@hms.test",
      name: "Ange Mutoni",
      role: "receptionist",
      phone: "+243812555210",
      worksIn: "frontDesk",
      extras: [],
      status: "invited",
      wrongTries: 0,
      createdAt: day(2, "11:40"),
      createdBy: "Alice Mukamana",
      link: { token: "7KQ2-M9XD-4FTA", until: hoursFrom(minutesAgo(60), 6) },
      sessions: [],
    },
    {
      id: "u14",
      email: "f.gasana@hms.test",
      name: "Fabrice Gasana",
      role: "pharmacist",
      phone: "+243812100214",
      worksIn: "pharmacy",
      extras: [],
      status: "off",
      wrongTries: 0,
      passwordSetAt: day(200, "08:00"),
      createdAt: day(300, "10:00"),
      createdBy: "Alice Mukamana",
      off: {
        reason: "left",
        note: "Last day was Friday 27 November.",
        at: day(18, "09:00"),
        by: "Alice Mukamana",
      },
      sessions: [],
      lastSignIn: { at: day(21, "16:44"), device: "Pharmacy counter" },
    }
  )
  db.users = users
  db.rules = { ...DEFAULT_RULES }
  db.sessionId = null
  db.audit = []

  const by = (id: string) => users.find((u) => u.id === id)!
  const add = (
    id: string,
    at: string,
    action: string,
    rest: Partial<AuditLine> = {}
  ) =>
    log(db, by(id), {
      at,
      action,
      from: rest.from ?? PLACES[id] ?? "Ward station",
      ...rest,
    })
  // Earlier days.
  for (const d of [3, 2, 1]) {
    for (const id of ["u1", "u2", "u3", "u4", "u5", "u6", "u7"])
      add(
        id,
        day(
          d,
          `0${7 + (Number(id.slice(1)) % 3)}:${10 + Number(id.slice(1)) * 4}`
        ),
        "signIn"
      )
    add("u3", day(d, "10:15"), "visit.done", {
      record: "IM-00" + (d + 4),
      href: "/opd",
    })
    add("u7", day(d, "11:30"), "pay.taken", {
      params: { amount: 2700 + d * 600, method: "cash" },
      record: `R-09${10 + d}`,
    })
    add("u6", day(d, "12:05"), "rx.done", { record: `IM-00${d + 4}` })
  }
  add("u1", day(18, "09:00"), "user.off", {
    record: "Fabrice Gasana",
    href: "/admin/users/u14",
    changes: [{ field: "status", before: "active", after: "off" }],
    whyText: "Last day was Friday 27 November.",
  })
  add("u12", day(2, "19:02"), "signIn", { from: "Surgical ward station" })
  add("u1", day(2, "11:40"), "user.added", {
    record: "Ange Mutoni",
    href: "/admin/users/u13",
  })
  add("u9", day(1, "17:20"), "signIn")
  add("u9", day(1, "17:31"), "lab.check", { record: "S-2026-0412" })
  add("u3", day(1, "19:40"), "signIn", { from: "Chrome on Android" })
  add("u3", day(1, "17:02"), "stay.discharge", {
    record: "HMS-000005",
    href: "/patients",
  })
  // Today.
  for (let i = 0; i < 5; i++)
    add("u12", minutesAgo(187 - i * 2), i === 4 ? "locked" : "wrongPassword", {
      from: "Surgical ward station",
      refused: true,
      params: { n: i + 1 },
    })
  for (const id of ["u4", "u2", "u5", "u1", "u6", "u7", "u3", "u11", "u10"])
    add(id, by(id).lastSignIn!.at, "signIn", {
      from: id === "u11" ? "Theatre office" : PLACES[id],
    })
  add("u3", minutesAgo(80), "queue.call", { record: "IM-001" })
  add("u1", minutesAgo(66), "user.changed", {
    record: "Patrick Habyarimana",
    href: "/admin/users/u11",
    changes: [
      { field: "worksIn", before: "generalMedicine", after: "surgery" },
    ],
  })
  add("u3", minutesAgo(60), "record.opened", {
    record: "HMS-000008",
    href: "/patients",
  })
  add("u6", minutesAgo(52), "supply.adjust", {
    record: "Amoxicillin 500 mg",
    changes: [{ field: "stock", before: "240", after: "228" }],
    whyText: "Counted, 12 short.",
  })
  add("u3", minutesAgo(45), "order.placed", { record: "IM-004" })
  add("u3", minutesAgo(28), "rx.written", { record: "IM-002" })
  add("u2", minutesAgo(22), "refusedPage", {
    params: { page: "/billing/payments" },
    record: "/billing/payments",
    area: "finance",
    refused: true,
  })
  add("u3", minutesAgo(12), "visit.done", { record: "IM-002", href: "/opd" })
  add("u7", minutesAgo(6), "pay.taken", {
    params: { amount: 2400, method: "cash" },
    record: "R-0941",
  })
}

// ── Writes made anywhere in HMS, in plain words ─────────────────────────────

/** What a successful write was, for the audit trail; undefined for the ones
 *  logged where they happen (sign-in, administration). */
export function describeWrite(
  db: Db,
  parts: string[],
  method: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- request bodies are read per route
  input: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- results differ per route
  result: any
): Omit<AuditLine, "id" | "at" | "byName" | "area" | "from"> | undefined {
  const [head, id, sub, subId, sub2] = parts
  const patientNo = (pid?: string) => {
    const p = db.patients.find((x) => x.id === pid)
    return p ? `HMS-${String(p.number).padStart(6, "0")}` : undefined
  }
  if (["session", "admin", "audit", "password-links"].includes(head))
    return undefined
  if (head === "patients") {
    const pid = sub === "merge" ? result?.id : (id ?? result?.id)
    const action =
      sub === "merge"
        ? "patient.merged"
        : method === "POST"
          ? "patient.registered"
          : method === "DELETE"
            ? "patient.deleted"
            : "patient.changed"
    return { action, record: patientNo(pid), href: `/patients/${pid}` }
  }
  if (head === "doctors" && sub === "schedule")
    return { action: "schedule.changed", record: result?.name }
  if (head === "appointments")
    return {
      action:
        method === "POST"
          ? "appointment.booked"
          : input?.status === "cancelled"
            ? "appointment.cancelled"
            : "appointment.changed",
      record: patientNo(result?.patientId ?? input?.patientId),
      href: "/appointments",
    }
  if (head === "queue") {
    const e = db.encounters.find((x) => x.id === (id ?? result?.id))
    return {
      action: sub ? `queue.${sub}` : "queue.added",
      record: e
        ? `${e.ticket ?? ""} ${patientNo(e.patientId) ?? ""}`.trim()
        : undefined,
      href: "/queue",
    }
  }
  if (head === "visits") {
    const e = db.encounters.find((x) => x.id === id)
    return {
      action:
        input?.status === "done" || input?.finish
          ? "visit.done"
          : "visit.saved",
      record: patientNo(e?.patientId),
      href: id ? `/opd/visits/${id}` : "/opd",
    }
  }
  if (head === "wards")
    return {
      action: subId ? `bed.${sub2 ?? "changed"}` : "ward.changed",
      record: db.wards.find((w) => w.id === id)?.name,
      href: "/ipd/wards",
    }
  if (head === "orders")
    return {
      action: sub === "seen" ? "order.seen" : "order.placed",
      record: patientNo(input?.patientId ?? result?.patientId),
    }
  if (head === "lab" || head === "radiology") {
    const o = db.orders.find((x) => x.id === id)
    return {
      action: `lab.${sub ?? "changed"}`,
      record: patientNo(o?.patientId),
      href: head === "lab" ? `/laboratory/${id}` : "/imaging",
    }
  }
  if (head === "admissions") {
    const a = db.admissions.find((x) => x.id === (id ?? result?.id))
    return {
      action: sub ? `stay.${sub}` : "stay.admitted",
      record: patientNo(a?.patientId ?? input?.patientId),
      href: a ? `/ipd/stays/${a.id}` : "/ipd/admissions",
    }
  }
  if (head === "medicines")
    return {
      action: method === "POST" ? "med.added" : "med.changed",
      record: result?.name ?? db.medicines.find((m) => m.id === id)?.name,
      href: "/pharmacy/stock",
    }
  if (head === "deliveries")
    return input?.kind === "supply"
      ? {
          action: "storeDelivery.in",
          href: input?.store ? `/stores/${input.store}` : "/stores",
        }
      : { action: "delivery.in", href: "/pharmacy/stock" }
  if (head === "prescriptions") {
    const rx = db.rxs.find((x) => x.id === id)
    return {
      action: "rx.changed",
      record: patientNo(rx?.patientId),
      href: id ? `/pharmacy/dispensing/${id}` : undefined,
    }
  }
  if (head === "supplies")
    return {
      action: sub === "adjust" ? "supply.adjust" : "supply.added",
      record: db.supplies.find((s) => s.id === id)?.name ?? result?.name,
      href: `/stores/${db.supplies.find((s) => s.id === id)?.store ?? result?.store ?? ""}`,
      whyText: input?.reason,
    }
  if (head === "equipment") {
    const item = db.equipment.find((e) => e.id === id) ?? result
    return {
      action: id ? "equip.changed" : "equip.added",
      record: item ? `${item.code} · ${item.name}` : undefined,
      href: item?.group ? `/equipment/${item.group}` : "/equipment",
    }
  }
  if (head === "supply-requests") {
    const store =
      db.supplyRequests.find((r) => r.id === id)?.store ?? result?.store
    return {
      action: "supply.request",
      href: store ? `/stores/${store}` : "/stores",
    }
  }
  if (head === "billing") {
    const bill = db.bills.find((b) => b.id === sub)
    const billRec = bill?.number
    const billHref = bill ? `/billing/bills/${bill.id}` : undefined
    if (id === "bills") {
      if (subId === "payments")
        return {
          action: "pay.taken",
          params: {
            amount: Number(input?.amount) || 0,
            method: String(input?.method ?? "cash"),
          },
          record: result?.payment?.receipt ?? billRec,
          href: billHref,
        }
      if (subId === "discounts")
        return {
          action: sub2
            ? `bill.discount${parts[5] === "approve" ? "Approved" : "Refused"}`
            : "bill.discountAsked",
          params: input?.amount ? { amount: Number(input.amount) } : undefined,
          record: billRec,
          href: billHref,
        }
      if (subId === "charges")
        return {
          action: sub2 ? "bill.chargeRemoved" : "bill.chargeAdded",
          record: billRec,
          href: billHref,
        }
      return { action: "bill.payerChanged", record: billRec, href: billHref }
    }
    if (id === "till")
      return { action: "till.closed", href: "/billing/payments" }
    if (id === "payments") {
      const p = db.payments.find((x) => x.id === sub)
      return {
        action: "pay.cancelled",
        record: p?.receipt,
        href: "/billing/payments",
        whyText: input?.reason,
      }
    }
    if (id === "claims")
      return {
        action:
          subId === "send" || sub2 === "send" ? "claim.sent" : "claim.paid",
        record: `${sub} ${subId}`,
      }
    if (id === "prices")
      return { action: "price.changed", href: "/billing/prices" }
  }
  return { action: "other", params: { what: parts.join("/") } }
}

// ── Requests ────────────────────────────────────────────────────────────────

type Req = {
  parts: string[]
  method: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- request bodies are read per route
  input: any
  params: URLSearchParams
}
type Result = { handled: false } | { handled: true; value: unknown }

export async function adminApi(
  db: Db,
  ctx: AdminCtx,
  req: Req
): Promise<Result> {
  const { parts, method, input, params } = req
  const route = parts.join("/")
  const ok = (value: unknown) => {
    ctx.persist()
    return { handled: true as const, value }
  }
  const now = new Date().toISOString()
  const fail = ctx.fail

  // ── Signing in and out ──
  if (route === "session" && method === "POST") {
    const email = String(input.email ?? "")
      .trim()
      .toLowerCase()
    const password = String(input.password ?? "")
    const user = db.users.find((u) => u.email === email)
    if (!user) {
      log(db, undefined, {
        action: "signInRefused",
        byName: email || "—",
        refused: true,
        why: "unknownEmail",
      })
      ctx.persist()
      fail(401, "Invalid email or password.")
    }
    const u = user!
    if (u.status === "off") {
      log(db, u, { action: "signInRefused", refused: true, why: "off" })
      ctx.persist()
      fail(401, "This account is switched off. Ask an administrator.")
    }
    if (u.status === "invited") {
      log(db, u, { action: "signInRefused", refused: true, why: "invited" })
      ctx.persist()
      fail(401, "Choose your password first, with the link you were given.")
    }
    if (u.lockedAt) {
      log(db, u, { action: "signInRefused", refused: true, why: "locked" })
      ctx.persist()
      fail(
        401,
        "This account is locked after too many wrong passwords. Ask an administrator to unlock it."
      )
    }
    const right = u.passwordHash
      ? (await sha256(password)) === u.passwordHash
      : password.length >= 8
    if (!right) {
      u.wrongTries += 1
      const lockNow = u.wrongTries >= db.rules.lockAfter
      log(db, u, {
        action: lockNow ? "locked" : "wrongPassword",
        refused: true,
        params: { n: u.wrongTries },
      })
      if (lockNow) {
        u.lockedAt = now
        u.sessions = []
      }
      ctx.persist()
      fail(
        401,
        lockNow
          ? "This account is now locked after too many wrong passwords. Ask an administrator to unlock it."
          : "Invalid email or password."
      )
    }
    const device = deviceName()
    u.wrongTries = 0
    u.sessions = u.sessions.filter((s) => s.device !== device)
    const session = { id: ctx.newId(), device, since: now }
    u.sessions.push(session)
    u.lastSignIn = { at: now, device }
    db.sessionUserId = u.id
    db.sessionId = session.id
    db.actingAsId = null
    log(db, u, { action: "signIn" })
    return ok({ ...publicUser(u), canActAs: u.role === "administrator" })
  }
  if (route === "session" && method === "GET") {
    const real = realUser(db, ctx)
    const user = currentUser(db, ctx)
    return ok({
      ...publicUser(user),
      realUser:
        user.id === real.id ? undefined : { id: real.id, name: real.name },
      canActAs: real.role === "administrator",
    })
  }
  // Acting as someone: an administrator sees and uses the app as another
  // account, and comes back to their own when done.
  if (route === "session/people" && method === "GET") {
    const real = realUser(db, ctx)
    if (real.role !== "administrator") fail(403, "Forbidden resource")
    return ok(
      db.users
        .filter((u) => u.id !== real.id && u.status === "active" && !u.lockedAt)
        .map(publicUser)
    )
  }
  if (route === "session/act-as" && method === "POST") {
    const real = realUser(db, ctx)
    if (real.role !== "administrator") fail(403, "Forbidden resource")
    const target =
      db.users.find((u) => u.id === input.userId) ??
      fail(404, "This account doesn't exist.")
    if (target.id === real.id) db.actingAsId = null
    else {
      if (target.status !== "active" || target.lockedAt)
        fail(400, "This account can't be used right now.")
      db.actingAsId = target.id
      log(db, real, { action: "actAs", params: { name: target.name } })
    }
    return ok(publicUser(target))
  }
  if (route === "session/act-as" && method === "DELETE") {
    const real = realUser(db, ctx)
    const was = db.users.find((u) => u.id === db.actingAsId)
    db.actingAsId = null
    if (was) log(db, real, { action: "actAsEnd", params: { name: was.name } })
    return ok(publicUser(real))
  }
  if (route === "session/logout") {
    const u = db.users.find((x) => x.id === db.sessionUserId)
    if (u) {
      u.sessions = u.sessions.filter((s) => s.id !== db.sessionId)
      log(db, u, { action: "signOut" })
    }
    db.sessionUserId = null
    db.sessionId = null
    db.actingAsId = null
    return ok(undefined)
  }

  // ── What every signed-in screen needs to know ──
  if (route === "settings" && method === "GET") {
    currentUser(db, ctx)
    return ok({
      discountLimit: db.rules.discountLimit,
      idleMinutes: db.rules.idleMinutes,
    })
  }

  // ── A page the role doesn't open (the screen asks to write it down) ──
  if (route === "audit/refused" && method === "POST") {
    const u = currentUser(db, ctx)
    const page = String(input.page ?? "")
    const last = db.audit.at(-1)
    if (!(
      last?.by === u.id &&
      last.record === page &&
      last.action === "refusedPage"
    ))
      log(db, u, {
        action: "refusedPage",
        params: { page },
        record: page,
        area: pageArea(page),
        refused: true,
      })
    return ok(undefined)
  }

  // ── Choosing a password with a one-time link (no sign-in) ──
  if (parts[0] === "password-links" && parts[1]) {
    const token = decodeURIComponent(parts[1]).toUpperCase()
    const u = db.users.find((x) => x.link?.token === token)
    const valid = !!u && u.status !== "off" && u.link!.until > now
    if (method === "GET")
      return ok({
        valid,
        name: valid ? u!.name : undefined,
        email: valid ? u!.email : undefined,
        minPassword: db.rules.minPassword,
      })
    if (method === "POST") {
      if (!valid)
        fail(
          410,
          "This link has run out or was replaced. Ask an administrator for a new one."
        )
      const password = String(input.password ?? "")
      if (password.length < db.rules.minPassword)
        fail(400, `Choose at least ${db.rules.minPassword} characters.`)
      if (password.length > 128) fail(400, "Choose at most 128 characters.")
      const user = u!
      user.passwordHash = await sha256(password)
      user.passwordSetAt = now
      user.link = undefined
      user.status = "active"
      user.lockedAt = undefined
      user.wrongTries = 0
      user.sessions = []
      log(db, user, { action: "user.passwordChosen", record: user.name })
      return ok({ email: user.email })
    }
  }

  if (parts[0] !== "admin") return { handled: false }
  const me = currentUser(db, ctx, ADMIN)

  // ── Users ──
  if (parts[1] === "users" && !parts[2] && method === "GET") {
    const today = ctx.kigaliDay(now)
    const active = db.users.filter((u) => u.status === "active")
    const signedToday = active
      .filter((u) => u.lastSignIn && ctx.kigaliDay(u.lastSignIn.at) === today)
      .sort((a, b) => b.lastSignIn!.at.localeCompare(a.lastSignIn!.at))
    return ok({
      users: db.users.map(userRow),
      figures: {
        active: active.length,
        roles: new Set(active.map((u) => u.role)).size,
        signedToday: signedToday.length,
        last: signedToday[0]
          ? { name: signedToday[0].name, at: signedToday[0].lastSignIn!.at }
          : undefined,
        locked: active
          .filter((u) => u.lockedAt)
          .map((u) => ({ name: u.name, at: u.lockedAt!, tries: u.wrongTries })),
        invited: db.users
          .filter((u) => u.status === "invited")
          .map((u) => ({ name: u.name, until: u.link?.until })),
      },
      doctors: ctx
        .doctors()
        .filter(
          (d) =>
            !db.users.some((u) => u.doctorId === d.id && u.status !== "off")
        ),
    })
  }

  const clean = (body: typeof input, existing?: Account) => {
    const name = String(body.name ?? existing?.name ?? "")
      .trim()
      .replace(/^dr\.?\s+/i, "")
    const email = String(body.email ?? existing?.email ?? "")
      .trim()
      .toLowerCase()
    const role = String(body.role ?? existing?.role ?? "")
    const worksIn = String(body.worksIn ?? existing?.worksIn ?? "")
    const phone =
      body.phone === undefined
        ? existing?.phone
        : String(body.phone).trim() || undefined
    const extras: Extra[] = (body.extras ?? existing?.extras ?? []).filter(
      (x: string) =>
        role === "lab"
          ? x === "labSenior" || x === "radiologist"
          : role === "billing"
            ? x === "till"
            : role === "storekeeper"
              ? (
                  [
                    ...Object.values(STORE_EXTRA),
                    ...Object.values(EQUIPMENT_EXTRA),
                  ] as string[]
                ).includes(x)
              : false
    )
    const doctorId =
      role === "doctor"
        ? body.doctorId === undefined
          ? existing?.doctorId
          : body.doctorId === null || body.doctorId === ""
            ? undefined
            : Number(body.doctorId)
        : undefined
    if (name.length < 2) fail(400, "Write the person's full name.")
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      fail(400, "Write a valid email.")
    if (db.users.some((u) => u.email === email && u.id !== existing?.id))
      fail(409, "Another account already uses this email.")
    if (!ROLES.includes(role)) fail(400, "Choose a role.")
    if (!WORKS_IN.includes(worksIn)) fail(400, "Choose where they work.")
    if (role === "storekeeper" && !extras.length)
      fail(400, "Choose at least one store or equipment group they manage.")
    if (doctorId !== undefined) {
      if (!ctx.doctors().some((d) => d.id === doctorId))
        fail(400, "That doctor isn't on the roster.")
      if (
        db.users.some(
          (u) =>
            u.doctorId === doctorId &&
            u.id !== existing?.id &&
            u.status !== "off"
        )
      )
        fail(409, "Another account is already that doctor.")
    }
    const till = extras.includes("till")
      ? String(body.till ?? existing?.till ?? "").trim() || nextTill()
      : undefined
    return { name, email, role, worksIn, phone, extras, doctorId, till }
  }
  const nextTill = () => {
    const used = new Set(
      db.users.filter((u) => u.status !== "off").map((u) => u.till)
    )
    for (let n = 1; ; n++) if (!used.has(`Till ${n}`)) return `Till ${n}`
  }

  if (parts[1] === "users" && !parts[2] && method === "POST") {
    const v = clean(input)
    const u: Account = {
      id: ctx.newId(),
      ...v,
      label: labelFor(v.role, v.extras),
      status: "invited",
      wrongTries: 0,
      createdAt: now,
      createdBy: me.name,
      sessions: [],
    }
    const link = newLink(db, u)
    db.users.push(u)
    log(db, me, {
      action: "user.added",
      record: u.name,
      href: `/admin/users/${u.id}`,
    })
    return ok({ user: userRow(u), link })
  }

  if (parts[1] === "users" && parts[2]) {
    const u =
      db.users.find((x) => x.id === parts[2]) ?? fail(404, "No such user.")
    const record = { record: u.name, href: `/admin/users/${u.id}` }
    if (!parts[3] && method === "GET") return ok(userDetail(db, ctx, u))
    if (!parts[3] && method === "PATCH") {
      const v = clean(input, u)
      if (u.id === me.id && v.role !== u.role)
        fail(400, "You can't change your own role. Ask another administrator.")
      const changes: Change[] = []
      const diff = (
        field: string,
        before?: string | number,
        after?: string | number
      ) => {
        if ((before ?? "") !== (after ?? ""))
          changes.push({
            field,
            before: String(before ?? ""),
            after: String(after ?? ""),
          })
      }
      diff("name", u.name, v.name)
      diff("email", u.email, v.email)
      diff("phone", u.phone, v.phone)
      diff("role", u.role, v.role)
      diff("worksIn", u.worksIn, v.worksIn)
      diff("doctor", ctx.doctorName(u.doctorId), ctx.doctorName(v.doctorId))
      diff(
        "extras",
        [...u.extras].sort().join(","),
        [...v.extras].sort().join(",")
      )
      diff("till", u.till, v.till)
      Object.assign(u, v, { label: labelFor(v.role, v.extras) })
      if (changes.length)
        log(db, me, {
          action: changes.some((c) => c.field === "role")
            ? "user.roleChanged"
            : "user.changed",
          ...record,
          changes,
        })
      return ok(userDetail(db, ctx, u))
    }
    if (parts[3] === "unlock" && method === "POST") {
      u.lockedAt = undefined
      u.wrongTries = 0
      log(db, me, { action: "user.unlocked", ...record })
      const link = input.sendLink ? newLink(db, u) : undefined
      if (link) log(db, me, { action: "user.linkSent", ...record })
      return ok({ user: userRow(u), link })
    }
    if (parts[3] === "link" && method === "POST") {
      if (u.status === "off") fail(400, "Switch the account on first.")
      const link = newLink(db, u)
      log(db, me, { action: "user.linkSent", ...record })
      return ok({ user: userRow(u), link })
    }
    if (parts[3] === "sign-out" && method === "POST") {
      const n = u.sessions.length
      u.sessions =
        u.id === me.id ? u.sessions.filter((s) => s.id === db.sessionId) : []
      log(db, me, { action: "user.signedOut", params: { n }, ...record })
      return ok(userDetail(db, ctx, u))
    }
    if (parts[3] === "off" && method === "POST") {
      if (u.id === me.id) fail(400, "You can't switch off your own account.")
      const reason = String(input.reason ?? "")
      const note = String(input.note ?? "").trim()
      if (!OFF_REASONS.includes(reason)) fail(400, "Say why.")
      if (reason !== "left" && !note) fail(400, "Write a note.")
      u.status = "off"
      u.sessions = []
      u.link = undefined
      u.off = { reason, note: note || undefined, at: now, by: me.name }
      log(db, me, {
        action: "user.off",
        ...record,
        changes: [{ field: "status", before: "active", after: "off" }],
        why: `off.${reason}`,
        whyText: note || undefined,
      })
      return ok(userDetail(db, ctx, u))
    }
    if (parts[3] === "on" && method === "POST") {
      if (u.status !== "off") fail(400, "This account is already on.")
      u.status = u.passwordHash || u.passwordSetAt ? "active" : "invited"
      u.off = undefined
      log(db, me, {
        action: "user.on",
        ...record,
        changes: [{ field: "status", before: "off", after: u.status }],
      })
      return ok(userDetail(db, ctx, u))
    }
  }

  // ── Roles: how many people hold each ──
  if (parts[1] === "roles" && method === "GET") {
    const counts: Record<string, number> = {}
    for (const u of db.users.filter((x) => x.status === "active"))
      counts[u.role] = (counts[u.role] ?? 0) + 1
    return ok({
      counts,
      people: db.users
        .filter((u) => u.status === "active")
        .map((u) => ({
          id: u.id,
          name: u.name,
          role: u.role,
          extras: u.extras,
        })),
    })
  }

  // ── Rules ──
  if (parts[1] === "rules" && method === "GET") return ok(db.rules)
  if (parts[1] === "rules" && method === "PUT") {
    const limits: Record<keyof Rules, [number, number]> = {
      discountLimit: [0, 1_000_000],
      idleMinutes: [5, 480],
      lockAfter: [3, 20],
      minPassword: [8, 64],
      linkHours: [1, 168],
    }
    const next = { ...db.rules }
    const changes: Change[] = []
    for (const key of Object.keys(limits) as (keyof Rules)[]) {
      if (input[key] === undefined) continue
      const value = Number(input[key])
      const [lo, hi] = limits[key]
      if (!Number.isInteger(value) || value < lo || value > hi)
        fail(400, `${key}: choose a whole number from ${lo} to ${hi}.`)
      if (value !== next[key]) {
        changes.push({
          field: key,
          before: String(next[key]),
          after: String(value),
        })
        next[key] = value
      }
    }
    db.rules = next
    if (changes.length)
      log(db, me, { action: "rules.changed", changes, href: "/admin/roles" })
    return ok(db.rules)
  }

  // ── The audit trail ──
  if (parts[1] === "audit" && method === "GET") {
    const today = ctx.kigaliDay(now)
    const period = params.get("period") ?? "today"
    const from =
      period === "today"
        ? today
        : period === "week"
          ? ctx.kigaliDay(new Date(Date.now() - 6 * 86_400_000).toISOString())
          : period === "month"
            ? today.slice(0, 8) + "01"
            : (params.get("from") ?? today)
    const to = period === "range" ? (params.get("to") ?? today) : today
    const user = params.get("user")
    const area = params.get("area")
    const q = (params.get("q") ?? "").trim().toLowerCase()
    const refused = params.get("refused") === "1"
    const limit = Number(params.get("limit")) || 50
    const inPeriod = db.audit.filter((l) => {
      const d = ctx.kigaliDay(l.at)
      return d >= from && d <= to
    })
    const lines = inPeriod
      .filter(
        (l) =>
          (!user || l.by === user) &&
          (!area || l.area === area) &&
          (!refused || l.refused) &&
          (!q ||
            (l.record ?? "").toLowerCase().includes(q) ||
            l.byName.toLowerCase().includes(q))
      )
      .sort((a, b) => b.at.localeCompare(a.at))
    const signIns = inPeriod.filter((l) => l.action === "signIn")
    const wrong = inPeriod.filter((l) =>
      ["wrongPassword", "locked", "signInRefused"].includes(l.action)
    )
    const changed = inPeriod.filter(
      (l) =>
        l.area === "admin" && !l.refused && l.action !== "user.passwordChosen"
    )
    return ok({
      from,
      to,
      total: lines.length,
      lines: lines.slice(0, limit),
      figures: {
        lines: inPeriod.length,
        people: new Set(inPeriod.map((l) => l.by).filter(Boolean)).size,
        signIns: signIns.length,
        signInPeople: new Set(signIns.map((l) => l.by)).size,
        signInPhones: signIns.filter((l) => /Android|iOS/.test(l.from)).length,
        refused: inPeriod.filter((l) => l.refused).length,
        refusedPasswords: wrong.length,
        refusedPages: inPeriod.filter(
          (l) => l.action === "refusedPage" || l.action === "refusedAction"
        ).length,
        changed: changed.length,
        changedBy: [...new Set(changed.map((l) => l.byName))],
      },
      people: db.users.map((u) => ({ id: u.id, name: u.name })),
    })
  }

  return { handled: false }
}
