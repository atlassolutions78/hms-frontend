import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Info } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { cn } from "@/lib/utils"
import {
  clock,
  minutesAgo,
  shortName,
  useDuration,
} from "@/pages/diagnostics/diagnostics"
import {
  STOCK_KEYS,
  statusChip,
  useSupplies,
  useSupplyRequests,
  type SupplyRequest,
} from "./pharmacy"
import { ReceiveDialog } from "./receive-dialog"
import { AddItemDialog, AdjustSupplyDialog } from "./stock-dialogs"

/** A ward waiting over an hour shows in red. */
const LATE_REQUEST = 60

/** /inventory: the wards' requests for supplies, and the store. */
export function InventoryPage() {
  const { t } = useTranslation()
  usePageTitle(t("pharm.inv.title"))
  const requests = useSupplyRequests()
  const supplies = useSupplies()
  const duration = useDuration()
  const [picked, setPicked] = useState("")
  const [receiving, setReceiving] = useState(false)
  const [adding, setAdding] = useState(false)
  const [adjusting, setAdjusting] = useState(false)

  const list = requests.data ?? []
  const waiting = list.filter((r) => r.status === "waiting")
  const selected = list.find((r) => r.id === picked) ?? waiting[0] ?? list[0]

  if (requests.error) return <ErrorNote>{errorText(requests.error)}</ErrorNote>

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {t("pharm.inv.what")}
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">
            {t("pharm.inv.heading")}
          </h2>
        </div>
        <Button
          className="h-10 rounded-full"
          onClick={() => setReceiving(true)}
        >
          {t("pharm.receive.title")}
        </Button>
      </div>

      {requests.isPending && <ProgressBar />}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <section className="flex min-w-0 flex-[1_1_0] flex-col gap-1.5 rounded-[20px] border bg-card p-4">
          <div className="flex items-center justify-between px-1 pt-1 pb-2">
            <h3 className="text-[15px] font-semibold">
              {t("pharm.inv.waiting")}
            </h3>
            <span className="text-xs text-muted-foreground">
              {t("pharm.inv.requests", { count: waiting.length })}
            </span>
          </div>
          {!requests.isPending && !list.length && (
            <p className="px-1 py-2 text-sm text-muted-foreground">
              {t("pharm.inv.none")}
            </p>
          )}
          {list.map((r) => {
            const on = r.id === selected?.id
            const late =
              r.status === "waiting" && minutesAgo(r.at) > LATE_REQUEST
            return (
              <button
                key={r.id}
                type="button"
                aria-pressed={on}
                onClick={() => setPicked(r.id)}
                className={cn(
                  "flex flex-col items-start gap-0.5 rounded-[14px] border px-3.5 py-3 text-left",
                  on
                    ? "border-brand-100 bg-muted"
                    : "border-transparent hover:bg-muted/50"
                )}
              >
                <span className="flex w-full justify-between gap-2">
                  <span className="text-sm font-semibold">{r.wardName}</span>
                  <span
                    className={cn(
                      "text-xs",
                      r.status !== "waiting"
                        ? "font-semibold text-brand-800"
                        : late
                          ? "font-semibold text-destructive"
                          : "text-muted-foreground"
                    )}
                  >
                    {r.status === "waiting"
                      ? duration(minutesAgo(r.at))
                      : t(`pharm.inv.status.${r.status}`)}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {t("pharm.inv.items", { count: r.items.length })} · {r.by}
                </span>
              </button>
            )
          })}
        </section>

        {selected && <RequestPanel key={selected.id} request={selected} />}
      </div>

      <section className="flex flex-col gap-3.5 rounded-[20px] border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">{t("pharm.inv.store")}</h3>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => setAdding(true)}
            >
              {t("pharm.add.item")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => setAdjusting(true)}
            >
              {t("pharm.adjust.title")}
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] border-separate border-spacing-0 overflow-clip text-[13px]">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th
                  scope="col"
                  className="w-[34%] border-b bg-muted/30 px-3 py-2.5 font-medium"
                >
                  {t("pharm.receive.item")}
                </th>
                <th
                  scope="col"
                  className="w-[16%] border-b bg-muted/30 px-3 py-2.5 font-medium"
                >
                  {t("pharm.col.countedIn")}
                </th>
                <th
                  scope="col"
                  className="w-[12%] border-b bg-muted/30 px-3 py-2.5 text-right font-medium"
                >
                  {t("pharm.col.inStore")}
                </th>
                <th
                  scope="col"
                  className="w-[12%] border-b bg-muted/30 px-3 py-2.5 text-right font-medium"
                >
                  {t("pharm.col.min")}
                </th>
                <th
                  scope="col"
                  className="w-[12%] border-b bg-muted/30 px-3 py-2.5 text-right font-medium"
                >
                  {t("pharm.col.weekly")}
                </th>
                <th
                  scope="col"
                  className="w-[14%] border-b bg-muted/30 px-3 py-2.5 font-medium"
                >
                  {t("common.status")}
                </th>
              </tr>
            </thead>
            <tbody>
              {(supplies.data ?? []).map((s) => (
                <tr key={s.id}>
                  <td className="border-b px-3 py-2.5 font-semibold">
                    {s.name}
                  </td>
                  <td className="border-b px-3 py-2.5 text-muted-foreground">
                    {t(`pharm.supplyUnit.${s.unit}`)}
                  </td>
                  <td
                    className={cn(
                      "border-b px-3 py-2.5 text-right tabular-nums",
                      s.status === "out" && "font-semibold text-destructive",
                      s.status === "low" && "font-semibold"
                    )}
                  >
                    {s.onHand.toLocaleString("en")}
                  </td>
                  <td className="border-b px-3 py-2.5 text-right tabular-nums">
                    {s.min.toLocaleString("en")}
                  </td>
                  <td className="border-b px-3 py-2.5 text-right tabular-nums">
                    {s.weekly.toLocaleString("en")}
                  </td>
                  <td className="border-b px-3 py-2.5">
                    <span className={statusChip(s.status)}>
                      {t(`pharm.stockStatus.${s.status}`)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <span className="flex items-start gap-2 text-xs text-muted-foreground">
          <Info className="size-3.5 shrink-0" aria-hidden />
          {t("pharm.inv.note")}
        </span>
      </section>

      {receiving && (
        <ReceiveDialog kind="supply" onClose={() => setReceiving(false)} />
      )}
      {adding && (
        <AddItemDialog kind="supply" onClose={() => setAdding(false)} />
      )}
      {adjusting && <AdjustSupplyDialog onClose={() => setAdjusting(false)} />}
    </div>
  )
}

/** One ward's request: how many to give of each, then issue it. */
function RequestPanel({ request: r }: { request: SupplyRequest }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const duration = useDuration()
  const open = r.status === "waiting"
  const [give, setGive] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      r.items.map((i) => [
        i.supplyId,
        String(open ? Math.min(i.asked, i.onHand) : (i.given ?? 0)),
      ])
    )
  )
  const [declining, setDeclining] = useState(false)
  const [reason, setReason] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const late = open && minutesAgo(r.at) > LATE_REQUEST

  async function send(step: "issue" | "decline") {
    setPending(true)
    setError("")
    try {
      await api(
        `supply-requests/${r.id}/${step}`,
        step === "issue"
          ? {
              items: r.items.map((i) => ({
                supplyId: i.supplyId,
                given: give[i.supplyId],
              })),
            }
          : { reason }
      )
      for (const key of STOCK_KEYS)
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(
        t(
          step === "issue"
            ? "pharm.inv.toast.issued"
            : "pharm.inv.toast.declined",
          {
            ward: r.wardName,
          }
        )
      )
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="flex min-w-0 flex-[2.2_1_0] flex-col gap-3.5 rounded-[20px] border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-[17px] font-semibold">{r.wardName}</h3>
          <span className="text-xs text-muted-foreground">
            {t("pharm.inv.askedBy", { name: r.by, time: clock(r.at) })}
          </span>
        </div>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-xs font-semibold",
            !open
              ? r.status === "issued"
                ? "bg-primary text-primary-foreground"
                : "bg-destructive/10 text-destructive"
              : late
                ? "bg-destructive/10 text-destructive"
                : "bg-muted text-brand-800"
          )}
        >
          {open
            ? t("pharm.inv.waitingFor", { time: duration(minutesAgo(r.at)) })
            : t(`pharm.inv.status.${r.status}`)}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] border-separate border-spacing-0 overflow-clip text-[13px]">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th
                scope="col"
                className="w-[38%] border-b bg-muted/30 px-3 py-2.5 font-medium"
              >
                {t("pharm.receive.item")}
              </th>
              <th
                scope="col"
                className="w-[14%] border-b bg-muted/30 px-3 py-2.5 text-right font-medium"
              >
                {t("pharm.col.asked")}
              </th>
              <th
                scope="col"
                className="w-[14%] border-b bg-muted/30 px-3 py-2.5 text-right font-medium"
              >
                {t("pharm.col.inStore")}
              </th>
              <th
                scope="col"
                className="w-[14%] border-b bg-muted/30 px-3 py-2.5 text-right font-medium"
              >
                {t("pharm.col.give")}
              </th>
              <th
                scope="col"
                className="w-[20%] border-b bg-muted/30 px-3 py-2.5 font-medium"
              >
                {t("pharm.col.note")}
              </th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((i) => {
              const note =
                i.onHand === 0
                  ? t("pharm.stockStatus.out")
                  : i.onHand < i.asked
                    ? t("pharm.inv.onlyN", { count: i.onHand })
                    : ""
              return (
                <tr key={i.supplyId}>
                  <td className="border-b px-3 py-2.5 font-medium">
                    {i.name}
                    {i.unit && i.unit !== "piece" && (
                      <span className="text-muted-foreground">
                        {" "}
                        ({t(`pharm.supplyUnit.${i.unit}`).toLowerCase()})
                      </span>
                    )}
                  </td>
                  <td className="border-b px-3 py-2.5 text-right tabular-nums">
                    {i.asked}
                  </td>
                  <td
                    className={cn(
                      "border-b px-3 py-2.5 text-right tabular-nums",
                      i.onHand === 0 && "font-semibold text-destructive"
                    )}
                  >
                    {i.onHand.toLocaleString("en")}
                  </td>
                  <td className="border-b px-3 py-2.5 text-right">
                    <Input
                      type="number"
                      min={0}
                      max={i.asked}
                      aria-label={t("pharm.inv.giveOf", { name: i.name })}
                      disabled={!open}
                      value={give[i.supplyId]}
                      onChange={(e) =>
                        setGive((g) => ({ ...g, [i.supplyId]: e.target.value }))
                      }
                      className="ml-auto w-20 border-input bg-card text-right"
                    />
                  </td>
                  <td
                    className={cn(
                      "border-b px-3 py-2.5 text-xs",
                      i.onHand === 0
                        ? "font-semibold text-destructive"
                        : "text-muted-foreground"
                    )}
                  >
                    {note}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {open && !declining && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">
            {t("pharm.inv.issueHint")}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="rounded-full"
              onClick={() => setDeclining(true)}
            >
              {t("pharm.inv.decline")}
            </Button>
            <Button
              className="rounded-full"
              disabled={pending}
              onClick={() => void send("issue")}
            >
              {t("pharm.inv.issue")}
            </Button>
          </div>
        </div>
      )}
      {open && declining && (
        <div className="flex flex-wrap items-end gap-3 rounded-2xl border bg-muted/30 p-3">
          <label className="flex min-w-[16rem] flex-1 flex-col gap-1.5 text-xs text-muted-foreground">
            {t("pharm.inv.declineWhy")}
            <Input
              className="border-input bg-card"
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <Button
            variant="outline"
            className="rounded-full"
            onClick={() => setDeclining(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button
            variant="destructive"
            className="rounded-full"
            disabled={pending}
            onClick={() => void send("decline")}
          >
            {t("pharm.inv.decline")}
          </Button>
        </div>
      )}
      {r.status === "issued" && (
        <span className="text-[13px] font-semibold text-brand-800">
          {t("pharm.inv.issuedBy", {
            time: clock(r.doneAt),
            name: shortName(r.doneBy),
          })}
        </span>
      )}
      {r.status === "declined" && (
        <span className="text-[13px] font-semibold text-destructive">
          {t("pharm.inv.declinedBy", {
            time: clock(r.doneAt),
            name: shortName(r.doneBy),
            reason: r.reason,
          })}
        </span>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
    </section>
  )
}
