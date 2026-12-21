import type { TFunction } from "i18next"
import { patientNumber } from "@/lib/hms-api"
import { rankLabel } from "@/lib/roster"
import { clock } from "@/pages/diagnostics/diagnostics"
import {
  chargeName,
  money,
  shortDay,
  type BillDetail,
  type Charge,
  type Payment,
  type Till,
  type TillPayment,
} from "./billing"

type T = TFunction

const GROUPS: Charge["group"][] = [
  "consult",
  "lab",
  "img",
  "ward",
  "med",
  "svc",
]

const escape = (s: string) =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!
  )

function open(title: string, body: string) {
  const win = window.open("", "_blank", "width=440,height=720")
  if (!win) return false
  win.document
    .write(`<!doctype html><html><head><meta charset="utf-8"><title>${escape(title)}</title><style>
    body{font-family:Poppins,system-ui,sans-serif;color:#1e241c;margin:0;padding:20px;font-size:12px}
    .paper{max-width:360px;margin:0 auto}
    h1{font-size:15px;margin:0}
    .muted{color:#5f665a}
    .row{display:flex;justify-content:space-between;gap:12px;padding:2px 0}
    .rule{border-top:1px dashed #b9c0b1;margin:10px 0}
    .total{font-weight:600}
    .band{background:#2f3d27;color:#f7f7f3;padding:8px 10px;display:flex;justify-content:space-between;align-items:baseline;margin:10px 0}
    .band b{font-size:15px}
    table{width:100%;border-collapse:collapse}
    td{padding:3px 0;vertical-align:top}
    td.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
    .center{text-align:center}
    @media print{body{padding:0}}
  </style></head><body><div class="paper">${body}</div><script>window.onload=()=>{window.print()}</script></body></html>`)
  win.document.close()
  return true
}

function header(
  t: T,
  language: string,
  bill: BillDetail,
  title: string,
  number: string,
  at: string
) {
  const who = [rankLabel(bill.rank), bill.patientName].filter(Boolean).join(" ")
  return `
    <div class="center"><h1>${escape(t("bill.print.hospital"))}</h1><div class="muted">${escape(t("bill.print.cashier"))}</div></div>
    <div class="rule"></div>
    <div class="row"><b>${escape(title)}</b><b>${escape(number)}</b></div>
    <div class="row"><span class="muted">${escape(t("bill.print.date"))}</span><span>${escape(`${shortDay(at, language)}, ${clock(at)}`)}</span></div>
    <div class="row"><span class="muted">${escape(t("bill.print.patient"))}</span><span>${escape(who)}</span></div>
    <div class="row"><span class="muted">${escape(t("bill.print.number"))}</span><span>${escape(patientNumber(bill.patientNumber))}</span></div>
    <div class="row"><span class="muted">${escape(t("bill.print.bill"))}</span><span>${escape(bill.number)}</span></div>
    <div class="rule"></div>`
}

function groupLines(t: T, bill: BillDetail) {
  return GROUPS.map((g) => {
    const list = bill.charges.filter((c) => c.group === g && !c.free)
    if (!list.length) return ""
    const sum = list.reduce((n, c) => n + c.amount, 0)
    const count =
      g === "ward" ? list.reduce((n, c) => n + c.qty, 0) : list.length
    return `<div class="row"><span>${escape(t(`bill.receipt.${g}`, { count }))}</span><span>${money(sum)}</span></div>`
  }).join("")
}

function split(t: T, bill: BillDetail) {
  return `
    <div class="row total"><span>${escape(t("bill.split.total"))}</span><span>${money(bill.total)}</span></div>
    ${bill.insurerPart ? `<div class="row muted"><span>${escape(t("bill.split.insurerPaysPct", { insurer: t(`bill.payer.${bill.payer}Short`), share: bill.share }))}</span><span>−${money(bill.insurerPart)}</span></div>` : ""}
    ${bill.discount ? `<div class="row muted"><span>${escape(t("bill.split.discount"))}</span><span>−${money(bill.discount)}</span></div>` : ""}
    <div class="row total"><span>${escape(t("bill.split.patientPart"))}</span><span>${money(bill.patientPart)}</span></div>`
}

/** The receipt for one payment. */
export function printReceipt(
  t: T,
  language: string,
  bill: BillDetail,
  payment: Payment
) {
  const balance = bill.due
  const method = t(`bill.method.${payment.method}`)
  const body = `
    ${header(t, language, bill, t("bill.print.receipt"), payment.receipt, payment.at)}
    ${groupLines(t, bill)}
    <div class="rule"></div>
    ${split(t, bill)}
    <div class="band"><span>${escape(t(payment.deposit ? "bill.print.depositIn" : "bill.print.paidIn", { method }))}</span><b>CDF ${money(payment.amount)}</b></div>
    ${payment.given ? `<div class="row"><span class="muted">${escape(t("bill.print.cashGiven"))}</span><span>${money(payment.given)}</span></div><div class="row"><span class="muted">${escape(t("bill.print.change"))}</span><span>${money(payment.given - payment.amount)}</span></div>` : ""}
    <div class="row total"><span>${escape(t("bill.print.balance"))}</span><span>${balance ? money(balance) : escape(t("bill.print.paidInFull"))}</span></div>
    <div class="rule"></div>
    <div class="center muted">${escape(t("bill.print.servedBy", { name: payment.by }))}</div>
    ${bill.followUpAt ? `<div class="center muted">${escape(t("bill.print.followUp", { when: `${shortDay(bill.followUpAt, language)}, ${clock(bill.followUpAt)}` }))}</div>` : ""}
    <div class="center" style="margin-top:8px">${escape(t("bill.print.getWell"))}</div>`
  return open(`${t("bill.print.receipt")} ${payment.receipt}`, body)
}

/** The whole bill, line by line. */
export function printBill(t: T, language: string, bill: BillDetail) {
  const rows = GROUPS.map((g) => {
    const list = bill.charges.filter((c) => c.group === g)
    if (!list.length) return ""
    return (
      `<tr><td colspan="2" class="muted" style="padding-top:8px;text-transform:uppercase;font-size:10px;letter-spacing:.06em">${escape(t(`bill.group.${g}`))}</td></tr>` +
      list
        .map(
          (c) =>
            `<tr><td>${escape(chargeName(t, c))}${c.qty > 1 ? ` × ${c.qty}` : ""}</td><td class="n">${c.free ? escape(t("bill.notCharged")) : money(c.amount)}</td></tr>`
        )
        .join("")
    )
  }).join("")
  const body = `
    ${header(t, language, bill, t("bill.print.bill"), bill.number, new Date().toISOString())}
    <table>${rows}</table>
    <div class="rule"></div>
    ${split(t, bill)}
    <div class="row"><span class="muted">${escape(t("bill.split.alreadyPaid"))}</span><span>${money(bill.paid)}</span></div>
    <div class="band"><span>${escape(t("bill.patientPaysNow"))}</span><b>CDF ${money(bill.due)}</b></div>`
  return open(`${t("bill.print.bill")} ${bill.number}`, body)
}

/** The day's summary when a till closes. */
export function printTill(
  t: T,
  language: string,
  till: Till,
  payments: TillPayment[]
) {
  const kept = payments.filter((p) => !p.cancelled)
  const diff = (till.counted ?? till.expected) - till.expected
  const row = (label: string, value: string, cls = "") =>
    `<div class="row ${cls}"><span>${escape(label)}</span><span>${escape(value)}</span></div>`
  const body = `
    <div class="center"><h1>${escape(t("bill.print.hospital"))}</h1><div class="muted">${escape(t("bill.print.cashier"))}</div></div>
    <div class="rule"></div>
    <div class="row"><b>${escape(t("bill.till.summary", { name: till.name }))}</b><b>${escape(shortDay(till.openedAt, language))}</b></div>
    ${row(t("bill.till.openedAt"), clock(till.openedAt), "muted")}
    ${till.closedAt ? row(t("bill.till.closedAt"), clock(till.closedAt), "muted") : ""}
    ${row(t("bill.till.cashier"), till.by, "muted")}
    <div class="rule"></div>
    <table>${payments
      .map(
        (p) =>
          `<tr><td>${clock(p.at)}</td><td>${escape(p.receipt)}</td><td class="n">${p.cancelled ? escape(t("bill.till.cancelledShort")) : money(p.amount)}</td></tr>`
      )
      .join("")}</table>
    <div class="rule"></div>
    ${row(t("bill.till.cashTaken"), money(till.cash), "total")}
    <div class="rule"></div>
    ${row(t("bill.till.float"), money(till.float))}
    ${row(t("bill.till.shouldBe"), money(till.expected), "total")}
    ${till.counted !== undefined ? row(t("bill.till.counted"), money(till.counted), "total") : ""}
    ${diff ? row(t(diff < 0 ? "bill.till.short" : "bill.till.over"), money(Math.abs(diff)), "total") : ""}
    ${till.reason ? `<div class="muted">${escape(till.reason)}</div>` : ""}
    <div class="rule"></div>
    <div class="muted">${escape(t("bill.till.receiptsN", { count: kept.length }))}</div>`
  return open(t("bill.till.summary", { name: till.name }), body)
}
