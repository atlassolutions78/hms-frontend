import { useContext, useState } from "react"
import { Link } from "react-router"
import { Info, Search } from "lucide-react"
import { useTranslation } from "react-i18next"
import { ErrorNote } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { AuthContext } from "@/lib/auth"
import { errorText, patientNumber } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import { PaymentDialog } from "./payment-dialog"
import {
  IN_CARE,
  TO_PAY,
  forText,
  isCashier,
  money,
  monthName,
  payerText,
  cdf,
  statusTone,
  useBills,
  type BillRow,
  type ClaimSummary,
} from "./billing"
import { longDay, rowSub, dueSub } from "./bill-text"

const TABS = ["pay", "care", "paid", "claims"] as const
type Tab = (typeof TABS)[number]

const tabOf = (b: BillRow): Tab =>
  TO_PAY.includes(b.status)
    ? "pay"
    : IN_CARE.includes(b.status)
      ? "care"
      : "paid"

const ORDER = ["overdue", "part", "ready"]

/** /billing/bills: who has a bill to settle, and the insurers' claims. */
export function BillsPage() {
  const { t, i18n } = useTranslation()
  usePageTitle(t("nav.billing.bills"))
  const auth = useContext(AuthContext)
  const cashier = isCashier(auth)
  const bills = useBills()
  const [tab, setTab] = useState<Tab>("pay")
  const [search, setSearch] = useState("")
  const [paying, setPaying] = useState<BillRow>()

  const needle = search.trim().toLowerCase()
  const every = bills.data?.rows ?? []
  const matching = every.filter(
    (b) =>
      !needle ||
      b.patientName.toLowerCase().includes(needle) ||
      patientNumber(b.patientNumber).toLowerCase().includes(needle) ||
      String(b.patientNumber) === needle.replace(/^0+/, "") ||
      b.number.toLowerCase().includes(needle) ||
      (b.ticket ?? "").toLowerCase().includes(needle)
  )
  const byTab = (which: Tab) =>
    matching
      .filter((b) => tabOf(b) === which)
      .sort((a, b) =>
        which === "pay"
          ? ORDER.indexOf(a.status) - ORDER.indexOf(b.status) ||
            (a.closedAt ?? "").localeCompare(b.closedAt ?? "")
          : which === "paid"
            ? (b.lastPaidAt ?? "").localeCompare(a.lastPaidAt ?? "")
            : a.openedAt.localeCompare(b.openedAt)
      )
  const claims = (bills.data?.claims ?? []).filter(
    (c) =>
      c.bills > 0 &&
      (!needle || t(`bill.payer.${c.insurer}`).toLowerCase().includes(needle))
  )
  const count = (which: Tab) =>
    which === "claims" ? claims.length : byTab(which).length

  const f = bills.data?.figures
  const owed = (f?.insurers ?? []).filter((i) => i.amount > 0)

  if (bills.error) return <ErrorNote>{errorText(bills.error)}</ErrorNote>

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {longDay(i18n.language)}
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">
            {t("bill.list.heading")}
          </h2>
        </div>
        <label className="flex h-11 min-w-[min(340px,100%)] items-center gap-2 rounded-full border bg-card px-4">
          <Search className="size-4 text-muted-foreground" aria-hidden />
          <span className="sr-only">{t("bill.list.find")}</span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("bill.list.search")}
            className="flex-1 bg-transparent text-sm outline-none"
          />
        </label>
      </div>

      <section
        aria-label={t("bill.list.today")}
        className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3"
      >
        <div className="flex flex-col gap-1 rounded-[18px] border-t-4 border-brand-gold bg-brand-700 p-4 text-brand-canvas">
          <span className="text-xs text-brand-canvas/75">
            {t("bill.list.collected")}
          </span>
          <span className="text-[22px] font-semibold tabular-nums">
            {cdf(f?.collected ?? 0)}
          </span>
          <span className="text-xs text-brand-gold">
            {f?.collectedCount
              ? t("bill.till.receiptsN", { count: f.collectedCount })
              : t("bill.list.nothingYet")}
          </span>
        </div>
        <Figure
          label={t("bill.list.billed")}
          value={cdf(f?.billed ?? 0)}
          sub={t("bill.list.billsN", { count: f?.billedCount ?? 0 })}
        />
        <Figure
          label={t("bill.list.owe")}
          value={cdf(f?.owe ?? 0)}
          sub={t("bill.list.readyN", { count: f?.oweCount ?? 0 })}
        />
        <Figure
          label={t("bill.list.insurersOwe")}
          value={cdf(owed.reduce((n, i) => n + i.amount, 0))}
          sub={
            owed
              .map(
                (i) => `${t(`bill.payer.${i.insurer}Short`)} ${money(i.amount)}`
              )
              .join(" · ") || "—"
          }
        />
      </section>

      <section className="flex flex-col gap-3 rounded-[20px] border bg-card p-5">
        <div
          role="tablist"
          aria-label={t("nav.billing.bills")}
          className="flex flex-wrap gap-1.5"
        >
          {TABS.map((id) => {
            const on = id === tab
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(id)}
                className={cn(
                  "inline-flex h-10 items-center gap-2 rounded-full border pr-2 pl-4 text-[13px]",
                  on
                    ? "border-primary bg-primary font-medium text-primary-foreground"
                    : "bg-card"
                )}
              >
                {t(`bill.tab.${id}`)}
                <span
                  className={cn(
                    "inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold",
                    on
                      ? "bg-brand-gold text-brand-800"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  {count(id)}
                </span>
              </button>
            )
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          {t(`bill.tabHint.${tab}`)}
        </p>

        {bills.isPending && <ProgressBar />}
        {!bills.isPending && !count(tab) && (
          <p className="border-t px-1 py-4 text-sm text-muted-foreground">
            {t(needle ? "bill.list.noMatch" : `bill.empty.${tab}`)}
          </p>
        )}

        {count(tab) > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-[13px]">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="p-2 font-medium">{t("bill.col.patient")}</th>
                  <th className="p-2 font-medium">{t("bill.col.for")}</th>
                  <th className="p-2 font-medium">{t("bill.col.payer")}</th>
                  <th className="p-2 text-right font-medium">
                    {t("bill.col.total")}
                  </th>
                  <th className="p-2 text-right font-medium">
                    {t(
                      tab === "claims"
                        ? "bill.col.insurerPart"
                        : "bill.col.patientPart"
                    )}
                  </th>
                  <th className="p-2 font-medium">{t("bill.col.status")}</th>
                  <th className="p-2">
                    <span className="sr-only">{t("bill.col.action")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {tab === "claims"
                  ? claims.map((c) => <ClaimLine key={c.insurer} claim={c} />)
                  : byTab(tab).map((b) => (
                      <BillLine
                        key={b.id}
                        bill={b}
                        cashier={cashier}
                        onPay={() => setPaying(b)}
                      />
                    ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="flex items-start gap-2.5 px-1 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{t("bill.list.footnote")}</span>
      </div>

      {paying && (
        <PaymentDialog bill={paying} onClose={() => setPaying(undefined)} />
      )}
    </div>
  )
}

function BillLine({
  bill: b,
  cashier,
  onPay,
}: {
  bill: BillRow
  cashier: boolean
  onPay: () => void
}) {
  const { t, i18n } = useTranslation()
  const toPay = TO_PAY.includes(b.status)
  const stay = b.kind === "stay" && IN_CARE.includes(b.status)
  const action = cashier && toPay ? "pay" : cashier && stay ? "deposit" : "open"
  return (
    <tr className="border-t border-border/60">
      <td className="px-2 py-3">
        <div className="font-medium">
          {[rankLabel(b.rank), b.patientName].filter(Boolean).join(" ")}
        </div>
        <div className="text-xs whitespace-nowrap text-muted-foreground">
          {patientNumber(b.patientNumber)} · {b.number}
        </div>
      </td>
      <td className="px-2 py-3">
        <div>{forText(t, b)}</div>
        <div className="text-xs text-muted-foreground">
          {rowSub(t, i18n.language, b)}
        </div>
      </td>
      <td className="px-2 py-3">
        <PayerChip payer={b.payer} share={b.share} />
      </td>
      <td className="px-2 py-3 text-right whitespace-nowrap tabular-nums">
        {cdf(b.total)}
      </td>
      <td className="px-2 py-3 text-right whitespace-nowrap tabular-nums">
        <div className="font-semibold">
          {cdf(toPay ? b.due : b.status === "paid" ? b.patientPart : b.due)}
        </div>
        <div className="text-xs text-muted-foreground">{dueSub(t, b)}</div>
      </td>
      <td className="px-2 py-3">
        <StatusChip status={b.status} />
        {b.discountWaiting && (
          <div className="mt-1 text-[11px] text-[#8a7a45] dark:text-brand-gold">
            {t("bill.discountWaitingShort")}
          </div>
        )}
      </td>
      <td className="px-2 py-3 text-right">
        {action === "open" ? (
          <Button
            variant="outline"
            size="sm"
            className="rounded-full"
            nativeButton={false}
            render={<Link to={`/billing/bills/${b.id}`} />}
          >
            {t("bill.action.open")}
          </Button>
        ) : (
          <span className="inline-flex gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full"
              nativeButton={false}
              render={<Link to={`/billing/bills/${b.id}`} />}
            >
              {t("bill.action.view")}
            </Button>
            <Button
              size="sm"
              variant={action === "pay" ? "default" : "outline"}
              className="rounded-full"
              onClick={onPay}
            >
              {t(action === "pay" ? "bill.action.pay" : "bill.action.deposit")}
            </Button>
          </span>
        )}
      </td>
    </tr>
  )
}

function ClaimLine({ claim: c }: { claim: ClaimSummary }) {
  const { t, i18n } = useTranslation()
  return (
    <tr className="border-t border-border/60">
      <td className="px-2 py-3">
        <div className="font-medium">{t(`bill.payer.${c.insurer}`)}</div>
        <div className="text-xs text-muted-foreground">
          {t("bill.billsCount", { count: c.bills })} ·{" "}
          {monthName(c.month, i18n.language)}
        </div>
      </td>
      <td className="px-2 py-3">
        <div>{t("bill.claim.toClaim")}</div>
        <div className="text-xs text-muted-foreground">
          {c.toCheck > 0
            ? t("bill.claim.toCheckN", { count: c.toCheck })
            : t("bill.claim.allSet")}
        </div>
      </td>
      <td className="px-2 py-3">
        <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-brand-800 dark:text-brand-canvas">
          {t(`bill.payer.${c.insurer}Short`)}
        </span>
      </td>
      <td className="px-2 py-3 text-right whitespace-nowrap tabular-nums">
        {cdf(c.total)}
      </td>
      <td className="px-2 py-3 text-right whitespace-nowrap tabular-nums">
        <div className="font-semibold">{cdf(c.part)}</div>
        <div className="text-xs text-muted-foreground">
          {t(`bill.claim.status.${c.status}`)}
        </div>
      </td>
      <td className="px-2 py-3">
        <span
          className={cn(
            "rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap",
            c.status === "open"
              ? "bg-brand-gold/25 text-brand-800 dark:text-brand-gold"
              : "bg-muted text-muted-foreground"
          )}
        >
          {t(`bill.claim.chip.${c.status}`)}
        </span>
      </td>
      <td className="px-2 py-3 text-right">
        <Button
          variant="outline"
          size="sm"
          className="rounded-full"
          nativeButton={false}
          render={<Link to={`/billing/claims/${c.insurer}/${c.month}`} />}
        >
          {t(
            c.status === "open" ? "bill.action.claim" : "bill.action.openClaim"
          )}
        </Button>
      </td>
    </tr>
  )
}

export function PayerChip({ payer, share }: { payer: string; share: number }) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap",
        payer === "private"
          ? "border bg-card"
          : "bg-muted text-brand-800 dark:text-brand-canvas"
      )}
    >
      {payerText(t, payer, share)}
    </span>
  )
}

export function StatusChip({ status }: { status: BillRow["status"] }) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap",
        statusTone(status)
      )}
    >
      {t(`bill.status.${status}`)}
    </span>
  )
}

function Figure({
  label,
  value,
  sub,
}: {
  label: string
  value: string
  sub: string
}) {
  return (
    <div className="flex flex-col gap-1 rounded-[18px] border bg-card p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-[22px] font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted-foreground">{sub}</span>
    </div>
  )
}
