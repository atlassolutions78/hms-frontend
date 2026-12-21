import { Fragment, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Search } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { api, errorText } from "@/lib/hms-api"
import { expiryLabel } from "@/lib/medicines"
import { usePageTitle } from "@/lib/page-title"
import { cn } from "@/lib/utils"
import {
  REASONS,
  STOCK_KEYS,
  movementText,
  statusChip,
  whenText,
  unitCount,
  useDeliveries,
  useMedicine,
  useMedicines,
  type MedicineRow,
} from "./pharmacy"
import { ReceiveDialog } from "./receive-dialog"
import { AddItemDialog } from "./stock-dialogs"

const FILTERS = ["all", "low", "out", "expiring"] as const
type Filter = (typeof FILTERS)[number]

const TESTS: Record<Filter, (m: MedicineRow) => boolean> = {
  all: () => true,
  low: (m) => m.status === "low",
  out: (m) => m.status === "out",
  expiring: (m) => m.soon,
}

/** /pharmacy/stock: what is on the shelves, by medicine and batch. */
export function StockPage() {
  const { t, i18n } = useTranslation()
  usePageTitle(t("pharm.stock.title"))
  const medicines = useMedicines()
  const deliveries = useDeliveries("medicine")
  const [filter, setFilter] = useState<Filter>("all")
  const [search, setSearch] = useState("")
  const [open, setOpen] = useState("")
  const [receiving, setReceiving] = useState(false)
  const [adding, setAdding] = useState(false)

  const every = medicines.data ?? []
  const needle = search.trim().toLowerCase()
  const rows = every
    .filter(TESTS[filter])
    .filter((m) => !needle || m.name.toLowerCase().includes(needle))
  const out = every.filter(TESTS.out)
  const last = deliveries.data?.[0]

  if (medicines.error)
    return <ErrorNote>{errorText(medicines.error)}</ErrorNote>

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {t("pharm.stock.onList", { count: every.length })}
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">
            {t("pharm.stock.heading")}
          </h2>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="h-10 rounded-full"
            onClick={() => setAdding(true)}
          >
            {t("pharm.add.medicine")}
          </Button>
          <Button
            className="h-10 rounded-full"
            onClick={() => setReceiving(true)}
          >
            {t("pharm.receive.title")}
          </Button>
        </div>
      </div>

      <section
        aria-label={t("pharm.stock.glance")}
        className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3"
      >
        <Figure
          label={t("pharm.filter.out")}
          value={String(out.length)}
          tone="red"
          sub={t("pharm.stock.asked", {
            count: out.reduce((n, m) => n + m.asked, 0),
          })}
        />
        <Figure
          label={t("pharm.filter.low")}
          value={String(every.filter(TESTS.low).length)}
          sub={t("pharm.stock.orderSoon")}
        />
        <Figure
          label={t("pharm.filter.expiring")}
          value={String(every.reduce((n, m) => n + m.soonBatches, 0))}
          tone="gold"
          sub={t("pharm.stock.useFirst")}
        />
        <Figure
          label={t("pharm.stock.lastDelivery")}
          value={
            last
              ? new Intl.DateTimeFormat(i18n.language, {
                  day: "numeric",
                  month: "short",
                  timeZone: "Africa/Kigali",
                }).format(new Date(last.at))
              : "—"
          }
          sub={
            last
              ? `${t(`pharm.supplier.${last.supplier}`)} · ${t("pharm.stock.lines", { count: last.lines })}`
              : t("pharm.stock.noDelivery")
          }
        />
      </section>

      <section className="flex flex-col gap-3.5 rounded-[20px] border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label={t("pharm.stock.show")}
            className="flex flex-wrap gap-1.5"
          >
            {FILTERS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={id === filter}
                onClick={() => setFilter(id)}
                className={cn(
                  "h-9.5 rounded-full border px-3.5 text-[13px]",
                  id === filter
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card"
                )}
              >
                {t(`pharm.filter.${id}`)} · {every.filter(TESTS[id]).length}
              </button>
            ))}
          </div>
          <label className="flex h-10 min-w-[min(260px,100%)] items-center gap-2 rounded-full border bg-card px-3.5">
            <Search className="size-4 text-muted-foreground" aria-hidden />
            <span className="sr-only">{t("pharm.stock.find")}</span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("pharm.stock.search")}
              className="flex-1 bg-transparent text-[13px] outline-none"
            />
          </label>
        </div>

        {medicines.isPending && <ProgressBar />}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] border-separate border-spacing-0 overflow-clip text-[13px]">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th
                  scope="col"
                  className="w-[30%] border-b bg-muted/30 px-3 py-2.5 font-medium"
                >
                  {t("pharm.col.medicine")}
                </th>
                <th
                  scope="col"
                  className="w-[14%] border-b bg-muted/30 px-3 py-2.5 font-medium"
                >
                  {t("pharm.col.form")}
                </th>
                <th
                  scope="col"
                  className="w-[11%] border-b bg-muted/30 px-3 py-2.5 text-right font-medium"
                >
                  {t("pharm.col.onHand")}
                </th>
                <th
                  scope="col"
                  className="w-[11%] border-b bg-muted/30 px-3 py-2.5 text-right font-medium"
                >
                  {t("pharm.col.min")}
                </th>
                <th
                  scope="col"
                  className="w-[14%] border-b bg-muted/30 px-3 py-2.5 font-medium"
                >
                  {t("pharm.col.expiry")}
                </th>
                <th
                  scope="col"
                  className="w-[14%] border-b bg-muted/30 px-3 py-2.5 font-medium"
                >
                  {t("common.status")}
                </th>
                <th
                  scope="col"
                  className="w-[6%] border-b bg-muted/30 px-3 py-2.5"
                >
                  <span className="sr-only">{t("pharm.stock.open")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const on = m.id === open
                return (
                  <Fragment key={m.id}>
                    <tr className={cn(on && "bg-muted/40")}>
                      <td className="border-b px-3 py-3 font-semibold">
                        {m.name}
                      </td>
                      <td className="border-b px-3 py-3 text-muted-foreground">
                        {t(`pharm.form.${m.form}`)}
                      </td>
                      <td
                        className={cn(
                          "border-b px-3 py-3 text-right tabular-nums",
                          m.status === "out" &&
                            "font-semibold text-destructive",
                          m.status === "low" && "font-semibold"
                        )}
                      >
                        {m.onHand.toLocaleString("en")}
                      </td>
                      <td className="border-b px-3 py-3 text-right text-muted-foreground tabular-nums">
                        {m.min.toLocaleString("en")}
                      </td>
                      <td
                        className={cn(
                          "border-b px-3 py-3",
                          m.soon &&
                            "font-semibold text-[#8a7a45] dark:text-brand-gold"
                        )}
                      >
                        {m.nearestExpiry
                          ? expiryLabel(m.nearestExpiry, i18n.language)
                          : "—"}
                      </td>
                      <td className="border-b px-3 py-3">
                        <span className={statusChip(m.status)}>
                          {t(`pharm.stockStatus.${m.status}`)}
                        </span>
                      </td>
                      <td className="border-b px-3 py-3">
                        <Button
                          variant="outline"
                          size="icon-sm"
                          className="rounded-full"
                          aria-expanded={on}
                          aria-label={t("pharm.stock.details", {
                            name: m.name,
                          })}
                          onClick={() => setOpen(on ? "" : m.id)}
                        >
                          {on ? "−" : "+"}
                        </Button>
                      </td>
                    </tr>
                    {on && (
                      <tr>
                        <td colSpan={7} className="border-b bg-muted/20 p-0">
                          <MedicinePanel id={m.id} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
        {!medicines.isPending && !rows.length && (
          <span className="px-3 py-2 text-[13px] text-muted-foreground">
            {t("pharm.stock.noMatch")}
          </span>
        )}
      </section>

      {receiving && (
        <ReceiveDialog kind="medicine" onClose={() => setReceiving(false)} />
      )}
      {adding && (
        <AddItemDialog kind="medicine" onClose={() => setAdding(false)} />
      )}
    </div>
  )
}

/** A pick in a dropdown list opened inside the popover: its list sits
 *  outside the popover, so the popover must not take it as a click outside. */
function fromSelectList(event: Event | undefined) {
  const target = event?.target
  return (
    target instanceof Element && !!target.closest("[data-slot=select-content]")
  )
}

/** One medicine opened: its batches, what moved, and the stock changes. */
function MedicinePanel({ id }: { id: string }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const detail = useMedicine(id)
  const [mode, setMode] = useState<"" | "adjust" | "min">("")
  const [batchId, setBatchId] = useState("")
  const [counted, setCounted] = useState("")
  const [reason, setReason] = useState<string>(REASONS[0])
  const [note, setNote] = useState("")
  const [min, setMin] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  if (detail.error) return <ErrorNote>{errorText(detail.error)}</ErrorNote>
  if (!detail.data) return <ProgressBar />
  const m = detail.data
  const batch = m.batches.find((b) => b.id === (batchId || m.batches[0]?.id))
  const diff = batch && counted !== "" ? Number(counted) - batch.left : 0

  async function send(path: string, body: object, method?: "PATCH") {
    setPending(true)
    setError("")
    try {
      await api(path, body, method)
      for (const key of STOCK_KEYS)
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(t("pharm.adjust.done", { name: m.name }))
      setMode("")
      setCounted("")
      setNote("")
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-[17px] font-semibold">
            {m.name} · {t(`pharm.form.${m.form}`).toLowerCase()}
          </h3>
          <span className="text-xs text-muted-foreground">
            {t("pharm.stock.line", {
              onHand: m.onHand.toLocaleString("en"),
              min: m.min.toLocaleString("en"),
              weekly: (m.weekly || 0).toLocaleString("en"),
            })}
          </span>
        </div>
        <div className="flex gap-2">
          <Popover
            open={mode === "adjust"}
            onOpenChange={(next, details) => {
              if (!next && fromSelectList(details.event)) return
              setMode(next ? "adjust" : "")
              setError("")
            }}
          >
            <PopoverTrigger
              disabled={!m.batches.length}
              render={
                <Button variant="outline" size="sm" className="rounded-full" />
              }
            >
              {t("pharm.adjust.title")}
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 gap-3 rounded-2xl p-4">
              <span className="text-[13px] font-semibold">
                {t("pharm.adjust.title")}
              </span>
              {batch && (
                <>
                  <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                    {t("pharm.prepare.batch")}
                    <OptionSelect
                      className="border-input bg-card"
                      value={batch.id}
                      onChange={setBatchId}
                      options={m.batches.map((b) => ({
                        value: b.id,
                        label: `${b.batchNo} · ${b.left.toLocaleString("en")}`,
                      }))}
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                      {t("pharm.adjust.counted")}
                      <Input
                        className="border-input bg-card"
                        type="number"
                        min={0}
                        autoFocus
                        value={counted}
                        onChange={(e) => setCounted(e.target.value)}
                      />
                    </label>
                    <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                      {t("pharm.adjust.reason")}
                      <OptionSelect
                        className="border-input bg-card"
                        value={reason}
                        onChange={setReason}
                        options={REASONS.map((r) => ({
                          value: r,
                          label: t(`pharm.reason.${r}`),
                        }))}
                      />
                    </label>
                  </div>
                  <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                    {t("pharm.adjust.note")}
                    <Input
                      className="border-input bg-card"
                      value={note}
                      placeholder={t("pharm.adjust.noteHint")}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                  <span
                    className={cn(
                      "text-xs",
                      diff
                        ? "font-semibold text-destructive"
                        : "text-muted-foreground"
                    )}
                  >
                    {diff
                      ? t(
                          diff < 0
                            ? "pharm.adjust.fewerSaved"
                            : "pharm.adjust.moreSaved",
                          { count: Math.abs(diff) }
                        )
                      : t("pharm.adjust.savedWithName")}
                  </span>
                  {error && <ErrorNote>{error}</ErrorNote>}
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-full"
                      onClick={() => setMode("")}
                    >
                      {t("common.cancel")}
                    </Button>
                    <Button
                      size="sm"
                      className="rounded-full"
                      disabled={pending}
                      onClick={() =>
                        void send(`medicines/${m.id}/adjust`, {
                          batchId: batch.id,
                          counted,
                          reason,
                          note,
                        })
                      }
                    >
                      {t("pharm.adjust.save")}
                    </Button>
                  </div>
                </>
              )}
            </PopoverContent>
          </Popover>
          <Popover
            open={mode === "min"}
            onOpenChange={(next, details) => {
              if (!next && fromSelectList(details.event)) return
              if (next) setMin(String(m.min))
              setMode(next ? "min" : "")
              setError("")
            }}
          >
            <PopoverTrigger
              render={
                <Button variant="outline" size="sm" className="rounded-full" />
              }
            >
              {t("pharm.stock.changeMin")}
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 gap-3 rounded-2xl p-4">
              <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                {t("pharm.add.min")}
                <Input
                  type="number"
                  min={0}
                  autoFocus
                  className="border-input bg-card"
                  value={min}
                  onChange={(e) => setMin(e.target.value)}
                />
              </label>
              <span className="text-xs text-muted-foreground">
                {t("pharm.stock.minHint")}
              </span>
              {error && <ErrorNote>{error}</ErrorNote>}
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  onClick={() => setMode("")}
                >
                  {t("common.cancel")}
                </Button>
                <Button
                  size="sm"
                  className="rounded-full"
                  disabled={pending}
                  onClick={() =>
                    void send(`medicines/${m.id}`, { min }, "PATCH")
                  }
                >
                  {t("common.save")}
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <div className="flex flex-wrap gap-6">
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-2">
          <span className="text-[13px] font-semibold">
            {t("pharm.stock.batches")}
          </span>
          {m.batches.length ? (
            <table className="w-full border-separate border-spacing-0 text-xs">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th
                    scope="col"
                    className="w-[34%] border-b px-2.5 py-1.5 font-medium"
                  >
                    {t("pharm.prepare.batch")}
                  </th>
                  <th
                    scope="col"
                    className="w-[26%] border-b px-2.5 py-1.5 font-medium"
                  >
                    {t("pharm.prepare.expires")}
                  </th>
                  <th
                    scope="col"
                    className="w-[20%] border-b px-2.5 py-1.5 text-right font-medium"
                  >
                    {t("pharm.col.left")}
                  </th>
                  <th
                    scope="col"
                    className="w-[20%] border-b px-2.5 py-1.5 font-medium"
                  >
                    {t("pharm.col.received")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {m.batches.map((b) => (
                  <tr key={b.id}>
                    <td className="border-b px-2.5 py-2">{b.batchNo}</td>
                    <td
                      className={cn(
                        "border-b px-2.5 py-2",
                        b.days <= 90 &&
                          "font-semibold text-[#8a7a45] dark:text-brand-gold"
                      )}
                    >
                      {expiryLabel(b.expiry, i18n.language)}
                    </td>
                    <td className="border-b px-2.5 py-2 text-right tabular-nums">
                      {b.left.toLocaleString("en")}
                    </td>
                    <td className="border-b px-2.5 py-2">
                      {new Intl.DateTimeFormat(i18n.language, {
                        day: "2-digit",
                        month: "short",
                        timeZone: "Africa/Kigali",
                      }).format(new Date(b.receivedAt))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t("pharm.stock.noBatches", { what: unitCount(t, m.form, 0) })}
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-[1.4_1_380px] flex-col gap-2">
          <span className="text-[13px] font-semibold">
            {t("pharm.stock.movements")}
          </span>
          {m.movements.length ? (
            <table className="w-full border-separate border-spacing-0 text-xs">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th
                    scope="col"
                    className="w-[22%] border-b px-2.5 py-1.5 font-medium"
                  >
                    {t("pharm.col.when")}
                  </th>
                  <th
                    scope="col"
                    className="w-[46%] border-b px-2.5 py-1.5 font-medium"
                  >
                    {t("pharm.col.what")}
                  </th>
                  <th
                    scope="col"
                    className="w-[14%] border-b px-2.5 py-1.5 text-right font-medium"
                  >
                    {t("pharm.col.change")}
                  </th>
                  <th
                    scope="col"
                    className="w-[18%] border-b px-2.5 py-1.5 font-medium"
                  >
                    {t("pharm.col.by")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {m.movements.map((x) => (
                  <tr key={x.id}>
                    <td className="border-b px-2.5 py-2">
                      {whenText(t, x.at, i18n.language)}
                    </td>
                    <td className="border-b px-2.5 py-2">
                      {movementText(t, x)}
                    </td>
                    <td
                      className={cn(
                        "border-b px-2.5 py-2 text-right tabular-nums",
                        ["count", "damaged", "expired"].includes(x.kind) &&
                          x.change < 0 &&
                          "text-destructive"
                      )}
                    >
                      {x.change > 0 ? `+${x.change}` : `−${Math.abs(x.change)}`}
                    </td>
                    <td className="border-b px-2.5 py-2">{shortBy(x.by)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t("pharm.stock.noMovements")}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

const shortBy = (name: string) => {
  const [first, ...rest] = name.split(" ")
  return rest.length ? `${first} ${rest.at(-1)![0]}.` : first
}

export function Figure({
  label,
  value,
  sub,
  tone,
}: {
  label: string
  value: string
  sub: string
  tone?: "red" | "gold"
}) {
  return (
    <div className="flex flex-col gap-1 rounded-[18px] border bg-card p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span
        className={cn(
          "text-[28px] font-semibold",
          tone === "red" && "text-destructive",
          tone === "gold" && "text-[#8a7a45] dark:text-brand-gold"
        )}
      >
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{sub}</span>
    </div>
  )
}
