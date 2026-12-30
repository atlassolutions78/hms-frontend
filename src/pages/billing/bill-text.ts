import type { TFunction } from "i18next"
import { clock, shortName } from "@/pages/diagnostics/diagnostics"
import {
  doctorOf,
  forText,
  money,
  shortDay,
  type BillDetail,
  type BillRow,
  type Charge,
} from "./billing"
import { unitLabel } from "@/lib/departments"

/** "Friday 18 December", in Kigali. */
export function longDay(language: string) {
  return new Intl.DateTimeFormat(language, {
    timeZone: "Africa/Kigali",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date())
}

/** The line under "For": where the patient is now, or when care ended. */
export function rowSub(t: TFunction, language: string, b: BillRow) {
  switch (b.status) {
    case "overdue":
      return t("bill.sub.overdue", { day: shortDay(b.closedAt, language) })
    case "ready":
    case "part":
      return b.kind === "stay"
        ? t("bill.sub.discharged", {
            time: clock(b.dischargedAt ?? b.closedAt),
          })
        : t("bill.sub.done", { time: clock(b.closedAt) })
    case "pharmacy":
      return t(
        b.pharmacyStatus === "ready"
          ? "bill.sub.medsReady"
          : "bill.sub.medsPreparing"
      )
    case "doctor":
      return t("bill.sub.doctor")
    case "waiting":
      return t("bill.sub.waiting")
    case "bed":
      return t("bill.sub.bed")
    case "paid":
      return b.kind === "stay"
        ? unitLabel(b.wardName ?? "")
        : (b.department ?? "")
    default:
      if (b.kind === "stay")
        return [b.bed && t("care.admit.bedN", { n: b.bed }), b.reason]
          .filter(Boolean)
          .join(" · ")
      return t("bill.sub.care")
  }
}

/** The line under the patient's part. */
export function dueSub(t: TFunction, b: BillRow) {
  if (b.status === "paid")
    return b.lastMethod
      ? t("bill.sub.paidBy", {
          method: t(`bill.method.${b.lastMethod}`),
          time: clock(b.lastPaidAt),
        })
      : t("bill.sub.nothingToPay")
  if (b.status === "deposit" || (b.paid > 0 && b.status !== "part"))
    return t("bill.sub.depositPaid", { amount: money(b.paid) })
  if (b.status === "part")
    return t("bill.sub.partPaid", { amount: money(b.paid) })
  if (!b.closedAt) return t("bill.sub.soFar")
  if (b.insurerPart > 0)
    return t("bill.sub.insurerPays", {
      insurer: t(`bill.payer.${b.payer}Short`),
      amount: money(b.insurerPart),
    })
  return ""
}

/** The line under the patient's name on the bill: what, where and when. */
export function stripLine(t: TFunction, language: string, b: BillDetail) {
  const parts: string[] = [t("bill.billN", { number: b.number })]
  if (b.kind === "stay") {
    parts.push(
      [unitLabel(b.wardName), b.bed && t("care.admit.bedN", { n: b.bed })]
        .filter(Boolean)
        .join(", ")
    )
    if (b.admittedAt)
      parts.push(
        b.dischargedAt
          ? t("bill.strip.fromTo", {
              from: shortDay(b.admittedAt, language),
              to: shortDay(b.dischargedAt, language),
            })
          : t("bill.strip.since", { from: shortDay(b.admittedAt, language) })
      )
  } else parts.push(forText(t, b))
  if (b.closedAt)
    parts.push(
      b.kind === "stay" && b.dischargedAt
        ? t("bill.strip.discharged", { time: clock(b.dischargedAt) })
        : t("bill.strip.closed", {
            day: shortDay(b.closedAt, language),
            time: clock(b.closedAt),
          })
    )
  return parts.filter(Boolean).join(" · ")
}

/** "From": where a line on the bill came from. */
export function chargeFrom(t: TFunction, language: string, c: Charge) {
  const day = shortDay(c.src.at, language)
  const at = `${day} ${clock(c.src.at)}`
  switch (c.src.kind) {
    case "visit":
      return [
        c.src.ticket && t("bill.from.visit", { ticket: c.src.ticket }),
        doctorOf(c.src.doctor),
        day,
      ]
        .filter(Boolean)
        .join(" · ")
    case "sample":
      return t("bill.from.sample", { at })
    case "scan":
      return t("bill.from.scan", { at })
    case "nights":
      return [
        c.src.bed && t("care.admit.bedN", { n: c.src.bed }),
        t("bill.from.since", { day }),
      ]
        .filter(Boolean)
        .join(" · ")
    case "sent":
      return t("bill.from.sent", { day })
    case "given":
      return [
        t("bill.from.given", { at }),
        c.src.swapFor && t("bill.from.swapped", { name: c.src.swapFor }),
      ]
        .filter(Boolean)
        .join(" · ")
    case "out":
      return t("bill.from.out")
    case "extra":
      return [t("bill.from.extra", { day, by: shortName(c.src.by) }), c.src.why]
        .filter(Boolean)
        .join(" · ")
    default:
      return day
  }
}

/** One line of the bill's history, in words. */
export function historyText(
  t: TFunction,
  h: { kind: string; params?: Record<string, unknown> }
) {
  const p = { ...(h.params ?? {}) } as Record<string, unknown>
  for (const key of ["by", "decidedBy"])
    if (typeof p[key] === "string") p[key] = shortName(p[key] as string)
  if (typeof p.doctor === "string") p.doctor = doctorOf(p.doctor as string)
  if (typeof p.amount === "number")
    p.amount = `CDF ${money(p.amount as number)}`
  if (typeof p.key === "string" && p.key.startsWith("svc:"))
    p.name = t(`price.service.${p.key.slice(4)}`, { defaultValue: p.name })
  if (typeof p.method === "string") p.method = t(`bill.method.${p.method}`)
  if (h.kind === "opened" && !p.ticket) return t("bill.hist.openedPlain")
  return t(`bill.hist.${h.kind}`, p)
}
