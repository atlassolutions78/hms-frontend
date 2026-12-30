/**
 * Billing for the fake backend (src/lib/mock-api.ts): bills, payments,
 * tills, insurer claims, the price list and the finance reports.
 *
 * A bill is not a list someone keeps up to date: its charges are worked out
 * from what happened in care. The consultation when the doctor finishes,
 * a test when the sample is taken or the scan is done, a medicine when the
 * pharmacy hands it over or sends it to the ward, each night in a bed. The
 * cashier only adds what the system can't see (a dressing, a certificate)
 * and discounts. Prices are looked up as they were when the charge
 * happened, so a new price doesn't change a bill that is already open.
 */
import type { Patient } from "@/lib/hms-api"
import { imagingExam, labTest } from "@/lib/tests"
import {
  INSURERS,
  PRICES_SINCE,
  SERVICES,
  basePrice,
  priceKeys,
  splitKey,
} from "@/lib/prices"
import type { Db, Staff } from "@/lib/mock-api"

// ── Records ─────────────────────────────────────────────────────────────────

export type Charge = {
  group: "consult" | "lab" | "img" | "ward" | "med" | "svc"
  key: string
  name: string
  /** Where it came from, for the "From" column and the history. */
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
  /** Not charged: not in stock at the pharmacy. */
  free?: boolean
}
type Extra = {
  id: string
  key: string
  qty: number
  price: number
  when: string
  why: string
  by: string
  at: string
}
type Discount = {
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
export type BillRecord = {
  id: string
  number: string
  patientId: string
  encounterId?: string
  admissionId?: string
  payer: string
  openedAt: string
  extras: Extra[]
  discounts: Discount[]
  /** A bill from before the sample data: its charges are fixed. */
  past?: { charges: Charge[]; closedAt: string; what: "opd" | "stay" }
}
export type PaymentRecord = {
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
export type TillRecord = {
  id: string
  day: string
  name: string
  by: string
  float: number
  openedAt: string
  closedAt?: string
  counted?: number
  reason?: string
}
export type ClaimRecord = {
  id: string
  insurer: string
  month: string
  billIds: string[]
  sentAt: string
  sentBy: string
  paidAt?: string
  paidAmount?: number
  paidBy?: string
  note?: string
}
export type PriceChange = {
  key: string
  price: number
  was: number
  at: string
  by: string
}
export type BillingData = {
  insurerShares: Record<string, number>
  priceChanges: PriceChange[]
  bills: BillRecord[]
  payments: PaymentRecord[]
  tills: TillRecord[]
  claims: ClaimRecord[]
  nextBill: number
  nextReceipt: number
}

/** What the rest of the fake backend lends billing. */
export type Ctx = {
  fail: (status: number, message: string) => never
  newId: () => string
  kigaliDay: (iso: string) => string
  ticketOf: (e: Db["encounters"][number]) => string
  doctorName: (id?: number) => string | undefined
  /** Above this, a discount waits for a manager (a rule in Administration). */
  discountLimit: () => number
}

const CASHIERS = ["administrator", "billing"]
const VIEWERS = ["administrator", "billing", "receptionist", "management"]
const MANAGERS = ["administrator", "management"]
const REPORTERS = ["administrator", "billing", "management"]
const TILL_NAME = "Till 1"
const FLOAT = 40000
const DAY = 86_400_000

// ── Prices ──────────────────────────────────────────────────────────────────

/** The price of `key` as it was at `at`. */
export function priceAt(db: Db, key: string, at: string) {
  let price = basePrice(key)
  for (const change of db.priceChanges)
    if (change.key === key && change.at <= at) price = change.price
  return price
}
const priceNow = (db: Db, key: string) =>
  priceAt(db, key, new Date().toISOString())

function shareOf(db: Db, payer: string) {
  return (db.insurerShares[payer] ?? 0) / 100
}

function itemName(db: Db, key: string) {
  const [group, id] = splitKey(key)
  if (group === "consult") return id
  if (group === "lab") return labTest(id)?.name ?? id
  if (group === "img") return imagingExam(id)?.name ?? id
  if (group === "med") return db.medicines.find((m) => m.id === id)?.name ?? id
  return id
}

// ── Working out a bill ──────────────────────────────────────────────────────

/** Makes sure every visit and stay has its bill. */
export function ensureBills(db: Db, ctx: Ctx) {
  const open = (
    b: Omit<BillRecord, "id" | "number" | "extras" | "discounts">
  ) => {
    const bill: BillRecord = {
      id: ctx.newId(),
      number: `B-2026-${String(db.nextBill++).padStart(4, "0")}`,
      extras: [],
      discounts: [],
      ...b,
    }
    db.bills.push(bill)
    return bill
  }
  const payerFor = (patientId: string) => {
    const p = db.patients.find((x) => x.id === patientId)
    return p?.serviceNumber ? "mmi" : "private"
  }
  for (const e of db.encounters) {
    if (e.status === "cancelled") continue
    const stay = db.admissions.find(
      (a) => a.encounterId === e.id && a.status !== "cancelled"
    )
    const bill = db.bills.find((b) => b.encounterId === e.id)
    if (!bill)
      open({
        patientId: e.patientId,
        encounterId: e.id,
        admissionId: stay?.id,
        payer: payerFor(e.patientId),
        openedAt: e.arrivedAt,
      })
    else if (stay && !bill.admissionId) bill.admissionId = stay.id
  }
  for (const a of db.admissions) {
    if (a.encounterId || a.status === "cancelled" || a.status === "requested")
      continue
    if (!db.bills.some((b) => b.admissionId === a.id))
      open({
        patientId: a.patientId,
        admissionId: a.id,
        payer: payerFor(a.patientId),
        openedAt: a.admittedAt ?? a.requestedAt,
      })
  }
}

function caseOf(db: Db, bill: BillRecord) {
  const encounter = bill.encounterId
    ? db.encounters.find((e) => e.id === bill.encounterId)
    : undefined
  const stayRecord = bill.admissionId
    ? db.admissions.find((a) => a.id === bill.admissionId)
    : undefined
  const stay = stayRecord?.status === "cancelled" ? undefined : stayRecord
  const rxs = db.rxs.filter(
    (rx) =>
      (bill.encounterId && rx.encounterId === bill.encounterId) ||
      (bill.admissionId && rx.admissionId === bill.admissionId)
  )
  const orders = db.orders.filter(
    (o) =>
      (bill.encounterId && o.encounterId === bill.encounterId) ||
      (bill.admissionId && o.admissionId === bill.admissionId)
  )
  return { encounter, stay, rxs, orders }
}

/** Kigali midnights between two moments. */
function nightsBetween(ctx: Ctx, from: string, to: string) {
  const a = new Date(`${ctx.kigaliDay(from)}T00:00:00Z`).getTime()
  const b = new Date(`${ctx.kigaliDay(to)}T00:00:00Z`).getTime()
  return Math.max(0, Math.round((b - a) / DAY))
}

export function chargesOf(db: Db, ctx: Ctx, bill: BillRecord): Charge[] {
  if (bill.past) return bill.past.charges
  const { encounter, stay, rxs, orders } = caseOf(db, bill)
  const out: Charge[] = []
  const add = (
    group: Charge["group"],
    key: string,
    qty: number,
    src: Charge["src"],
    extra: Partial<Charge> = {}
  ) => {
    const price = extra.price ?? priceAt(db, key, src.at)
    out.push({
      group,
      key,
      name: itemName(db, key),
      src,
      qty,
      price,
      amount: extra.free ? 0 : price * qty,
      ...extra,
    })
  }
  if (encounter?.status === "done" && encounter.doneAt)
    add("consult", `consult:${encounter.department}`, 1, {
      kind: "visit",
      at: encounter.doneAt,
      ticket: ctx.ticketOf(encounter),
      doctor: ctx.doctorName(encounter.doctorId),
    })
  for (const o of orders) {
    if (o.kind === "lab" && o.collectedAt)
      for (const test of o.tests)
        add("lab", `lab:${test}`, 1, { kind: "sample", at: o.collectedAt })
    if (o.kind === "imaging" && o.imagedAt)
      add("img", `img:${o.tests[0]}`, 1, { kind: "scan", at: o.imagedAt })
  }
  if (stay?.admittedAt && stay.status !== "requested") {
    const nights = nightsBetween(
      ctx,
      stay.admittedAt,
      stay.dischargedAt ?? new Date().toISOString()
    )
    const ward = db.wards.find((w) => w.id === stay.ward)
    if (nights > 0)
      add(
        "ward",
        `ward:${stay.ward}`,
        nights,
        {
          kind: "nights",
          at: stay.admittedAt,
          bed: stay.bed,
          ward: ward?.name,
        },
        { name: ward?.name ?? stay.ward, price: ward?.price ?? 0 }
      )
  }
  for (const rx of rxs) {
    if (rx.status !== "given" || !rx.givenAt) continue
    for (const l of rx.lines) {
      if (l.outcome === "out" || (!l.outcome && !l.given)) {
        add(
          "med",
          `med:${l.medicineId ?? l.medicine}`,
          l.qty || 1,
          { kind: "out", at: rx.givenAt, ward: rx.source },
          { name: l.medicine, free: true, price: 0 }
        )
        continue
      }
      if (!l.given) continue
      const id = l.outcome === "swap" && l.swapTo ? l.swapTo : l.medicineId
      const medicine = db.medicines.find((m) => m.id === id)
      add("med", `med:${id}`, l.given, {
        kind: rx.source === "ward" ? "sent" : "given",
        at: rx.givenAt,
        by: rx.givenBy,
        form: medicine?.form,
        swapFor: l.outcome === "swap" ? l.medicine : undefined,
      })
    }
  }
  for (const x of bill.extras)
    add(
      "svc",
      x.key,
      x.qty,
      { kind: "extra", at: x.when, by: x.by, why: x.why, extraId: x.id },
      { price: x.price }
    )
  return out
}

/** Done with care: discharged or finished, and the pharmacy is done too.
 *  Returns when, or undefined while care goes on. */
function closedAt(db: Db, bill: BillRecord) {
  if (bill.past) return bill.past.closedAt
  const { encounter, stay, rxs } = caseOf(db, bill)
  if (rxs.some((rx) => rx.status === "waiting" || rx.status === "ready"))
    return undefined
  let end: string | undefined
  if (stay) {
    if (stay.status !== "discharged") return undefined
    end = stay.dischargedAt
  } else {
    if (encounter?.status !== "done") return undefined
    end = encounter.doneAt
  }
  for (const rx of rxs) {
    const at = rx.givenAt ?? rx.returnedAt
    if (at && end && at > end && rx.source !== "ward") end = at
  }
  return end
}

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

export function billView(db: Db, ctx: Ctx, bill: BillRecord) {
  const charges = chargesOf(db, ctx, bill)
  const { encounter, stay, rxs } = caseOf(db, bill)
  const patient = db.patients.find((p) => p.id === bill.patientId) as Patient
  const total = charges.reduce((n, c) => n + c.amount, 0)
  const share = shareOf(db, bill.payer)
  const insurerPart = Math.round(total * share)
  const discount = bill.discounts
    .filter((d) => d.status === "given")
    .reduce((n, d) => n + d.amount, 0)
  const patientPart = Math.max(0, total - insurerPart - discount)
  const payments = db.payments.filter((p) => p.billId === bill.id)
  const kept = payments.filter((p) => !p.cancelled)
  const paid = kept.reduce((n, p) => n + p.amount, 0)
  const due = Math.max(0, patientPart - paid)
  const closed = closedAt(db, bill)
  const today = ctx.kigaliDay(new Date().toISOString())
  const last = [...kept].sort((a, b) => a.at.localeCompare(b.at)).at(-1)
  const lastPaidAt = last?.at
  let status: Status
  if (closed) {
    if (due === 0) status = "paid"
    else if (ctx.kigaliDay(closed) < today) status = "overdue"
    else if (paid > 0) status = "part"
    else status = "ready"
  } else if (paid > 0) status = "deposit"
  else if (rxs.some((rx) => rx.status === "waiting" || rx.status === "ready"))
    status = "pharmacy"
  else if (stay?.status === "requested") status = "bed"
  else if (!stay && encounter?.status === "waiting") status = "waiting"
  else if (!stay && encounter && encounter.status !== "done") status = "doctor"
  else status = "care"
  const ward = stay ? db.wards.find((w) => w.id === stay.ward) : undefined
  const pharmacy = rxs.find(
    (rx) => rx.status === "waiting" || rx.status === "ready"
  )
  return {
    id: bill.id,
    number: bill.number,
    patientId: bill.patientId,
    patientName: [patient?.firstName, patient?.lastName]
      .filter(Boolean)
      .join(" "),
    patientNumber: patient?.number,
    rank: patient?.rank,
    unit: patient?.unit,
    serviceNumber: patient?.serviceNumber,
    kind: bill.past ? bill.past.what : stay ? "stay" : "opd",
    ticket: encounter ? ctx.ticketOf(encounter) : undefined,
    department: encounter?.department,
    wardName: ward?.name,
    bed: stay?.bed,
    nights: charges.find((c) => c.group === "ward")?.qty ?? 0,
    admittedAt: stay?.admittedAt,
    dischargedAt: stay?.dischargedAt,
    doneAt: encounter?.doneAt,
    reason: stay?.reason,
    pharmacyStatus: pharmacy?.status,
    payer: bill.payer,
    share: Math.round(share * 100),
    total,
    insurerPart,
    discount,
    discountWaiting: bill.discounts.some((d) => d.status === "waiting"),
    patientPart,
    paid,
    due,
    status,
    closedAt: closed,
    openedAt: bill.openedAt,
    lastPaidAt,
    lastMethod: last?.method,
  }
}

function billDetail(db: Db, ctx: Ctx, bill: BillRecord) {
  const view = billView(db, ctx, bill)
  const charges = chargesOf(db, ctx, bill)
  const { encounter, stay, rxs } = caseOf(db, bill)
  const history: {
    at: string
    kind: string
    params?: Record<string, unknown>
  }[] = []
  history.push({
    at: bill.openedAt,
    kind: stay && !encounter ? "openedStay" : "opened",
    params: { ticket: view.ticket },
  })
  if (bill.past) history.push({ at: bill.past.closedAt, kind: "closedPast" })
  for (const c of charges) {
    if (c.src.kind === "visit")
      history.push({
        at: c.src.at,
        kind: "consult",
        params: { doctor: c.src.doctor },
      })
  }
  const samples = new Map<string, number>()
  const scans: Charge[] = []
  for (const c of charges) {
    if (c.src.kind === "sample")
      samples.set(c.src.at, (samples.get(c.src.at) ?? 0) + 1)
    if (c.src.kind === "scan") scans.push(c)
  }
  for (const [at, count] of samples)
    history.push({ at, kind: "sample", params: { count } })
  for (const c of scans)
    history.push({ at: c.src.at, kind: "scan", params: { name: c.name } })
  for (const rx of rxs)
    if (rx.status === "given" && rx.givenAt)
      history.push({
        at: rx.givenAt,
        kind:
          rx.source === "ward"
            ? "sentWard"
            : rx.source === "discharge"
              ? "homeGiven"
              : "given",
        params: { by: rx.givenBy },
      })
  if (view.nights > 0)
    history.push({
      at: stay!.admittedAt!,
      kind: "nights",
      params: { bed: stay!.bed },
    })
  if (stay?.dischargedAt)
    history.push({ at: stay.dischargedAt, kind: "discharged" })
  for (const x of bill.extras)
    history.push({
      at: x.at,
      kind: "extra",
      params: { name: itemName(db, x.key), key: x.key, by: x.by },
    })
  for (const d of bill.discounts)
    history.push({
      at: d.at,
      kind: `discount.${d.status}`,
      params: { amount: d.amount, by: d.by, decidedBy: d.decidedBy },
    })
  const payments = db.payments.filter((p) => p.billId === bill.id)
  for (const p of payments) {
    history.push({
      at: p.at,
      kind: p.deposit ? "deposit" : "paid",
      params: {
        amount: p.amount,
        method: p.method,
        receipt: p.receipt,
        by: p.by,
      },
    })
    if (p.cancelled)
      history.push({
        at: p.cancelled.at,
        kind: "cancelled",
        params: {
          receipt: p.receipt,
          reason: p.cancelled.reason,
          by: p.cancelled.by,
        },
      })
  }
  if (view.closedAt && !bill.past)
    history.push({ at: view.closedAt, kind: "ready" })
  history.sort((a, b) => a.at.localeCompare(b.at))
  return {
    ...view,
    charges,
    history,
    discounts: bill.discounts,
    payments: payments.sort((a, b) => a.at.localeCompare(b.at)),
    followUpAt: stay?.followUpAt ?? encounter?.consultation?.followUpAt,
  }
}

function findBill(db: Db, ctx: Ctx, id: string) {
  return (
    db.bills.find((b) => b.id === id) ??
    ctx.fail(404, "This bill doesn't exist.")
  )
}

// ── Tills ───────────────────────────────────────────────────────────────────

function todaysTill(db: Db, ctx: Ctx, staff: Staff, create: boolean) {
  const today = ctx.kigaliDay(new Date().toISOString())
  let till = db.tills.find((t) => t.day === today && t.by === staff.name)
  if (!till && create) {
    till = {
      id: ctx.newId(),
      day: today,
      name: (staff as { till?: string }).till ?? TILL_NAME,
      by: staff.name,
      float: FLOAT,
      openedAt: new Date().toISOString(),
    }
    db.tills.push(till)
  }
  return till
}

function tillView(db: Db, till: TillRecord) {
  const kept = db.payments.filter((p) => !p.cancelled && p.till === till.id)
  const by = (m: string) =>
    kept.filter((p) => p.method === m).reduce((n, p) => n + p.amount, 0)
  const cash = by("cash")
  return {
    ...till,
    cash,
    expected: till.float + cash,
  }
}

/** The cash desk's day, for the dashboard: what came in, what is still
 *  owed on finished bills, and drawers that closed short this week. */
export function moneyToday(db: Db, ctx: Ctx) {
  ensureBills(db, ctx)
  const today = ctx.kigaliDay(new Date().toISOString())
  const weekAgo = ctx.kigaliDay(new Date(Date.now() - 7 * DAY).toISOString())
  const kept = db.payments.filter(
    (p) => !p.cancelled && ctx.kigaliDay(p.at) === today
  )
  const owing = db.bills
    .map((b) => billView(db, ctx, b))
    .filter((b) => ["ready", "part", "overdue"].includes(b.status))
  const short = db.tills
    .filter((t) => t.closedAt && t.day >= weekAgo && t.counted !== undefined)
    .map((t) => ({ till: tillView(db, t), counted: t.counted! }))
    .filter(({ till, counted }) => counted < till.expected)
    .map(({ till, counted }) => ({
      name: till.name,
      by: till.by,
      day: till.day,
      short: till.expected - counted,
    }))
  return {
    taken: kept.reduce((n, p) => n + p.amount, 0),
    receipts: kept.length,
    tillsOpen: db.tills.filter((t) => t.day === today && !t.closedAt).length,
    owing: owing.length,
    owed: owing.reduce((n, b) => n + b.due, 0),
    short,
  }
}

// ── Claims ──────────────────────────────────────────────────────────────────

function monthEnd(month: string) {
  const [y, m] = month.split("-").map(Number)
  return new Date(Date.UTC(y, m, 1)).toISOString()
}

function claimBills(db: Db, insurer: string, month: string) {
  const sent = db.claims.find((c) => c.insurer === insurer && c.month === month)
  if (sent)
    return {
      claim: sent,
      bills: sent.billIds
        .map((id) => db.bills.find((b) => b.id === id)!)
        .filter(Boolean),
    }
  const claimed = new Set(db.claims.flatMap((c) => c.billIds))
  const end = monthEnd(month)
  const bills = db.bills.filter((b) => {
    if (b.payer !== insurer || claimed.has(b.id)) return false
    const closed = closedAt(db, b)
    return closed !== undefined && closed < end
  })
  return { claim: undefined, bills }
}

function claimRow(db: Db, ctx: Ctx, b: BillRecord) {
  const v = billView(db, ctx, b)
  const patient = db.patients.find((p) => p.id === b.patientId)
  return {
    id: b.id,
    number: b.number,
    patientName: v.patientName,
    rank: v.rank,
    member: Boolean(patient?.serviceNumber),
    serviceNumber: patient?.serviceNumber,
    kind: v.kind,
    nights: v.nights,
    closedAt: v.closedAt,
    total: v.total,
    part: v.insurerPart,
    check:
      b.payer === "mmi" && !patient?.serviceNumber
        ? "serviceNumber"
        : undefined,
  }
}

function claimSummary(db: Db, ctx: Ctx, insurer: string, month: string) {
  const { claim, bills } = claimBills(db, insurer, month)
  const rows = bills.map((b) => claimRow(db, ctx, b))
  return {
    insurer,
    month,
    status: claim ? (claim.paidAt ? "paid" : "sent") : "open",
    bills: rows.length,
    total: rows.reduce((n, r) => n + r.total, 0),
    part: rows.reduce((n, r) => n + r.part, 0),
    toCheck: rows.filter((r) => r.check).length,
  }
}

// ── Reports ─────────────────────────────────────────────────────────────────

function periodStart(ctx: Ctx, period: string) {
  const today = ctx.kigaliDay(new Date().toISOString())
  const d = new Date(`${today}T00:00:00+02:00`)
  if (period === "week") {
    const weekday = (d.getUTCDay() + 6) % 7
    return new Date(d.getTime() - weekday * DAY).toISOString()
  }
  if (period === "month")
    return new Date(`${today.slice(0, 7)}-01T00:00:00+02:00`).toISOString()
  return d.toISOString()
}

// ── Routes ──────────────────────────────────────────────────────────────────

export function billingApi(
  db: Db,
  ctx: Ctx,
  req: {
    parts: string[]
    method: string
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- request bodies are read per route
    input: any
    params: URLSearchParams
    signedIn: (roles?: string[]) => Staff
    done: <T>(value: T) => T
  }
): { handled: false } | { handled: true; value: unknown } {
  const { parts, method, input, params, signedIn, done } = req
  const ok = (value: unknown) => ({ handled: true as const, value })
  const now = new Date().toISOString()
  const today = ctx.kigaliDay(now)

  if (parts[0] === "reports" && method === "GET") {
    signedIn(REPORTERS)
    ensureBills(db, ctx)
    return ok(report(db, ctx, params.get("period") ?? "month"))
  }
  if (parts[0] !== "billing") return { handled: false }
  ensureBills(db, ctx)

  // The cashier's desk: every bill still open or settled today.
  if (parts[1] === "bills" && !parts[2] && method === "GET") {
    signedIn(VIEWERS)
    const views = db.bills.map((b) => billView(db, ctx, b))
    const rows = views.filter(
      (v) =>
        v.status !== "paid" ||
        (v.lastPaidAt && ctx.kigaliDay(v.lastPaidAt) === today) ||
        (v.closedAt && ctx.kigaliDay(v.closedAt) === today)
    )
    const month = today.slice(0, 7)
    const claims = INSURERS.filter((i) => i.id !== "private").map((i) =>
      claimSummary(db, ctx, i.id, month)
    )
    const todays = db.payments.filter(
      (p) => !p.cancelled && ctx.kigaliDay(p.at) === today
    )
    const sum = (list: { amount: number }[]) =>
      list.reduce((n, p) => n + p.amount, 0)
    const billedToday = db.bills
      .filter((b) => !b.past)
      .map((b) =>
        chargesOf(db, ctx, b).filter((c) => ctx.kigaliDay(c.src.at) === today)
      )
      .filter((list) => list.length)
    const pay = views.filter((v) =>
      ["ready", "part", "overdue"].includes(v.status)
    )
    const paidClaims = new Set(
      db.claims.filter((c) => c.paidAt).flatMap((c) => c.billIds)
    )
    const owed = INSURERS.filter((i) => i.id !== "private").map((i) => ({
      insurer: i.id,
      amount: views
        .filter((v) => v.payer === i.id && v.closedAt && !paidClaims.has(v.id))
        .reduce((n, v) => n + v.insurerPart, 0),
    }))
    return ok({
      rows,
      claims,
      figures: {
        collected: sum(todays),
        collectedCount: todays.length,
        billed: billedToday.reduce(
          (n, list) => n + list.reduce((m, c) => m + c.amount, 0),
          0
        ),
        billedCount: billedToday.length,
        owe: pay.reduce((n, v) => n + v.due, 0),
        oweCount: pay.length,
        insurers: owed,
      },
    })
  }

  if (parts[1] === "bills" && parts[2]) {
    const bill = findBill(db, ctx, parts[2])
    if (!parts[3] && method === "GET") {
      signedIn(VIEWERS)
      return ok(billDetail(db, ctx, bill))
    }
    if (!parts[3] && method === "PATCH") {
      signedIn(CASHIERS)
      const view = billView(db, ctx, bill)
      if (view.paid > 0)
        ctx.fail(
          409,
          "Payments were taken: cancel them before changing who pays."
        )
      if (!(input.payer in db.insurerShares)) ctx.fail(400, "Pick who pays.")
      bill.payer = input.payer
      return ok(done(billDetail(db, ctx, bill)))
    }
    if (parts[3] === "charges" && !parts[4] && method === "POST") {
      const staff = signedIn(CASHIERS)
      if (billView(db, ctx, bill).status === "paid")
        ctx.fail(409, "This bill is paid.")
      const key = String(input.key ?? "")
      if (
        !priceKeys(
          db.medicines.map((m) => m.id),
          db.departments.map((d) => d.name)
        ).includes(key)
      )
        ctx.fail(400, "Pick something from the price list.")
      const qty = Number(input.qty)
      if (!Number.isInteger(qty) || qty < 1 || qty > 100)
        ctx.fail(400, "How many is a whole number from 1 to 100.")
      const why = String(input.why ?? "").trim()
      if (!why) ctx.fail(400, "Say why it was added by hand.")
      const when = input.when
        ? new Date(`${input.when}T12:00:00+02:00`).toISOString()
        : now
      if (when > now) ctx.fail(400, "The date can't be in the future.")
      bill.extras.push({
        id: ctx.newId(),
        key,
        qty,
        price: priceAt(db, key, when),
        when,
        why,
        by: staff.name,
        at: now,
      })
      return ok(done(billDetail(db, ctx, bill)))
    }
    if (parts[3] === "charges" && parts[4] && parts[5] === "remove") {
      signedIn(CASHIERS)
      if (billView(db, ctx, bill).status === "paid")
        ctx.fail(409, "This bill is paid.")
      bill.extras = bill.extras.filter((x) => x.id !== parts[4])
      return ok(done(billDetail(db, ctx, bill)))
    }
    if (parts[3] === "discounts" && !parts[4] && method === "POST") {
      const staff = signedIn(CASHIERS)
      const view = billView(db, ctx, bill)
      if (view.status === "paid") ctx.fail(409, "This bill is paid.")
      if (view.discountWaiting)
        ctx.fail(409, "A discount is already waiting for a manager.")
      const value = Number(input.value)
      const amount =
        input.kind === "percent"
          ? Math.round((view.patientPart * value) / 100)
          : value
      if (
        !Number.isFinite(value) ||
        value <= 0 ||
        (input.kind === "percent" && value > 100)
      )
        ctx.fail(
          400,
          input.kind === "percent"
            ? "The percentage is from 1 to 100."
            : "Enter the amount in CDF."
        )
      if (amount > view.patientPart - view.paid)
        ctx.fail(400, "The discount is more than the patient still has to pay.")
      const reason = String(input.reason ?? "")
      if (!reason) ctx.fail(400, "Pick a reason.")
      const needs =
        amount > ctx.discountLimit() && staff.role !== "administrator"
      bill.discounts.push({
        id: ctx.newId(),
        amount,
        reason,
        note: String(input.note ?? "").trim() || undefined,
        by: staff.name,
        at: now,
        status: needs ? "waiting" : "given",
        decidedBy: needs ? undefined : staff.name,
        decidedAt: needs ? undefined : now,
      })
      return ok(done(billDetail(db, ctx, bill)))
    }
    if (
      parts[3] === "discounts" &&
      parts[4] &&
      (parts[5] === "approve" || parts[5] === "refuse")
    ) {
      const staff = signedIn(MANAGERS)
      const d =
        bill.discounts.find(
          (x) => x.id === parts[4] && x.status === "waiting"
        ) ?? ctx.fail(409, "This discount was already decided. Refresh.")
      d.status = parts[5] === "approve" ? "given" : "refused"
      d.decidedBy = staff.name
      d.decidedAt = now
      return ok(done(billDetail(db, ctx, bill)))
    }
    if (parts[3] === "payments" && method === "POST") {
      const staff = signedIn(CASHIERS)
      const view = billView(db, ctx, bill)
      const deposit = !view.closedAt
      const amount = Number(input.amount)
      if (!Number.isInteger(amount) || amount <= 0)
        ctx.fail(400, "Enter the amount paid, in whole CDF.")
      if (!deposit && amount > view.due)
        ctx.fail(
          400,
          `The patient only owes CDF ${view.due.toLocaleString("en-US")}.`
        )
      if (input.method !== undefined && input.method !== "cash")
        ctx.fail(400, "The hospital takes cash only.")
      if (input.given !== undefined && Number(input.given) < amount)
        ctx.fail(400, "The cash handed over is less than the amount.")
      const till = todaysTill(db, ctx, staff, true)!
      if (till.closedAt) ctx.fail(409, `${till.name} is closed for today.`)
      const payment: PaymentRecord = {
        id: ctx.newId(),
        receipt: `R-${String(db.nextReceipt++).padStart(4, "0")}`,
        billId: bill.id,
        amount,
        method: "cash",
        given: input.given ? Number(input.given) : undefined,
        deposit,
        at: now,
        by: staff.name,
        till: till.id,
      }
      db.payments.push(payment)
      return ok(done({ payment, bill: billDetail(db, ctx, bill) }))
    }
  }

  // My till: today's payments and closing the day.
  if (parts[1] === "till" && method === "GET") {
    const staff = signedIn(CASHIERS)
    const till = todaysTill(db, ctx, staff, false)
    const payments = till
      ? db.payments
          .filter((p) => p.till === till.id)
          .map((p) => {
            const bill = db.bills.find((b) => b.id === p.billId)!
            const v = billView(db, ctx, bill)
            return {
              ...p,
              billNumber: bill.number,
              patientName: v.patientName,
              rank: v.rank,
            }
          })
          .sort((a, b) => a.at.localeCompare(b.at))
      : []
    return ok({
      till: till ? tillView(db, till) : undefined,
      payments,
      float: FLOAT,
      name: till?.name ?? (staff as { till?: string }).till ?? TILL_NAME,
    })
  }
  if (parts[1] === "till" && parts[2] === "close" && method === "POST") {
    const staff = signedIn(CASHIERS)
    const till =
      todaysTill(db, ctx, staff, false) ??
      ctx.fail(409, "Your till isn't open: nothing was taken today.")
    if (till.closedAt) ctx.fail(409, `${till.name} is already closed.`)
    const counted = Number(input.counted)
    if (!Number.isInteger(counted) || counted < 0)
      ctx.fail(400, "Type the cash you counted, in whole CDF.")
    const view = tillView(db, till)
    const reason = String(input.reason ?? "").trim()
    if (counted !== view.expected && !reason)
      ctx.fail(400, "Say why the count doesn't match.")
    till.closedAt = now
    till.counted = counted
    till.reason = reason || undefined
    return ok(done(tillView(db, till)))
  }
  if (parts[1] === "payments" && parts[2] && parts[3] === "cancel") {
    const staff = signedIn(CASHIERS)
    const p =
      db.payments.find((x) => x.id === parts[2]) ??
      ctx.fail(404, "This payment doesn't exist.")
    if (p.cancelled) ctx.fail(409, "This payment is already cancelled.")
    const till = db.tills.find((t) => t.id === p.till)
    if (!till || till.closedAt || till.by !== staff.name)
      ctx.fail(409, "Only a payment from your open till can be cancelled.")
    const reason = String(input.reason ?? "").trim()
    if (!reason) ctx.fail(400, "Say why it is cancelled.")
    p.cancelled = { reason, by: staff.name, at: now }
    return ok(done(p))
  }

  // Insurer claims: one insurer, one month.
  if (parts[1] === "claims" && parts[2] && parts[3]) {
    const insurer = parts[2]
    const month = parts[3]
    if (
      !(insurer in db.insurerShares) ||
      insurer === "private" ||
      !/^\d{4}-\d{2}$/.test(month)
    )
      ctx.fail(404, "No such claim.")
    if (!parts[4] && method === "GET") {
      signedIn(VIEWERS)
      const { claim, bills } = claimBills(db, insurer, month)
      const rows = bills
        .map((b) => claimRow(db, ctx, b))
        .sort((a, b) => (b.closedAt ?? "").localeCompare(a.closedAt ?? ""))
      const earlier = db.claims
        .filter((c) => c.insurer === insurer && c.month < month)
        .sort((a, b) => b.month.localeCompare(a.month))
        .map((c) => ({
          month: c.month,
          bills: c.billIds.length,
          sentAt: c.sentAt,
          paidAt: c.paidAt,
          paidAmount: c.paidAmount,
          part: c.billIds.reduce((n, id) => {
            const b = db.bills.find((x) => x.id === id)
            return n + (b ? billView(db, ctx, b).insurerPart : 0)
          }, 0),
          note: c.note,
        }))
      const owedBefore = earlier
        .filter((c) => !c.paidAt)
        .reduce((n, c) => n + c.part, 0)
      const lastPaid = earlier.find((c) => c.paidAt)
      return ok({
        insurer,
        month,
        share: db.insurerShares[insurer],
        status: claim ? (claim.paidAt ? "paid" : "sent") : "open",
        number: `C-${month}-${insurer.toUpperCase()}`,
        sentAt: claim?.sentAt,
        sentBy: claim?.sentBy,
        paidAt: claim?.paidAt,
        paidAmount: claim?.paidAmount,
        paidBy: claim?.paidBy,
        note: claim?.note,
        rows,
        total: rows.reduce((n, r) => n + r.total, 0),
        part: rows.reduce((n, r) => n + r.part, 0),
        stays: rows.filter((r) => r.kind === "stay").length,
        toCheck: rows.filter((r) => r.check).length,
        owedBefore,
        lastPaid,
        earlier,
      })
    }
    if (parts[4] === "send" && method === "POST") {
      const staff = signedIn(CASHIERS)
      const { claim, bills } = claimBills(db, insurer, month)
      if (claim) ctx.fail(409, "This claim was already sent.")
      if (!bills.length) ctx.fail(409, "There are no bills to claim.")
      db.claims.push({
        id: ctx.newId(),
        insurer,
        month,
        billIds: bills.map((b) => b.id),
        sentAt: now,
        sentBy: staff.name,
      })
      return ok(done(true))
    }
    if (parts[4] === "paid" && method === "POST") {
      const staff = signedIn(CASHIERS)
      const claim =
        db.claims.find((c) => c.insurer === insurer && c.month === month) ??
        ctx.fail(409, "Send the claim first.")
      if (claim.paidAt) ctx.fail(409, "This claim is already paid.")
      const amount = Number(input.amount)
      if (!Number.isInteger(amount) || amount < 0)
        ctx.fail(400, "Enter the amount received, in whole CDF.")
      claim.paidAt = now
      claim.paidAmount = amount
      claim.paidBy = staff.name
      claim.note = String(input.note ?? "").trim() || undefined
      return ok(done(true))
    }
  }

  // The price list.
  if (parts[1] === "prices" && method === "GET") {
    signedIn(REPORTERS)
    const keys = priceKeys(
      db.medicines.map((m) => m.id),
      db.departments.map((d) => d.name)
    )
    const items = keys.map((key) => {
      const [group, id] = splitKey(key)
      const changes = db.priceChanges.filter((c) => c.key === key)
      const last = changes.at(-1)
      const medicine =
        group === "med" ? db.medicines.find((m) => m.id === id) : undefined
      return {
        key,
        group,
        id,
        name: itemName(db, key),
        form: medicine?.form,
        sub:
          group === "lab"
            ? labTest(id)?.group
            : group === "img"
              ? imagingExam(id)?.group
              : group === "svc"
                ? SERVICES.find((s) => s.id === id)?.group
                : undefined,
        price: priceNow(db, key),
        changedAt: last?.at ?? PRICES_SINCE,
        changedBy: last?.by,
        was: last?.was,
      }
    })
    return ok({
      items,
      wards: db.wards.map((w) => ({
        id: w.id,
        name: w.name,
        where: w.where,
        price: w.price,
      })),
      insurers: INSURERS.map((i) => ({
        id: i.id,
        needs: i.needs,
        share: db.insurerShares[i.id],
      })),
    })
  }
  if (parts[1] === "prices" && method === "POST") {
    const staff = signedIn(CASHIERS)
    const keys = new Set(
      priceKeys(
        db.medicines.map((m) => m.id),
        db.departments.map((d) => d.name)
      )
    )
    const changes = (input.changes ?? []) as { key: string; price: number }[]
    for (const c of changes) {
      if (!keys.has(c.key)) ctx.fail(400, "Unknown price.")
      if (!Number.isInteger(Number(c.price)) || Number(c.price) < 0)
        ctx.fail(
          400,
          `The price of ${itemName(db, c.key)} is a whole number of CDF.`
        )
    }
    const shares = (input.insurers ?? []) as { id: string; share: number }[]
    for (const s of shares)
      if (
        !(s.id in db.insurerShares) ||
        !Number.isInteger(Number(s.share)) ||
        s.share < 0 ||
        s.share > 100
      )
        ctx.fail(400, "An insurer pays from 0 to 100%.")
    for (const c of changes) {
      const was = priceNow(db, c.key)
      if (was !== Number(c.price))
        db.priceChanges.push({
          key: c.key,
          price: Number(c.price),
          was,
          at: now,
          by: staff.name,
        })
    }
    for (const s of shares) db.insurerShares[s.id] = Number(s.share)
    return ok(done({ changed: changes.length + shares.length }))
  }

  return { handled: false }
}

function report(db: Db, ctx: Ctx, period: string) {
  const from = periodStart(ctx, period)
  const views = db.bills.map((b) => ({ b, v: billView(db, ctx, b) }))
  const sources: Record<string, number> = {
    ward: 0,
    med: 0,
    consult: 0,
    lab: 0,
    img: 0,
    svc: 0,
  }
  let billed = 0
  for (const { b } of views)
    for (const c of chargesOf(db, ctx, b)) {
      // Nights count when they happened, not when the stay began.
      if (c.group === "ward" && c.src.kind === "nights") {
        const per = c.price
        for (let i = 1; i <= c.qty; i++) {
          const night = new Date(
            new Date(c.src.at).getTime() + i * DAY
          ).toISOString()
          if (night >= from) {
            sources.ward += per
            billed += per
          }
        }
        continue
      }
      if (c.src.at >= from) {
        sources[c.group] += c.amount
        billed += c.amount
      }
    }
  const pays = db.payments.filter((p) => !p.cancelled && p.at >= from)
  const paidClaims = new Set(
    db.claims.filter((c) => c.paidAt).flatMap((c) => c.billIds)
  )
  const today = ctx.kigaliDay(new Date().toISOString())
  const insurers = INSURERS.filter((i) => i.id !== "private").map((i) => {
    const open = views.filter(
      ({ b, v }) => v.payer === i.id && v.closedAt && !paidClaims.has(b.id)
    )
    const sentNotPaid = db.claims.filter((c) => c.insurer === i.id && !c.paidAt)
    return {
      insurer: i.id,
      amount: open.reduce((n, { v }) => n + v.insurerPart, 0),
      sent: sentNotPaid.map((c) => c.month),
      month: today.slice(0, 7),
    }
  })
  const owe = views
    .filter(({ v }) => ["ready", "part", "overdue"].includes(v.status))
    .reduce((n, { v }) => n + v.due, 0)
  const tills = [...db.tills]
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, 7)
    .map((t) => tillView(db, t))
  const weekAgo = new Date(Date.now() - 7 * DAY).toISOString()
  const overdue = views
    .filter(({ v }) => v.status === "overdue" && v.closedAt! < weekAgo)
    .map(({ v }) => ({
      id: v.id,
      number: v.number,
      patientName: v.patientName,
      rank: v.rank,
      kind: v.kind,
      closedAt: v.closedAt,
      payer: v.payer,
      member: Boolean(v.serviceNumber),
      due: v.due,
    }))
    .sort((a, b) => (a.closedAt ?? "").localeCompare(b.closedAt ?? ""))
  return {
    period,
    from,
    billed,
    collected: pays.reduce((n, p) => n + p.amount, 0),
    owe,
    insurersOwe: insurers.reduce((n, i) => n + i.amount, 0),
    sources,
    insurers,
    tills,
    overdue,
  }
}

// ── Sample data ─────────────────────────────────────────────────────────────

/** Bills from before today, payments, tills and earlier claims. */
export function billingSeed(db: Db, ctx: Ctx) {
  const at = (daysBack: number, hour: number, minute = 0) => {
    const day = ctx.kigaliDay(
      new Date(Date.now() - daysBack * DAY).toISOString()
    )
    return new Date(
      `${day}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+02:00`
    ).toISOString()
  }
  const CASHIER = "Claudine Ingabire"
  // Who pays, where it isn't the service number that decides.
  const PAYERS: Record<string, string> = {
    p14: "mutuelle",
    p15: "mmi",
    p16: "mmi",
    p17: "private",
    p18: "privateIns",
  }
  ensureBills(db, ctx)
  for (const b of db.bills)
    if (PAYERS[b.patientId]) b.payer = PAYERS[b.patientId]

  // Earlier bills: OPD visits and a few stays over the last months.
  const charge = (
    group: Charge["group"],
    key: string,
    qty: number,
    when: string,
    name?: string,
    price?: number
  ): Charge => {
    const p = price ?? priceAt(db, key, when)
    return {
      group,
      key,
      name: name ?? itemName(db, key),
      src: { kind: "past", at: when },
      qty,
      price: p,
      amount: p * qty,
    }
  }
  type Past = [
    daysBack: number,
    patientId: string,
    payer: string,
    kind: "opd" | "stay",
    extra: [Charge["group"], string, number][],
    paid: "yes" | "no",
  ]
  const PAST: Past[] = [
    [
      100,
      "p1",
      "mmi",
      "opd",
      [
        ["lab", "lab:malaria-rdt", 1],
        ["med", "med:artl", 24],
      ],
      "yes",
    ],
    [97, "p2", "mmi", "opd", [["lab", "lab:fbc", 1]], "yes"],
    [
      94,
      "p7",
      "mmi",
      "stay",
      [
        ["ward", "ward:medical", 3],
        ["med", "med:cef", 6],
        ["lab", "lab:fbc", 1],
      ],
      "yes",
    ],
    [90, "p10", "mmi", "opd", [["med", "med:para", 18]], "yes"],
    [
      86,
      "p14",
      "mutuelle",
      "opd",
      [
        ["lab", "lab:pregnancy", 1],
        ["img", "img:us-pregnancy", 1],
      ],
      "yes",
    ],
    [
      80,
      "p4",
      "mmi",
      "opd",
      [
        ["lab", "lab:sugar-random", 1],
        ["med", "med:metf", 60],
      ],
      "yes",
    ],
    [72, "p5", "mmi", "opd", [["lab", "lab:hba1c", 1]], "yes"],
    [
      66,
      "p11",
      "mmi",
      "stay",
      [
        ["ward", "ward:surgical", 4],
        ["lab", "lab:fbc", 1],
        ["img", "img:us-abdomen", 1],
        ["med", "med:cef", 8],
      ],
      "yes",
    ],
    [60, "p13", "mmi", "opd", [["img", "img:xr-chest", 1]], "yes"],
    [
      55,
      "p18",
      "privateIns",
      "opd",
      [
        ["lab", "lab:widal", 1],
        ["med", "med:cipro", 14],
      ],
      "yes",
    ],
    [
      48,
      "p3",
      "mmi",
      "opd",
      [
        ["lab", "lab:urinalysis", 1],
        ["med", "med:cipro", 6],
      ],
      "yes",
    ],
    [
      42,
      "p8",
      "mmi",
      "opd",
      [
        ["img", "img:xr-arm", 1],
        ["med", "med:ibu", 15],
      ],
      "yes",
    ],
    [
      37,
      "p12",
      "mmi",
      "opd",
      [
        ["lab", "lab:malaria-smear", 1],
        ["med", "med:artl", 24],
      ],
      "yes",
    ],
    [
      33,
      "p6",
      "mmi",
      "stay",
      [
        ["ward", "ward:medical", 2],
        ["lab", "lab:malaria-smear", 1],
        ["med", "med:artes", 6],
      ],
      "yes",
    ],
    [30, "p9", "mmi", "opd", [["lab", "lab:crp", 1]], "yes"],
    [27, "p15", "mmi", "opd", [["med", "med:amox-syr", 1]], "yes"],
    [24, "p17", "private", "opd", [["lab", "lab:kidney", 1]], "yes"],
    [21, "p1", "mmi", "opd", [["med", "med:amlo", 30]], "yes"],
    [17, "p2", "mmi", "opd", [["lab", "lab:liver", 1]], "no"],
    [16, "p10", "mmi", "opd", [["med", "med:omep", 14]], "no"],
    [
      15,
      "p17",
      "private",
      "opd",
      [
        ["lab", "lab:fbc", 1],
        ["med", "med:metro", 21],
      ],
      "no",
    ],
    [13, "p7", "mmi", "opd", [["lab", "lab:electrolytes", 1]], "yes"],
    [
      11,
      "p14",
      "mutuelle",
      "stay",
      [
        ["ward", "ward:maternity", 2],
        ["med", "med:para", 12],
      ],
      "yes",
    ],
    [9, "p4", "mmi", "opd", [["img", "img:xr-leg", 1]], "yes"],
    [8, "p11", "mmi", "opd", [["lab", "lab:sugar-fasting", 1]], "yes"],
    [6, "p18", "privateIns", "opd", [["med", "med:ibu", 10]], "yes"],
    [4, "p3", "mmi", "opd", [["lab", "lab:malaria-rdt", 1]], "yes"],
    [
      4,
      "p13",
      "mmi",
      "stay",
      [
        ["ward", "ward:surgical", 2],
        ["lab", "lab:fbc", 1],
        ["med", "med:cef", 4],
      ],
      "yes",
    ],
    [3, "p8", "mmi", "opd", [["med", "med:salb", 1]], "yes"],
    [3, "p15", "mmi", "opd", [["lab", "lab:stool", 1]], "yes"],
    [2, "p9", "mmi", "opd", [["img", "img:xr-chest", 1]], "yes"],
    [1, "p5", "mmi", "opd", [["lab", "lab:sugar-random", 1]], "yes"],
    [1, "p12", "mmi", "opd", [["med", "med:amox", 21]], "yes"],
  ]
  const DEPTS = ["Internal Medicine", "Surgery", "Pediatrics"]
  const pastBills: BillRecord[] = []
  for (const [
    index,
    [back, patientId, payer, kind, lines, paid],
  ] of PAST.entries()) {
    const opened = at(
      back +
        (kind === "stay"
          ? Number(lines.find((l) => l[0] === "ward")?.[2] ?? 1)
          : 0),
      8 + (index % 4),
      (index * 13) % 60
    )
    const closed = at(back, 10 + (index % 6), (index * 7) % 60)
    const department =
      patientId === "p15" || patientId === "p12"
        ? "Pediatrics"
        : DEPTS[index % 2]
    const charges: Charge[] = [
      charge("consult", `consult:${department}`, 1, opened),
    ]
    for (const [group, key, qty] of lines) {
      if (group === "ward") {
        const ward = db.wards.find((w) => `ward:${w.id}` === key)!
        charges.push(charge("ward", key, qty, opened, ward.name, ward.price))
      } else charges.push(charge(group, key, qty, opened))
    }
    const bill: BillRecord = {
      id: ctx.newId(),
      number: `B-2026-${String(db.nextBill++).padStart(4, "0")}`,
      patientId,
      payer,
      openedAt: opened,
      extras: [],
      discounts: [],
      past: { charges, closedAt: closed, what: kind },
    }
    pastBills.push(bill)
    if (paid === "yes") {
      const v = billView(db, ctx, bill)
      if (v.patientPart > 0)
        db.payments.push({
          id: ctx.newId(),
          receipt: `R-${String(db.nextReceipt++).padStart(4, "0")}`,
          billId: bill.id,
          amount: v.patientPart,
          method: "cash",
          deposit: false,
          at: new Date(new Date(closed).getTime() + 12 * 60_000).toISOString(),
          by: CASHIER,
          till: "",
        })
    }
  }
  // Keep the bill numbers in order: earlier bills first.
  db.bills = [...pastBills, ...db.bills]
  for (const [i, b] of db.bills.entries())
    b.number = `B-2026-${String(300 + i).padStart(4, "0")}`
  db.nextBill = 300 + db.bills.length

  // Tills for the days that had payments, closed at the end of the day.
  const byDay = new Map<string, PaymentRecord[]>()
  for (const p of db.payments) {
    const day = ctx.kigaliDay(p.at)
    byDay.set(day, [...(byDay.get(day) ?? []), p])
  }
  const today = ctx.kigaliDay(new Date().toISOString())
  for (const [day, list] of byDay) {
    if (day === today) continue
    const till: TillRecord = {
      id: ctx.newId(),
      day,
      name: TILL_NAME,
      by: CASHIER,
      float: FLOAT,
      openedAt: new Date(`${day}T07:30:00+02:00`).toISOString(),
      closedAt: new Date(`${day}T17:05:00+02:00`).toISOString(),
    }
    for (const p of list) p.till = till.id
    const cash = list
      .filter((p) => p.method === "cash")
      .reduce((n, p) => n + p.amount, 0)
    till.counted = FLOAT + cash
    db.tills.push(till)
  }
  // One day the drawer was short.
  const yesterday = db.tills
    .filter((t) => t.day < today)
    .sort((a, b) => b.day.localeCompare(a.day))[0]
  if (yesterday) {
    yesterday.counted = (yesterday.counted ?? FLOAT) - 2000
    yesterday.reason = "Change given wrong to one patient"
  }

  // Earlier claims, sent and paid; one month with refused bills.
  const months = [
    ...new Set(
      pastBills.map((b) => ctx.kigaliDay(b.past!.closedAt).slice(0, 7))
    ),
  ].sort()
  const thisMonth = today.slice(0, 7)
  for (const insurer of ["mmi", "mutuelle", "privateIns"]) {
    for (const month of months) {
      if (month >= thisMonth) continue
      const ids = pastBills
        .filter(
          (b) =>
            b.payer === insurer &&
            ctx.kigaliDay(b.past!.closedAt).slice(0, 7) === month
        )
        .map((b) => b.id)
      if (!ids.length) continue
      const next = new Date(`${month}-01T09:00:00+02:00`)
      next.setUTCMonth(next.getUTCMonth() + 1)
      const sentAt = new Date(next.getTime() + 2 * DAY).toISOString()
      const part = ids.reduce(
        (n, id) =>
          n +
          billView(
            db,
            ctx,
            db.bills.find((b) => b.id === id)!
          ).insurerPart,
        0
      )
      const lastMonth = month === months.filter((m) => m < thisMonth).at(-1)
      const claim: ClaimRecord = {
        id: ctx.newId(),
        insurer,
        month,
        billIds: ids,
        sentAt,
        sentBy: CASHIER,
      }
      // Last month's MMI claim is sent but not paid yet.
      if (!(insurer === "mmi" && lastMonth)) {
        claim.paidAt = new Date(
          new Date(sentAt).getTime() + 10 * DAY
        ).toISOString()
        claim.paidAmount = part
        claim.paidBy = CASHIER
      }
      db.claims.push(claim)
    }
  }

  // Today: one visit already settled, and deposits for patients in a bed.
  const todaysTill: TillRecord = {
    id: ctx.newId(),
    day: today,
    name: TILL_NAME,
    by: CASHIER,
    float: FLOAT,
    openedAt: new Date(`${today}T07:30:00+02:00`).toISOString(),
  }
  db.tills.push(todaysTill)
  const pay = (
    billId: string | undefined,
    amount: number,
    method: PaymentRecord["method"],
    when: string,
    deposit: boolean,
    till = todaysTill.id
  ) => {
    if (!billId) return
    db.payments.push({
      id: ctx.newId(),
      receipt: `R-${String(db.nextReceipt++).padStart(4, "0")}`,
      billId,
      amount,
      method,
      given: Math.ceil(amount / 5000) * 5000,
      deposit,
      at: when,
      by: CASHIER,
      till,
    })
  }
  const billOf = (where: { encounterId?: string; admissionId?: string }) =>
    db.bills.find(
      (b) =>
        (where.encounterId && b.encounterId === where.encounterId) ||
        (where.admissionId && b.admissionId === where.admissionId)
    )
  const e3 = billOf({ encounterId: "e3" })
  if (e3) {
    const v = billView(db, ctx, e3)
    if (v.status === "ready" && v.due > 0)
      pay(
        e3.id,
        v.due,
        "cash",
        new Date(Date.now() - 95 * 60_000).toISOString(),
        false
      )
  }
  const s5 = billOf({ admissionId: "s5" })
  pay(s5?.id, 40000, "cash", at(0, 8, 12), true)
  const s4 = billOf({ admissionId: "s4" })
  const tuesdayTill = db.tills.find((t) => t.day === ctx.kigaliDay(at(3, 9)))
  pay(s4?.id, 100000, "cash", at(3, 9, 40), true, tuesdayTill?.id ?? "")
  // That drawer was counted before the deposit: count it in.
  if (s4 && tuesdayTill?.counted !== undefined) tuesdayTill.counted += 100000
}

export function emptyBilling(): BillingData {
  return {
    insurerShares: Object.fromEntries(INSURERS.map((i) => [i.id, i.share])),
    priceChanges: [],
    bills: [],
    payments: [],
    tills: [],
    claims: [],
    nextBill: 300,
    nextReceipt: 900,
  }
}
