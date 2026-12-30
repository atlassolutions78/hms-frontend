import { useContext, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Info, Search } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { AuthContext } from "@/lib/auth"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { PRICES_SINCE } from "@/lib/prices"
import { cn } from "@/lib/utils"
import { shortName } from "@/pages/diagnostics/diagnostics"
import {
  chargeName,
  isCashier,
  money,
  refreshBilling,
  usePrices,
  type PriceItem,
} from "./billing"
import { unitLabel } from "@/lib/departments"

const TABS = [
  "consult",
  "lab",
  "img",
  "med",
  "ward",
  "svc",
  "insurers",
] as const
type Tab = (typeof TABS)[number]

/** "1 Sep 2026". */
const dayText = (iso: string, language: string) =>
  new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Kigali",
  }).format(new Date(iso))

/** /billing/prices: what each thing costs, and each insurer's share. */
export function PricesPage() {
  const { t, i18n } = useTranslation()
  usePageTitle(t("nav.billing.prices"))
  const auth = useContext(AuthContext)
  const canEdit = isCashier(auth)
  const queryClient = useQueryClient()
  const prices = usePrices()
  const [tab, setTab] = useState<Tab>("lab")
  const [search, setSearch] = useState("")
  /** Unsaved prices by key, and shares by insurer, as typed. */
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [shares, setShares] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)

  if (prices.error) return <ErrorNote>{errorText(prices.error)}</ErrorNote>
  if (prices.isPending) return <ProgressBar />

  const { items, wards, insurers } = prices.data
  const nameOf = (i: PriceItem) =>
    i.group === "consult" ? i.name : chargeName(t, i)
  const needle = search.trim().toLowerCase()
  const inTab = (g: Tab) => items.filter((i) => i.group === g)
  const counts: Record<Tab, number> = {
    consult: inTab("consult").length,
    lab: inTab("lab").length,
    img: inTab("img").length,
    med: inTab("med").length,
    ward: wards.length,
    svc: inTab("svc").length,
    insurers: insurers.length,
  }

  // Searching looks through every kind at once.
  const rows = needle
    ? items.filter((i) => nameOf(i).toLowerCase().includes(needle))
    : tab === "ward" || tab === "insurers"
      ? []
      : inTab(tab)

  const changed = items.filter(
    (i) =>
      edits[i.key] !== undefined &&
      Number(edits[i.key]) !== i.price &&
      edits[i.key] !== ""
  )
  const changedShares = insurers.filter(
    (i) =>
      shares[i.id] !== undefined &&
      shares[i.id] !== "" &&
      Number(shares[i.id]) !== i.share
  )
  const badShare = changedShares.some((i) => Number(shares[i.id]) > 100)
  const dirty = changed.length + changedShares.length

  function groupText(i: PriceItem) {
    if (i.group === "consult") return t("price.opd")
    if (i.group === "lab" || i.group === "img")
      return i.sub ? t(`diag.group.${i.sub}`, { defaultValue: i.sub }) : ""
    if (i.group === "med")
      return i.form ? t(`pharm.form.${i.form}`, { defaultValue: i.form }) : ""
    return i.sub ? t(`price.svcGroup.${i.sub}`, { defaultValue: i.sub }) : ""
  }

  function changedText(i: PriceItem) {
    const pending =
      edits[i.key] !== undefined && Number(edits[i.key]) !== i.price
    if (pending) return t("price.changedNow", { was: money(i.price) })
    const day = dayText(i.changedAt, i18n.language)
    const parts = [
      i.changedAt === PRICES_SINCE || !i.changedBy
        ? day
        : t("price.changedBy", { day, by: shortName(i.changedBy) }),
    ]
    if (i.was !== undefined) parts.push(t("price.was", { price: money(i.was) }))
    if (i.price === 0) parts.push(t("price.free"))
    return parts.join(" · ")
  }

  function summary() {
    if (dirty === 1 && changed.length === 1) {
      const i = changed[0]
      return t("price.bar.one", {
        name: nameOf(i),
        from: money(i.price),
        to: money(Number(edits[i.key])),
      })
    }
    if (dirty === 1)
      return t("price.bar.share", {
        insurer: t(`bill.payer.${changedShares[0].id}Short`),
        from: changedShares[0].share,
        to: shares[changedShares[0].id],
      })
    return t("price.bar.many", { count: dirty })
  }

  async function save() {
    setPending(true)
    try {
      await api("billing/prices", {
        changes: changed.map((i) => ({
          key: i.key,
          price: Number(edits[i.key]),
        })),
        insurers: changedShares.map((i) => ({
          id: i.id,
          share: Number(shares[i.id]),
        })),
      })
      refreshBilling(queryClient)
      await queryClient.refetchQueries({ queryKey: ["prices"] })
      setEdits({})
      setShares({})
      toast.success(t("price.saved", { count: dirty }))
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  const priceInput = (i: PriceItem) => {
    const typed = edits[i.key]
    const isChanged =
      typed !== undefined && typed !== "" && Number(typed) !== i.price
    return (
      <span className="inline-flex items-center gap-2">
        <input
          aria-label={t("price.priceOf", { name: nameOf(i) })}
          inputMode="numeric"
          readOnly={!canEdit}
          value={
            typed !== undefined
              ? typed === ""
                ? ""
                : money(Number(typed))
              : money(i.price)
          }
          onChange={(e) =>
            setEdits({
              ...edits,
              [i.key]: e.target.value.replace(/[^\d]/g, ""),
            })
          }
          className={cn(
            "h-9 w-[110px] rounded-full px-3 text-right text-[13px] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
            !canEdit
              ? "border border-border/60 bg-muted/60 text-muted-foreground"
              : isChanged
                ? "border-[1.5px] border-brand-gold bg-card"
                : "border border-input bg-card"
          )}
        />
        {isChanged && (
          <span className="text-xs whitespace-nowrap text-[#8a7a45] dark:text-brand-gold">
            {t("price.wasShort", { price: money(i.price) })}
          </span>
        )}
      </span>
    )
  }

  const cols = needle
    ? ["price.col.item", "price.col.kind"]
    : [`price.col1.${tab}`, `price.col2.${tab}`]

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {t("price.sub")}
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">
            {t("price.heading")}
          </h2>
        </div>
        <label className="flex h-11 min-w-[min(300px,100%)] items-center gap-2 rounded-full border bg-card px-4">
          <Search className="size-4 text-muted-foreground" aria-hidden />
          <span className="sr-only">{t("price.find")}</span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("price.search")}
            className="flex-1 bg-transparent text-sm outline-none"
          />
        </label>
      </div>

      <section className="flex flex-col gap-3 rounded-[20px] border bg-card p-5">
        <div
          role="tablist"
          aria-label={t("price.kinds")}
          className="flex flex-wrap gap-1.5"
        >
          {TABS.map((id) => {
            const on = id === tab && !needle
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => {
                  setTab(id)
                  setSearch("")
                }}
                className={cn(
                  "inline-flex h-10 items-center gap-2 rounded-full border pr-2 pl-4 text-[13px]",
                  on
                    ? "border-primary bg-primary font-medium text-primary-foreground"
                    : "bg-card"
                )}
              >
                {t(`price.tab.${id}`)}
                <span
                  className={cn(
                    "inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold",
                    on
                      ? "bg-brand-gold text-brand-800"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  {counts[id]}
                </span>
              </button>
            )
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          {needle ? t("price.searchHint") : t(`price.hint.${tab}`)}
        </p>

        {!needle && tab === "insurers" ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-[13px]">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="p-2 font-medium">{t("price.ins.insurer")}</th>
                  <th className="p-2 font-medium">{t("price.ins.who")}</th>
                  <th className="w-[140px] p-2 font-medium">
                    {t("price.ins.pays")}
                  </th>
                  <th className="p-2 font-medium">{t("price.ins.needs")}</th>
                  <th className="p-2 font-medium">{t("price.ins.claims")}</th>
                </tr>
              </thead>
              <tbody>
                {insurers.map((i) => {
                  const typed = shares[i.id]
                  const isChanged =
                    typed !== undefined &&
                    typed !== "" &&
                    Number(typed) !== i.share
                  return (
                    <tr key={i.id} className="border-t border-border/60">
                      <td className="px-2 py-2.5 font-medium">
                        {t(`bill.payer.${i.id}`)}
                      </td>
                      <td className="px-2 py-2.5 text-muted-foreground">
                        {t(`price.ins.whoIs.${i.id}`)}
                      </td>
                      <td className="px-2 py-2.5">
                        {i.id === "private" ? (
                          <span className="text-muted-foreground">0%</span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <input
                              aria-label={t("price.ins.shareOf", {
                                insurer: t(`bill.payer.${i.id}Short`),
                              })}
                              inputMode="numeric"
                              readOnly={!canEdit}
                              value={typed ?? String(i.share)}
                              onChange={(e) =>
                                setShares({
                                  ...shares,
                                  [i.id]: e.target.value
                                    .replace(/[^\d]/g, "")
                                    .slice(0, 3),
                                })
                              }
                              className={cn(
                                "h-9 w-16 rounded-full px-3 text-right text-[13px] tabular-nums outline-none",
                                !canEdit
                                  ? "border border-border/60 bg-muted/60 text-muted-foreground"
                                  : isChanged
                                    ? "border-[1.5px] border-brand-gold bg-card"
                                    : "border border-input bg-card",
                                Number(typed) > 100 && "border-destructive"
                              )}
                            />
                            %
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2.5">
                        {t(`price.ins.needsIs.${i.id}`)}
                      </td>
                      <td className="px-2 py-2.5 text-muted-foreground">
                        {i.id === "private" ? "—" : t("price.ins.monthly")}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-[13px]">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="p-2 font-medium">{t(cols[0])}</th>
                  <th className="p-2 font-medium">{t(cols[1])}</th>
                  <th className="w-[190px] p-2 font-medium">
                    {t("price.col.price")}
                  </th>
                  <th className="p-2 font-medium">{t("price.col.changed")}</th>
                </tr>
              </thead>
              <tbody>
                {!needle &&
                  tab === "ward" &&
                  wards.map((w) => (
                    <tr key={w.id} className="border-t border-border/60">
                      <td className="px-2 py-2.5 font-medium">
                        {unitLabel(w.name)}
                      </td>
                      <td className="px-2 py-2.5 text-muted-foreground">
                        {unitLabel(w.where)}
                      </td>
                      <td className="px-2 py-2.5">
                        <input
                          aria-label={t("price.priceOf", { name: w.name })}
                          readOnly
                          value={money(w.price)}
                          className="h-9 w-[110px] rounded-full border border-border/60 bg-muted/60 px-3 text-right text-[13px] text-muted-foreground tabular-nums outline-none"
                        />
                      </td>
                      <td className="px-2 py-2.5 text-xs text-muted-foreground">
                        {t("price.setInWards")}
                      </td>
                    </tr>
                  ))}
                {rows.map((i) => (
                  <tr key={i.key} className="border-t border-border/60">
                    <td className="px-2 py-2.5 font-medium">{nameOf(i)}</td>
                    <td className="px-2 py-2.5 text-muted-foreground">
                      {needle ? t(`price.tab.${i.group}`) : groupText(i)}
                    </td>
                    <td className="px-2 py-2.5">{priceInput(i)}</td>
                    <td className="px-2 py-2.5 text-xs text-muted-foreground">
                      {changedText(i)}
                    </td>
                  </tr>
                ))}
                {needle && !rows.length && (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-2 py-4 text-sm text-muted-foreground"
                    >
                      {t("price.noMatch")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canEdit && dirty > 0 && (
        <div className="sticky bottom-4 flex flex-wrap items-center justify-between gap-3 rounded-[28px] bg-brand-700 py-3 pr-3 pl-5 text-brand-canvas shadow-lg">
          <span className="min-w-0 flex-[1_1_320px] text-[13px]">
            {summary()} {changed.length > 0 && t("price.bar.applies")}
            {changedShares.length > 0 && ` ${t("price.bar.sharesApply")}`}
          </span>
          <span className="flex gap-2">
            <Button
              variant="outline"
              className="rounded-full border-white/30 bg-transparent text-brand-canvas hover:bg-white/10 hover:text-brand-canvas"
              onClick={() => {
                setEdits({})
                setShares({})
              }}
            >
              {t("price.undo")}
            </Button>
            <Button
              className="rounded-full bg-brand-gold font-semibold text-brand-800 hover:bg-brand-gold/90"
              disabled={pending || badShare}
              onClick={save}
            >
              {t("price.save")}
            </Button>
          </span>
        </div>
      )}

      <div className="flex items-start gap-2.5 px-1 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{t(canEdit ? "price.footnote" : "price.footnoteRead")}</span>
      </div>
    </div>
  )
}
