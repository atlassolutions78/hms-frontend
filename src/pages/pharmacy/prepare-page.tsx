import { useState } from "react"
import { useParams } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { Printer } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { BackButton } from "@/components/back-button"
import { ErrorNote } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { api, errorText, patientNumber } from "@/lib/hms-api"
import { byRoute, expiryLabel, type Form } from "@/lib/medicines"
import { usePageTitle } from "@/lib/page-title"
import { rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import { clock, shortName } from "@/pages/diagnostics/diagnostics"
import {
  STOCK_KEYS,
  doctorShort,
  howText,
  labelText,
  nameWithForm,
  unitCount,
  usePrescription,
  type Batch,
  type Outcome,
  type Rx,
  type RxLine,
} from "./pharmacy"
import { useHealth } from "@/lib/health"
import { unitLabel } from "@/lib/departments"

/** Batches this close to expiry go first, and say so. */
const SOON_DAYS = 120

type Choice = {
  outcome: Outcome
  qty: string
  batchId: string
  swapTo: string
}

/** The first batch that covers the amount, else the fullest. */
function bestBatch(batches: Batch[], qty: number) {
  return (
    batches.find((b) => b.left >= qty) ??
    [...batches].sort((a, b) => b.left - a.left)[0]
  )
}

/** What the pharmacist would most likely do with a line. */
function suggest(l: RxLine): Choice {
  const batches = l.batches ?? []
  if (!l.medicineId || !batches.length)
    return { outcome: "out", qty: "", batchId: "", swapTo: "" }
  const batch = bestBatch(batches, l.qty)
  if (batch.left >= l.qty)
    return {
      outcome: "give",
      qty: String(l.qty),
      batchId: batch.id,
      swapTo: "",
    }
  return {
    outcome: "part",
    qty: String(Math.min(batch.left, l.qty - 1)),
    batchId: batch.id,
    swapTo: "",
  }
}

/** /pharmacy/dispensing/:id: prepare one prescription, then hand it over. */
export function PreparePage() {
  const { id = "" } = useParams()
  const { t } = useTranslation()
  const rx = usePrescription(id)
  usePageTitle(
    rx.data
      ? t("pharm.prepare.title", { name: rx.data.patientName })
      : t("pharm.dispensing.title")
  )
  if (rx.error) return <ErrorNote>{errorText(rx.error)}</ErrorNote>
  if (!rx.data) return <ProgressBar />
  return <Prepare key={`${rx.data.id}-${rx.data.status}`} rx={rx.data} />
}

function Prepare({ rx }: { rx: Rx }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const ward = rx.source === "ward"
  const locked = rx.status !== "waiting"
  const [choices, setChoices] = useState<Record<string, Choice>>(() =>
    Object.fromEntries(rx.lines.map((l) => [l.id, suggest(l)]))
  )
  const [explained, setExplained] = useState(false)
  const [toldOutside, setToldOutside] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  const who = [rankLabel(rx.rank), rx.patientName].filter(Boolean).join(" ")
  const initials = rx.patientName
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")

  /** The medicine a line gives: its own, or the swap. */
  function given(l: RxLine) {
    const c = choices[l.id]
    const outcome = locked ? l.outcome : c.outcome
    if (outcome === "out" || !outcome) return undefined
    if (outcome === "swap") {
      const swap = locked
        ? { name: l.swapName ?? "", form: l.swapForm, perDose: undefined }
        : l.swaps?.find((s) => s.id === c.swapTo)
      if (!swap) return undefined
      return {
        name: swap.name,
        form: swap.form as Form | undefined,
        perDose: swap.perDose,
        qty: locked ? (l.given ?? 0) : Number(c.qty) || 0,
      }
    }
    return {
      name: l.medicine,
      form: l.form,
      perDose: l.perDose,
      qty: locked ? (l.given ?? 0) : Number(c.qty) || 0,
    }
  }

  const giving = rx.lines.filter((l) => given(l))
  const outside = rx.lines.filter((l) => {
    const outcome = locked ? l.outcome : choices[l.id].outcome
    return outcome === "out" || outcome === "part"
  })
  const outCount = rx.lines.filter(
    (l) => (locked ? l.outcome : choices[l.id].outcome) === "out"
  ).length

  function set(lineId: string, next: Partial<Choice>) {
    setChoices((current) => ({
      ...current,
      [lineId]: { ...current[lineId], ...next },
    }))
    setError("")
  }

  function pick(l: RxLine, outcome: Outcome) {
    const batches = l.batches ?? []
    if (outcome === "give") {
      const b = bestBatch(batches, l.qty)
      return set(l.id, { outcome, qty: String(l.qty), batchId: b?.id ?? "" })
    }
    if (outcome === "part") {
      const half = Math.max(1, Math.floor(l.qty / 2))
      const b = bestBatch(batches, half)
      return set(l.id, {
        outcome,
        qty: String(Math.min(half, b?.left ?? half)),
        batchId: b?.id ?? "",
      })
    }
    if (outcome === "swap") {
      const s = l.swaps?.[0]
      const b = s && bestBatch(s.batches, s.qty)
      return set(l.id, {
        outcome,
        swapTo: s?.id ?? "",
        qty: s ? String(Math.min(s.qty, b?.left ?? s.qty)) : "",
        batchId: b?.id ?? "",
      })
    }
    set(l.id, { outcome })
  }

  async function post(step: "ready" | "give" | "put-back", body: object) {
    setPending(true)
    setError("")
    try {
      await api(`prescriptions/${rx.id}/${step}`, body)
      for (const key of STOCK_KEYS)
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(
        step === "ready"
          ? t(ward ? "pharm.toast.readyWard" : "pharm.toast.ready", {
              name: rx.patientName,
            })
          : step === "give"
            ? t(ward ? "pharm.toast.sentWard" : "pharm.toast.given", {
                name: rx.patientName,
                ward: unitLabel(rx.wardName),
              })
            : t("pharm.toast.putBack", { name: rx.patientName })
      )
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  function printLabels() {
    const win = window.open("", "_blank", "width=420,height=600")
    if (!win) return
    const day = new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Africa/Kigali",
    }).format(new Date())
    const body = labels
      .map(
        (b) =>
          `<div class="label"><div class="top"><b>${escapeHtml(t("pharm.label.pharmacy"))}</b><span>${day}</span></div><div class="name">${escapeHtml(b.name)}</div><div>${escapeHtml(b.how)}</div><div class="foot">${escapeHtml(b.foot)}</div></div>`
      )
      .join("")
    win.document
      .write(`<!doctype html><html><head><title>${escapeHtml(rx.patientName)}</title><style>
      @page { size: 70mm 38mm; margin: 2mm }
      body { margin: 0; font: 11px/1.4 system-ui, sans-serif; color: #1e241c }
      .label { width: 66mm; padding: 1mm 0; page-break-after: always }
      .top { display: flex; justify-content: space-between }
      .name { font-weight: 700; font-size: 13px }
      .foot { color: #5f665a }
    </style></head><body>${body}<script>window.onload=()=>{window.print()}</script></body></html>`)
    win.document.close()
  }

  const foot = [
    who,
    patientNumber(rx.patientNumber),
    doctorShort(rx.doctorName),
  ].join(" · ")
  const labels = giving.map((l) => {
    const g = given(l)!
    return {
      id: l.id,
      name: `${g.name} · ${unitCount(t, g.form, g.qty)}`,
      how: labelText(t, l, g.form, g.perDose),
      foot,
    }
  })

  const from =
    rx.source === "opd"
      ? [
          t("pharm.opdTicket", { ticket: rx.ticket }),
          doctorShort(rx.doctorName),
        ]
      : [
          unitLabel(rx.wardName),
          rx.bed && t("care.admit.bedN", { n: rx.bed }),
          doctorShort(rx.doctorName),
        ]

  const stage =
    rx.status === "waiting"
      ? "preparing"
      : rx.status === "ready"
        ? "ready"
        : rx.status

  return (
    <div className="flex flex-col gap-5">
      <BackButton to="/pharmacy/dispensing">
        {t("pharm.prepare.back")}
      </BackButton>

      <section className="flex flex-wrap items-center gap-5 rounded-[20px] border bg-card p-5">
        <span className="flex size-12 items-center justify-center rounded-full bg-brand-100 font-semibold text-brand-800">
          {initials}
        </span>
        <div className="flex min-w-0 flex-[1_1_15rem] flex-col gap-0.5">
          <span className="text-lg font-semibold">{who}</span>
          <span className="text-[13px] text-muted-foreground">
            {[
              patientNumber(rx.patientNumber),
              rx.sex &&
                t(`patients.gender.${rx.sex}`, { defaultValue: rx.sex }),
              rx.age !== undefined && t("diag.years", { count: rx.age }),
              rx.weight && `${rx.weight} kg`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        <div className="flex flex-[1_1_12rem] flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">
            {t(`pharm.prepare.from.${rx.source}`)}
          </span>
          <span className="text-[13px] font-medium">
            {from.filter(Boolean).join(" · ")}
          </span>
          <span className="text-xs text-muted-foreground">
            {[
              t("pharm.prepare.sent", { time: clock(rx.sentAt) }),
              rx.diagnosis &&
                t("pharm.prepare.diagnosis", { text: rx.diagnosis }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        <div className="flex flex-[1_1_12rem] flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">
            {t("pharm.prepare.allergies")}
          </span>
          <RxAllergies patientId={rx.patientId} />
          <span className="text-xs text-[#8a7a45] dark:text-brand-gold">
            {t("pharm.prepare.askAllergies")}
          </span>
        </div>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-xs font-semibold",
            stage === "given"
              ? "bg-primary text-primary-foreground"
              : stage === "ready"
                ? "bg-brand-gold/20 text-brand-800"
                : stage === "returned"
                  ? "bg-destructive/10 text-destructive"
                  : "bg-muted text-brand-800"
          )}
        >
          {t(`pharm.stage.${stage}`)}
        </span>
      </section>

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <section className="flex min-w-0 flex-[3_1_0] flex-col gap-1 rounded-[20px] border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
            <h3 className="font-semibold">{t("pharm.prepare.medicines")}</h3>
            <span className="text-xs text-muted-foreground">
              {t("pharm.prepare.byExpiry")}
            </span>
          </div>
          {byRoute(rx.lines, (l) => l.form).map(({ route, items }) => (
            <div key={route} className="flex flex-col gap-1">
              <h4 className="mt-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                {t(`pharm.route.${route}`)}
              </h4>
              {items.map((l) =>
                locked ? (
                  <DoneLine key={l.id} rx={rx} line={l} />
                ) : (
                  <LineEditor
                    key={l.id}
                    line={l}
                    ward={ward}
                    choice={choices[l.id]}
                    onPick={(o) => pick(l, o)}
                    onChange={(next) => set(l.id, next)}
                  />
                )
              )}
            </div>
          ))}
          {!!rx.outside?.length && (
            <div className="mt-3 rounded-xl border border-dashed p-4">
              <h4 className="font-semibold">{t("pharm.prepare.outside")}</h4>
              <p className="text-sm text-muted-foreground">
                {t("pharm.prepare.outsideHint")}
              </p>
              <ul className="mt-2 space-y-1 text-sm">
                {rx.outside.map((l, i) => (
                  <li key={i}>
                    <span className="font-medium">{l.medicine}</span>
                    <span className="text-muted-foreground">
                      {" · "}
                      {[
                        l.dose,
                        l.often,
                        t("pharm.days", { count: Number(l.days) || 0 }),
                      ].join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <aside className="flex min-w-0 flex-[2_1_0] flex-col gap-5">
          <section className="flex flex-col gap-3 rounded-[20px] border bg-card p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-semibold">{t("pharm.label.title")}</h3>
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                disabled={!labels.length}
                onClick={printLabels}
              >
                <Printer />
                {t("pharm.label.print", { count: labels.length })}
              </Button>
            </div>
            {labels.map((b) => (
              <div
                key={b.id}
                className="flex flex-col gap-1 rounded-xl border border-dashed border-brand-gold px-3.5 py-3 text-xs"
              >
                <span className="flex justify-between gap-2">
                  <span className="font-semibold">
                    {t("pharm.label.pharmacy")}
                  </span>
                  <span className="text-muted-foreground">
                    {new Intl.DateTimeFormat(i18n.language, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      timeZone: "Africa/Kigali",
                    }).format(new Date())}
                  </span>
                </span>
                <span className="text-sm font-semibold">{b.name}</span>
                <span>{b.how}</span>
                <span className="text-muted-foreground">{b.foot}</span>
              </div>
            ))}
            {!labels.length && (
              <p className="text-sm text-muted-foreground">
                {t("pharm.label.none")}
              </p>
            )}
          </section>

          <section className="flex flex-col gap-3.5 rounded-[20px] border bg-card p-5">
            <h3 className="font-semibold">
              {t(`pharm.step.${rx.status}${ward ? "Ward" : ""}`)}
            </h3>
            {rx.status === "waiting" && (
              <>
                <span className="text-[13px] text-muted-foreground">
                  {[
                    t("pharm.prepare.toGive", { count: giving.length }),
                    outCount > 0 && t("pharm.notInStockN", { count: outCount }),
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </span>
                <Button
                  className="h-11 rounded-full"
                  disabled={pending}
                  onClick={() =>
                    void post("ready", {
                      lines: rx.lines.map((l) => {
                        const c = choices[l.id]
                        return {
                          id: l.id,
                          outcome: c.outcome,
                          given: c.qty,
                          batchId: c.batchId,
                          swapTo: c.swapTo,
                        }
                      }),
                    })
                  }
                >
                  {t(ward ? "pharm.prepare.readyWard" : "pharm.prepare.ready")}
                </Button>
                <span className="text-xs text-muted-foreground">
                  {t(
                    ward
                      ? "pharm.prepare.readyHintWard"
                      : "pharm.prepare.readyHint"
                  )}
                </span>
              </>
            )}
            {rx.status === "ready" && !ward && (
              <>
                <span className="text-[13px] text-muted-foreground">
                  {t("pharm.prepare.checkPatient")}
                </span>
                <Tick checked={explained} onChange={setExplained}>
                  {t("pharm.prepare.explained")}
                </Tick>
                {outside.length > 0 && (
                  <Tick checked={toldOutside} onChange={setToldOutside}>
                    {t("pharm.prepare.toldOutside", {
                      names: outside.map((l) => l.medicine).join(", "),
                    })}
                  </Tick>
                )}
                <Button
                  className="h-11 rounded-full"
                  disabled={
                    pending ||
                    !explained ||
                    (outside.length > 0 && !toldOutside)
                  }
                  onClick={() => void post("give", { explained, toldOutside })}
                >
                  {t("pharm.prepare.given")}
                </Button>
                <Button
                  variant="outline"
                  className="rounded-full"
                  disabled={pending}
                  onClick={() => void post("put-back", {})}
                >
                  {t("pharm.prepare.putBack")}
                </Button>
              </>
            )}
            {rx.status === "ready" && ward && (
              <>
                <span className="text-[13px] text-muted-foreground">
                  {t("pharm.prepare.wardHint", {
                    ward: unitLabel(rx.wardName),
                    bed: rx.bed,
                  })}
                </span>
                <Button
                  className="h-11 rounded-full"
                  disabled={pending}
                  onClick={() => void post("give", {})}
                >
                  {t("pharm.prepare.sentWard")}
                </Button>
                <Button
                  variant="outline"
                  className="rounded-full"
                  disabled={pending}
                  onClick={() => void post("put-back", {})}
                >
                  {t("pharm.prepare.putBackWard")}
                </Button>
              </>
            )}
            {rx.status === "given" && (
              <div className="flex flex-col gap-1.5 text-[13px]">
                <span className="font-semibold text-brand-800">
                  {t(ward ? "pharm.prepare.doneWard" : "pharm.prepare.done", {
                    time: clock(rx.givenAt),
                    name: shortName(rx.givenBy),
                  })}
                </span>
                <span className="text-muted-foreground">
                  {t(
                    ward
                      ? "pharm.prepare.doctorSeesWard"
                      : "pharm.prepare.doctorSees"
                  )}
                </span>
              </div>
            )}
            {rx.status === "returned" && (
              <span className="text-[13px] text-muted-foreground">
                {t("pharm.prepare.returned", { time: clock(rx.returnedAt) })}
              </span>
            )}
            {error && <ErrorNote>{error}</ErrorNote>}
          </section>
        </aside>
      </div>
    </div>
  )
}

function Tick({
  checked,
  onChange,
  children,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  children: React.ReactNode
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-[13px]">
      <Checkbox
        className="mt-0.5"
        checked={checked}
        onCheckedChange={(value) => onChange(!!value)}
      />
      {children}
    </label>
  )
}

const OUTCOMES: Outcome[] = ["give", "part", "out", "swap"]

/** One medicine while preparing: what to do, how many, from which batch. */
function LineEditor({
  line: l,
  ward,
  choice: c,
  onPick,
  onChange,
}: {
  line: RxLine
  ward: boolean
  choice: Choice
  onPick: (outcome: Outcome) => void
  onChange: (next: Partial<Choice>) => void
}) {
  const { t, i18n } = useTranslation()
  const swap =
    c.outcome === "swap" ? l.swaps?.find((s) => s.id === c.swapTo) : undefined
  const batches = (c.outcome === "swap" ? swap?.batches : l.batches) ?? []
  const batch = batches.find((b) => b.id === c.batchId)
  const onHand = c.outcome === "swap" ? (swap?.onHand ?? 0) : l.onHand
  const form = c.outcome === "swap" ? swap?.form : l.form
  const qty = Number(c.qty) || 0
  const showsAmount =
    c.outcome === "give" ||
    c.outcome === "part" ||
    (c.outcome === "swap" && swap)
  const offFor = (o: Outcome) =>
    o === "give" || o === "part"
      ? !l.batches?.length
      : o === "swap"
        ? !l.swaps?.length
        : false

  let note = ""
  let red = false
  if (c.outcome === "out") {
    note = t(ward ? "pharm.note.outWard" : "pharm.note.out")
    red = true
  } else if (c.outcome === "part")
    note = t(ward ? "pharm.note.partWard" : "pharm.note.part", {
      count: qty,
      of: l.qty,
      rest: Math.max(0, l.qty - qty),
    })
  else if (c.outcome === "swap") note = t("pharm.note.swap")
  else if (batch && batch.days <= SOON_DAYS) note = t("pharm.note.soon")

  return (
    <div className="flex flex-col gap-3 border-t py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[15px] font-semibold">
            {nameWithForm(t, l.medicine, l.form)}
          </span>
          <span className="text-[13px] text-muted-foreground">
            {[
              howText(t, l, ward),
              l.qty > 0 && t("pharm.prescribed", { count: l.qty }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        <div
          role="radiogroup"
          aria-label={t("pharm.prepare.whatToDo", { name: l.medicine })}
          className="flex gap-1 rounded-full bg-muted p-[3px]"
        >
          {OUTCOMES.map((o) => (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={c.outcome === o}
              disabled={offFor(o)}
              onClick={() => onPick(o)}
              className={cn(
                "h-8 rounded-full px-3 text-xs whitespace-nowrap disabled:cursor-not-allowed disabled:text-muted-foreground/60",
                c.outcome === o ? "bg-primary text-primary-foreground" : ""
              )}
            >
              {t(`pharm.outcome.${o}`)}
            </button>
          ))}
        </div>
      </div>
      {c.outcome === "swap" && (
        <div className="max-w-sm">
          <OptionSelect
            className="border-input bg-card"
            aria-label={t("pharm.prepare.giveInstead")}
            value={c.swapTo}
            onChange={(id) => {
              const s = l.swaps?.find((x) => x.id === id)
              const b = s && bestBatch(s.batches, s.qty)
              onChange({
                swapTo: id,
                qty: s ? String(Math.min(s.qty, b?.left ?? s.qty)) : "",
                batchId: b?.id ?? "",
              })
            }}
            options={(l.swaps ?? []).map((s) => ({
              value: s.id,
              label: `${s.name} · ${t("pharm.pick.inStock", { count: s.onHand, n: s.onHand.toLocaleString() })}`,
            }))}
          />
        </div>
      )}
      {showsAmount && (
        <div className="grid items-end gap-3 sm:grid-cols-[110px_1.3fr_1fr_1fr]">
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            {t("pharm.prepare.quantity")}
            <Input
              className="border-input bg-card"
              type="number"
              min={1}
              value={c.qty}
              onChange={(e) => onChange({ qty: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            {t("pharm.prepare.batch")}
            <OptionSelect
              className="border-input bg-card"
              value={c.batchId}
              onChange={(batchId) => onChange({ batchId })}
              options={batches.map((b) => ({
                value: b.id,
                label: t("pharm.prepare.batchLeft", {
                  batch: b.batchNo,
                  count: b.left,
                }),
              }))}
            />
          </label>
          <div className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            {t("pharm.prepare.expires")}
            <span
              className={cn(
                "flex h-9 items-center text-sm",
                batch && batch.days <= SOON_DAYS
                  ? "font-semibold text-[#8a7a45] dark:text-brand-gold"
                  : "text-foreground"
              )}
            >
              {batch ? expiryLabel(batch.expiry, i18n.language) : "—"}
            </span>
          </div>
          <div className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            {t("pharm.prepare.leftAfter")}
            <span
              className={cn(
                "flex h-9 items-center text-sm",
                onHand - qty < 0
                  ? "font-semibold text-destructive"
                  : "text-foreground"
              )}
            >
              {unitCount(t, form, onHand - qty)}
            </span>
          </div>
        </div>
      )}
      {note && (
        <span
          className={cn(
            "text-xs",
            red ? "font-semibold text-destructive" : "text-muted-foreground"
          )}
        >
          {note}
        </span>
      )}
    </div>
  )
}

/** One medicine after it was prepared: what was given, from which batch. */
function DoneLine({ rx, line: l }: { rx: Rx; line: RxLine }) {
  const { t } = useTranslation()
  const ward = rx.source === "ward"
  const what =
    l.outcome === "out"
      ? t(ward ? "pharm.done.outWard" : "pharm.done.out")
      : l.outcome === "swap"
        ? t("pharm.done.swap", {
            name: l.swapName,
            what: unitCount(t, l.swapForm, l.given ?? 0),
            batch: l.batchNo,
          })
        : l.outcome === "part"
          ? t("pharm.done.part", {
              what: unitCount(t, l.form, l.given ?? 0),
              of: l.qty,
              batch: l.batchNo,
            })
          : t("pharm.done.give", {
              what: unitCount(t, l.form, l.given ?? 0),
              batch: l.batchNo,
            })
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-t py-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[15px] font-semibold">
          {nameWithForm(t, l.medicine, l.form)}
        </span>
        <span className="text-[13px] text-muted-foreground">
          {howText(t, l, ward)}
        </span>
      </div>
      <span
        className={cn(
          "text-[13px]",
          l.outcome === "out" || l.outcome === "part"
            ? "font-semibold text-destructive"
            : "font-medium"
        )}
      >
        {what}
      </span>
    </div>
  )
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
}

/** The patient's recorded allergies, red when there are any. */
function RxAllergies({ patientId }: { patientId: string }) {
  const { t } = useTranslation()
  const allergies = (useHealth(patientId).data ?? []).filter(
    (h) => h.kind === "allergy"
  )
  if (!allergies.length)
    return (
      <span className="text-[13px] font-medium">
        {t("pharm.prepare.noneRecorded")}
      </span>
    )
  return (
    <span className="text-[13px] font-semibold text-destructive">
      {allergies
        .map((a) => (a.note ? `${a.name} (${a.note})` : a.name))
        .join(" · ")}
    </span>
  )
}
