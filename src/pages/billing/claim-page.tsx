import { useContext, useState } from "react"
import { Link, useParams } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { Check, Download, Search } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { BackButton } from "@/components/back-button"
import { ErrorNote, Field } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { AuthContext } from "@/lib/auth"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import { shortName } from "@/pages/diagnostics/diagnostics"
import {
  downloadCsv,
  isCashier,
  money,
  monthName,
  refreshBilling,
  cdf,
  shortDay,
  useClaim,
  type Claim,
} from "./billing"

const FIRST = 7

/** /billing/claims/:insurer/:month: one insurer's share for one month. */
export function ClaimPage() {
  const { insurer = "", month = "" } = useParams()
  const { t, i18n } = useTranslation()
  const claim = useClaim(insurer, month)
  usePageTitle(
    t("bill.claim.title", {
      insurer: t(`bill.payer.${insurer}Short`),
      month: monthName(month, i18n.language),
    })
  )
  return (
    <div className="flex flex-col gap-5">
      <BackButton to="/billing/bills">{t("bill.back")}</BackButton>
      {claim.isPending && <ProgressBar />}
      {claim.error && <ErrorNote>{errorText(claim.error)}</ErrorNote>}
      {claim.data && <ClaimBody claim={claim.data} />}
    </div>
  )
}

function ClaimBody({ claim: c }: { claim: Claim }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const auth = useContext(AuthContext)
  const cashier = isCashier(auth)
  const [search, setSearch] = useState("")
  const [all, setAll] = useState(false)
  const [paying, setPaying] = useState(false)
  const [busy, setBusy] = useState(false)

  const short = t(`bill.payer.${c.insurer}Short`)
  const month = monthName(c.month, i18n.language)
  const step = c.status === "open" ? 0 : c.status === "sent" ? 1 : 2
  const needle = search.trim().toLowerCase()
  const matching = c.rows.filter(
    (r) =>
      !needle ||
      r.patientName.toLowerCase().includes(needle) ||
      r.number.toLowerCase().includes(needle) ||
      (r.serviceNumber ?? "").toLowerCase().includes(needle)
  )
  const shown = all || needle ? matching : matching.slice(0, FIRST)
  const opd = c.rows.length - c.stays

  async function send() {
    setBusy(true)
    try {
      await api(`billing/claims/${c.insurer}/${c.month}/send`, {})
      refreshBilling(queryClient)
      toast.success(t("bill.claim.sentToast", { insurer: short }))
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  function exportCsv() {
    downloadCsv(`${c.number}.csv`, [
      [
        t("bill.col.bill"),
        t("bill.col.patient"),
        t("bill.col.serviceNo"),
        t("bill.col.for"),
        t("bill.col.closed"),
        t("bill.col.total"),
        t("bill.claim.partCol", { insurer: short, share: c.share }),
      ],
      ...c.rows.map((r) => [
        r.number,
        [rankLabel(r.rank), r.patientName].filter(Boolean).join(" "),
        r.serviceNumber ?? "",
        t(r.kind === "stay" ? "bill.claim.stayN" : "bill.claim.opd", {
          count: r.nights,
        }),
        r.closedAt?.slice(0, 10) ?? "",
        r.total,
        r.part,
      ]),
      ["", "", "", "", "", c.total, c.part],
    ])
  }

  const steps = [
    { label: t("bill.claim.step.gather"), sub: t("bill.claim.step.gatherSub") },
    {
      label: t("bill.claim.step.sent", { insurer: short }),
      sub: c.sentAt
        ? t("bill.claim.step.sentSub", {
            day: shortDay(c.sentAt, i18n.language),
            by: shortName(c.sentBy),
          })
        : t("bill.claim.step.locks"),
    },
    {
      label: t("bill.claim.step.paid", { insurer: short }),
      sub: c.paidAt
        ? t("bill.claim.step.paidSub", { amount: cdf(c.paidAmount ?? 0) })
        : t("bill.claim.step.record"),
    },
  ]

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {t(`bill.payer.${c.insurer}`)} ·{" "}
            {t("bill.claim.number", { number: c.number })}
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">
            {t("bill.claim.title", { insurer: short, month })}
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-[42px] rounded-full"
            disabled={!c.rows.length}
            onClick={exportCsv}
          >
            <Download className="size-4" aria-hidden />
            {t("bill.claim.export", { insurer: short })}
          </Button>
          {cashier && step === 0 && (
            <Button
              className="h-[42px] rounded-full font-semibold"
              disabled={busy || !c.rows.length}
              onClick={send}
            >
              {t("bill.claim.markSent")}
            </Button>
          )}
          {cashier && step === 1 && (
            <Button
              className="h-[42px] rounded-full font-semibold"
              onClick={() => setPaying(true)}
            >
              {t("bill.claim.recordPayment", { insurer: short })}
            </Button>
          )}
        </div>
      </div>

      <ol
        aria-label={t("bill.claim.steps")}
        className="grid gap-3 sm:grid-cols-3"
      >
        {steps.map((s, i) => {
          const done = i < step || step === 2
          const now = i === step && step !== 2
          return (
            <li
              key={i}
              aria-current={now ? "step" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-[18px] bg-card px-4 py-3.5",
                now ? "border-[1.5px] border-primary" : "border"
              )}
            >
              <span
                className={cn(
                  "flex size-[30px] shrink-0 items-center justify-center rounded-full text-[13px] font-semibold",
                  done
                    ? "bg-primary text-primary-foreground"
                    : now
                      ? "bg-brand-gold text-brand-800"
                      : "bg-muted text-muted-foreground"
                )}
              >
                {done ? <Check className="size-4" aria-hidden /> : i + 1}
              </span>
              <span className="flex flex-col">
                <span className="text-sm font-semibold">{s.label}</span>
                <span className="text-xs text-muted-foreground">{s.sub}</span>
              </span>
            </li>
          )
        })}
      </ol>

      <section
        aria-label={t("bill.claim.totals")}
        className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3"
      >
        <div className="flex flex-col gap-1 rounded-[18px] border-t-4 border-brand-gold bg-brand-700 p-4 text-brand-canvas">
          <span className="text-xs text-brand-canvas/75">
            {t("bill.claim.owesFor", { insurer: short, month })}
          </span>
          <span className="text-[22px] font-semibold tabular-nums">
            {cdf(c.part)}
          </span>
          <span className="text-xs text-brand-gold">
            {t("bill.claim.shareOf", { share: c.share, total: cdf(c.total) })}
          </span>
        </div>
        <Box
          label={t("bill.claim.bills")}
          value={String(c.rows.length)}
          sub={[
            t("bill.claim.opdN", { count: opd }),
            t("bill.claim.staysN", { count: c.stays }),
          ].join(" · ")}
        />
        <Box
          label={t("bill.claim.toCheck")}
          value={String(c.toCheck)}
          sub={c.toCheck ? t("bill.claim.missingSn") : t("bill.claim.allSet")}
          red={c.toCheck > 0}
        />
        <Box
          label={t("bill.claim.owedBefore", { insurer: short })}
          value={cdf(c.owedBefore)}
          sub={
            c.lastPaid?.paidAt
              ? t("bill.claim.lastPaid", {
                  month: monthName(c.lastPaid.month, i18n.language),
                  day: shortDay(c.lastPaid.paidAt, i18n.language),
                })
              : "—"
          }
        />
      </section>

      <section className="flex flex-col gap-3 rounded-[20px] border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col">
            <h3 className="text-base font-semibold">
              {t("bill.claim.inThis")}
            </h3>
            <span className="text-xs text-muted-foreground">
              {step === 0
                ? t("bill.claim.inThisOpen", { insurer: short, month })
                : t("bill.claim.inThisLocked")}
            </span>
          </div>
          <label className="flex h-10 min-w-[min(260px,100%)] items-center gap-2 rounded-full border bg-card px-3.5">
            <Search className="size-4 text-muted-foreground" aria-hidden />
            <span className="sr-only">{t("bill.list.find")}</span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("bill.claim.search")}
              className="flex-1 bg-transparent text-[13px] outline-none"
            />
          </label>
        </div>
        {!shown.length ? (
          <p className="border-t px-1 py-4 text-sm text-muted-foreground">
            {t(needle ? "bill.list.noMatch" : "bill.claim.empty")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-[13px]">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="p-2 font-medium">{t("bill.col.bill")}</th>
                  <th className="p-2 font-medium">{t("bill.col.patient")}</th>
                  <th className="p-2 font-medium">{t("bill.col.serviceNo")}</th>
                  <th className="p-2 font-medium">{t("bill.col.for")}</th>
                  <th className="p-2 font-medium">{t("bill.col.closed")}</th>
                  <th className="p-2 text-right font-medium">
                    {t("bill.col.total")}
                  </th>
                  <th className="p-2 text-right font-medium">
                    {t("bill.claim.partCol", {
                      insurer: short,
                      share: c.share,
                    })}
                  </th>
                  <th className="p-2 font-medium">{t("bill.col.check")}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className="border-t border-border/60">
                    <td className="px-2 py-2.5">
                      <Link
                        to={`/billing/bills/${r.id}`}
                        className="font-medium text-primary hover:underline"
                      >
                        {r.number}
                      </Link>
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="font-medium">
                        {[rankLabel(r.rank), r.patientName]
                          .filter(Boolean)
                          .join(" ")}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {t(
                          r.member ? "bill.claim.member" : "bill.claim.family"
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 tabular-nums">
                      {r.serviceNumber || "—"}
                    </td>
                    <td className="px-2 py-2.5">
                      {t(
                        r.kind === "stay"
                          ? "bill.claim.stayN"
                          : "bill.claim.opd",
                        {
                          count: r.nights,
                        }
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-muted-foreground">
                      {shortDay(r.closedAt, i18n.language)}
                    </td>
                    <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums">
                      {cdf(r.total)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">
                      {cdf(r.part)}
                    </td>
                    <td className="px-2 py-2.5">
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap",
                          r.check
                            ? "bg-destructive/10 text-destructive"
                            : "bg-muted text-brand-800 dark:text-brand-canvas"
                        )}
                      >
                        {t(r.check ? "bill.claim.addSn" : "bill.claim.ready")}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!needle && matching.length > FIRST && (
          <span className="text-xs text-muted-foreground">
            {t("bill.claim.showing", {
              shown: shown.length,
              count: matching.length,
            })}{" "}
            ·{" "}
            <button
              type="button"
              className="text-primary hover:underline"
              onClick={() => setAll(!all)}
            >
              {t(all ? "bill.claim.showFewer" : "bill.claim.showAll")}
            </button>
          </span>
        )}
        {c.note && (
          <p className="rounded-xl bg-muted/60 px-3.5 py-2.5 text-xs">
            {t("bill.claim.noteFrom", { insurer: short })} {c.note}
          </p>
        )}
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <section className="flex flex-[1_1_420px] flex-col gap-1 rounded-[20px] border bg-card p-5">
          <h3 className="mb-1 text-base font-semibold">
            {t("bill.claim.earlier", { insurer: short })}
          </h3>
          {!c.earlier.length && (
            <span className="text-[13px] text-muted-foreground">
              {t("bill.claim.noEarlier")}
            </span>
          )}
          {c.earlier.map((e) => {
            const less = e.paidAt !== undefined && (e.paidAmount ?? 0) < e.part
            return (
              <Link
                key={e.month}
                to={`/billing/claims/${c.insurer}/${e.month}`}
                className="flex justify-between gap-3 border-t border-border/60 py-2.5 text-[13px] hover:bg-muted/40"
              >
                <span className="flex flex-col">
                  <span className="font-medium">
                    {monthName(e.month, i18n.language, true)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t("bill.billsCount", { count: e.bills })} ·{" "}
                    {t("bill.claim.sentOn", {
                      day: shortDay(e.sentAt, i18n.language),
                    })}
                  </span>
                </span>
                <span className="flex flex-col items-end">
                  <span className="font-medium tabular-nums">
                    {cdf(e.paidAmount ?? e.part)}
                  </span>
                  <span
                    className={cn(
                      "text-xs",
                      less
                        ? "text-[#8a7a45] dark:text-brand-gold"
                        : e.paidAt
                          ? "text-muted-foreground"
                          : "text-destructive"
                    )}
                  >
                    {e.paidAt
                      ? less
                        ? t("bill.claim.paidLess", {
                            day: shortDay(e.paidAt, i18n.language),
                            amount: money(e.part - (e.paidAmount ?? 0)),
                          })
                        : t("bill.claim.paidOn", {
                            day: shortDay(e.paidAt, i18n.language),
                          })
                      : t("bill.claim.notPaid")}
                  </span>
                </span>
              </Link>
            )
          })}
        </section>
        <p className="flex-[1_1_320px] text-xs text-muted-foreground">
          {t("bill.claim.footnote")}
        </p>
      </div>

      {paying && <PaidDialog claim={c} onClose={() => setPaying(false)} />}
    </>
  )
}

function Box({
  label,
  value,
  sub,
  red,
}: {
  label: string
  value: string
  sub: string
  red?: boolean
}) {
  return (
    <div className="flex flex-col gap-1 rounded-[18px] border bg-card p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span
        className={cn(
          "text-[22px] font-semibold tabular-nums",
          red && "text-destructive"
        )}
      >
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{sub}</span>
    </div>
  )
}

function PaidDialog({
  claim: c,
  onClose,
}: {
  claim: Claim
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const short = t(`bill.payer.${c.insurer}Short`)
  const [amount, setAmount] = useState(String(c.part))
  const [note, setNote] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const n = Number(amount) || 0
  const less = n < c.part

  async function save() {
    setPending(true)
    setError("")
    try {
      await api(`billing/claims/${c.insurer}/${c.month}/paid`, {
        amount: n,
        note,
      })
      refreshBilling(queryClient)
      toast.success(
        t("bill.claim.paidToast", { insurer: short, amount: cdf(n) })
      )
      onClose()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("bill.claim.recordPayment", { insurer: short })}
          </DialogTitle>
          <DialogDescription>
            {t("bill.claim.title", {
              insurer: short,
              month: monthName(c.month, i18n.language),
            })}{" "}
            · {t("bill.claim.claimed", { amount: cdf(c.part) })}
          </DialogDescription>
        </DialogHeader>
        <Field label={t("bill.claim.received")}>
          <Input
            className="border-input bg-card"
            inputMode="numeric"
            value={amount ? money(Number(amount)) : ""}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
          />
        </Field>
        {less && amount !== "" && (
          <p className="rounded-xl bg-brand-gold/20 px-3.5 py-2.5 text-xs">
            {t("bill.claim.lessBy", { amount: cdf(c.part - n) })}
          </p>
        )}
        <Field
          label={t(less ? "bill.claim.whichRefused" : "bill.claim.noteLabel")}
        >
          <Textarea
            className="border-input bg-card"
            rows={2}
            placeholder={t("bill.claim.noteExample")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        {error && <ErrorNote>{error}</ErrorNote>}
        <DialogFooter>
          <Button variant="outline" className="rounded-full" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            className="rounded-full"
            disabled={pending || amount === "" || (less && !note.trim())}
            onClick={save}
          >
            {t("bill.claim.recordIt")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
