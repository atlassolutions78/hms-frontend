import { useContext, useState, type FormEvent } from "react"
import { useParams } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { BedDouble, HeartPulse, LogOut, Plus, X } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { BackButton } from "@/components/back-button"
import { ErrorNote, Field } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { AuthContext } from "@/lib/auth"
import { api, errorText, patientNumber } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { ageOnDate, fullName, kigaliDate } from "@/lib/patients"
import { bloodGroupLabel, rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import { TestsCard } from "@/pages/diagnostics/tests-card"
import { clock } from "@/pages/diagnostics/diagnostics"
import { MedicineEntry } from "@/pages/pharmacy/medicine-picker"
import { PharmacyStatus } from "@/pages/pharmacy/pharmacy-status"
import { AdmitDialog } from "./admit-dialog"
import {
  doseState,
  flagOf,
  nowMinutes,
  pressureFlag,
  stayDay,
  timesToday,
  useStay,
  type Condition,
  type Dose,
  type DoseState,
  type Order,
  type Stay,
  type StayNote,
  type Vitals,
} from "./care"
import { DischargeDialog } from "./discharge-dialog"
import { VitalsDialog } from "./vitals-dialog"
import { unitLabel } from "@/lib/departments"

const CONDITIONS: Condition[] = ["stable", "watch", "ready"]
const day = (iso: string, language: string) =>
  new Intl.DateTimeFormat(language, {
    timeZone: "Africa/Kigali",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(iso))
const time = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Kigali",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso))

/** /ipd/stays/:id: one patient in a ward bed, as the ward works it. */
export function StayPage() {
  const { id = "" } = useParams()
  const { t } = useTranslation()
  const stay = useStay(id)
  usePageTitle(stay.data ? stay.data.patientName : t("care.ipd.title"))
  if (stay.error) return <ErrorNote>{errorText(stay.error)}</ErrorNote>
  if (!stay.data) return <ProgressBar />
  return <StayView stay={stay.data} />
}

function StayView({ stay }: { stay: Stay }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const auth = useContext(AuthContext)
  const role = auth?.user?.role
  const canPrescribe = role === "admin" || role === "doctor"
  const homeRx = stay.pharmacy.find((rx) => rx.source === "discharge")
  const open = stay.status === "admitted"
  const [moving, setMoving] = useState(false)
  const [discharging, setDischarging] = useState(false)
  const [vitalsOpen, setVitalsOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const p = stay.patient
  const since = stay.admittedAt ?? stay.requestedAt
  const dayOfStay = stayDay(since)

  async function setCondition(condition: Condition) {
    if (condition === stay.condition) return
    setBusy(true)
    try {
      await api(`admissions/${stay.id}/condition`, { condition })
      for (const key of ["stay", "admissions"])
        void queryClient.invalidateQueries({ queryKey: [key] })
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  const diagnosis = stay.visit?.diagnoses.find((d) => d.main)
  const facts = [
    {
      label: t("care.stay.admitted"),
      value: `${day(since, i18n.language)}, ${time(since)}`,
      sub: stay.visit
        ? t("care.stay.fromVisit", { ticket: stay.visit.ticket })
        : stay.source,
    },
    {
      label: t("care.ipd.col.why"),
      value: diagnosis
        ? `${diagnosis.label}${diagnosis.code !== "—" ? ` (${diagnosis.code})` : ""}`
        : stay.reason,
      sub: diagnosis ? stay.reason : (stay.visit?.complaint ?? ""),
    },
    {
      label: t("care.admit.doctor"),
      value: stay.doctorName ?? t("care.admit.anyDoctor"),
      sub:
        stay.requestedByName && stay.requestedBy !== stay.doctorId
          ? t("care.admit.requestedBy", { name: stay.requestedByName })
          : "",
    },
    {
      label: t("care.stay.expectedHome"),
      value: stay.expectedHome
        ? day(stay.expectedHome, i18n.language)
        : t("care.admit.stayUnknown"),
      sub: stay.expectedDays
        ? t("care.ipd.dayOf", { day: dayOfStay, of: stay.expectedDays })
        : t("care.ipd.day", { day: dayOfStay }),
    },
  ]

  return (
    <div className="flex flex-col gap-5">
      <BackButton to="/ipd/admissions">{t("care.stay.back")}</BackButton>

      <section className="flex flex-wrap items-center gap-4 rounded-3xl border-t-4 border-brand-gold bg-sidebar px-6 py-5 text-sidebar-foreground">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-gold/20 text-lg font-bold text-brand-gold">
          {`${p.firstName[0] ?? ""}${p.lastName[0] ?? ""}`}
        </span>
        <div className="flex min-w-0 flex-[1_1_18rem] flex-col">
          <span className="text-xs text-sidebar-foreground/75">
            {[p.rank && rankLabel(p.rank), patientNumber(p.number), p.unit]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <span className="truncate text-xl font-semibold">{fullName(p)}</span>
          <span className="text-sm text-sidebar-foreground/80">
            {[
              p.sex && t(`patients.gender.${p.sex}`, { defaultValue: p.sex }),
              p.dateOfBirth &&
                t("care.visit.age", {
                  count: ageOnDate(p.dateOfBirth, kigaliDate()),
                }),
              p.bloodGroup &&
                t("care.visit.blood", { group: bloodGroupLabel(p.bloodGroup) }),
              `${unitLabel(stay.wardName)}, ${t("care.admit.bedN", { n: stay.bed })}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        {open ? (
          <>
            <div
              role="group"
              aria-label={t("care.ipd.col.condition")}
              className="flex rounded-full bg-white/10 p-1"
            >
              {CONDITIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  disabled={busy}
                  aria-pressed={stay.condition === c}
                  onClick={() => void setCondition(c)}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-xs transition-colors",
                    stay.condition === c
                      ? c === "watch"
                        ? "bg-destructive/10 font-semibold text-destructive dark:bg-white"
                        : "bg-sidebar-foreground font-semibold text-sidebar"
                      : "text-sidebar-foreground/80 hover:bg-white/10"
                  )}
                >
                  {t(`care.condition.${c}`)}
                </button>
              ))}
            </div>
            <Button
              variant="outline"
              onClick={() => setMoving(true)}
              className="border-white/30 bg-transparent text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-foreground"
            >
              <BedDouble />
              {t("care.stay.move")}
            </Button>
            <Button
              onClick={() => setDischarging(true)}
              className="bg-brand-gold text-brand-900 hover:bg-brand-gold/90"
            >
              <LogOut />
              {t("care.ipd.discharge")}
            </Button>
          </>
        ) : (
          <span className="rounded-full bg-white/10 px-3 py-1.5 text-sm">
            {stay.dischargedAt
              ? t("care.stay.dischargedOn", {
                  when: `${day(stay.dischargedAt, i18n.language)}, ${time(stay.dischargedAt)}`,
                })
              : t(`care.stay.status.${stay.status}`)}
          </span>
        )}
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {facts.map((f) => (
          <Card key={f.label} className="gap-0.5 px-4 py-3.5">
            <span className="text-xs text-muted-foreground">{f.label}</span>
            <span className="font-semibold">{f.value}</span>
            {f.sub && (
              <span className="text-xs text-muted-foreground">{f.sub}</span>
            )}
          </Card>
        ))}
      </div>

      {!open && stay.dischargeSummary && (
        <Card className="gap-1 p-5">
          <h3 className="font-semibold">{t("care.discharge.summary")}</h3>
          <p className="text-sm whitespace-pre-line">{stay.dischargeSummary}</p>
          {homeRx ? (
            <div className="mt-3 border-t pt-3">
              <PharmacyStatus
                rx={homeRx}
                canChange={canPrescribe}
                title={t("care.discharge.homeMedicines")}
              />
            </div>
          ) : (
            stay.homeMedicines && (
              <p className="mt-2 text-sm">
                <span className="font-medium">
                  {t("care.discharge.homeMedicines")}:{" "}
                </span>
                {stay.homeMedicines}
              </p>
            )
          )}
          {stay.followUpAt && (
            <p className="text-sm">
              <span className="font-medium">
                {t("care.discharge.followUp")}:{" "}
              </span>
              {`${day(stay.followUpAt, i18n.language)}, ${time(stay.followUpAt)}`}
            </p>
          )}
        </Card>
      )}

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <Medicines stay={stay} open={open} canPrescribe={canPrescribe} />
          <Notes
            stay={stay}
            open={open}
            defaultKind={role === "doctor" ? "round" : "nursing"}
          />
        </div>
        <aside className="flex flex-col gap-5 xl:w-[26rem] xl:shrink-0">
          <Observations
            observations={stay.observations}
            onRecord={open ? () => setVitalsOpen(true) : undefined}
          />
          {open && (
            <Card className="gap-2.5 p-5">
              <h3 className="font-semibold">{t("care.stay.goingHome")}</h3>
              <p className="text-sm text-muted-foreground">
                {stay.expectedHome
                  ? t("care.stay.expectedOn", {
                      when: day(stay.expectedHome, i18n.language),
                    })
                  : t("care.stay.noExpected")}
              </p>
              <ul className="flex flex-col gap-1.5 text-sm">
                {(["summary", "medicines", "followUp"] as const).map((step) => (
                  <li key={step} className="flex gap-2">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                    {t(`care.stay.step.${step}`)}
                  </li>
                ))}
              </ul>
              <Button className="mt-1" onClick={() => setDischarging(true)}>
                <LogOut />
                {t("care.stay.dischargeBed", { bed: stay.bed })}
              </Button>
            </Card>
          )}
          <TestsCard
            patientId={stay.patientId}
            encounterId={stay.encounterId}
            admissionId={stay.id}
            subtitle={[
              [rankLabel(stay.rank), stay.patientName]
                .filter(Boolean)
                .join(" "),
              patientNumber(stay.patientNumber),
              t("diag.wardBed", {
                ward: unitLabel(stay.wardName),
                bed: stay.bed,
              }),
            ].join(" · ")}
            canOrder={canPrescribe && open}
          />
        </aside>
      </div>

      {moving && (
        <AdmitDialog request={stay} moving onClose={() => setMoving(false)} />
      )}
      {discharging && (
        <DischargeDialog
          admission={stay}
          onClose={() => setDischarging(false)}
        />
      )}
      {vitalsOpen && (
        <VitalsDialog
          stayId={stay.id}
          entry={{
            id: stay.id,
            ticket: `${unitLabel(stay.wardName)}, ${t("care.admit.bedN", { n: stay.bed })}`,
            patientName: stay.patientName,
            status: "done",
            priority: "normal",
          }}
          onClose={() => setVitalsOpen(false)}
        />
      )}
    </div>
  )
}

const DOSE_STYLE: Record<DoseState, string> = {
  given: "border-primary bg-primary text-primary-foreground",
  due: "border-primary border-[1.5px] bg-card text-foreground hover:bg-brand-50 dark:hover:bg-primary/15",
  late: "border-destructive border-[1.5px] bg-destructive/10 text-destructive hover:bg-destructive/15",
  missed: "border-destructive bg-destructive/10 text-destructive",
  later: "border-transparent bg-muted text-muted-foreground",
}

/** Today's doses, one chip per time; tap one to record it. */
function Medicines({
  stay,
  open,
  canPrescribe,
}: {
  stay: Stay
  open: boolean
  canPrescribe: boolean
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [recording, setRecording] = useState<{ order: Order; time: string }>()
  const [adding, setAdding] = useState(false)
  const now = nowMinutes()
  const fixed = stay.orders.flatMap((o) =>
    timesToday(o).map((time) => ({ o, time }))
  )
  const given = fixed.filter(({ o, time }) =>
    stay.doses.some(
      (d) => d.orderId === o.id && d.time === time && d.status === "given"
    )
  ).length

  async function stop(order: Order) {
    try {
      await api(`admissions/${stay.id}/orders/${order.id}`, {})
      void queryClient.invalidateQueries({ queryKey: ["stay"] })
      toast.success(t("care.stay.toast.stopped", { medicine: order.medicine }))
    } catch (cause) {
      toast.error(errorText(cause))
    }
  }

  return (
    <Card className="gap-3 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{t("care.stay.medicines")}</h3>
          <p className="text-xs text-muted-foreground">
            {open
              ? t("care.stay.medicinesHint")
              : t("care.stay.medicinesClosed")}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {fixed.length > 0 && (
            <span className="text-xs text-muted-foreground">
              {t("care.stay.givenOf", { given, total: fixed.length })}
            </span>
          )}
          {open && canPrescribe && !adding && (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              <Plus />
              {t("care.visit.addMedicine")}
            </Button>
          )}
        </div>
      </div>

      {adding && <AddOrder stayId={stay.id} onClose={() => setAdding(false)} />}

      {stay.orders.length ? (
        <div className="flex flex-col">
          {stay.orders.map((o) => {
            const doses = stay.doses.filter((d) => d.orderId === o.id)
            return (
              <div
                key={o.id}
                className="flex flex-wrap items-start gap-3 border-t py-3 first:border-t-0"
              >
                <div className="flex min-w-0 flex-[1_1_14rem] flex-col">
                  <span className="font-medium">{o.medicine}</span>
                  <span className="text-xs text-muted-foreground">
                    {[o.dose, o.often].filter(Boolean).join(" · ")}
                  </span>
                  <SupplyNote stay={stay} orderId={o.id} />
                </div>
                <div className="flex flex-[2_1_18rem] flex-wrap gap-2">
                  {o.times.length ? (
                    timesToday(o)
                      .filter((at) => open || doses.some((d) => d.time === at))
                      .map((at) => {
                        const dose = doses.find((d) => d.time === at)
                        const state = doseState(at, dose, now)
                        const recordable =
                          open && (state === "due" || state === "late")
                        return (
                          <button
                            key={at}
                            type="button"
                            disabled={!recordable}
                            title={dose?.reason}
                            aria-label={t("care.stay.doseAria", {
                              medicine: o.medicine,
                              time: at,
                              state: t(`care.stay.dose.${state}`),
                            })}
                            onClick={() => setRecording({ order: o, time: at })}
                            className={cn(
                              "flex min-w-24 flex-col items-start rounded-xl border px-2.5 py-1.5 text-left text-xs disabled:cursor-default",
                              DOSE_STYLE[state]
                            )}
                          >
                            <span className="font-semibold tabular-nums">
                              {at}
                            </span>
                            <span className="opacity-90">
                              {dose?.status === "given"
                                ? doseBy(dose)
                                : t(`care.stay.dose.${state}`)}
                            </span>
                          </button>
                        )
                      })
                  ) : (
                    <>
                      {doses.map((d) => (
                        <span
                          key={d.at}
                          className={cn(
                            "flex min-w-24 flex-col rounded-xl border px-2.5 py-1.5 text-xs",
                            DOSE_STYLE.given
                          )}
                        >
                          <span className="font-semibold tabular-nums">
                            {d.time}
                          </span>
                          <span className="opacity-90">{doseBy(d)}</span>
                        </span>
                      ))}
                      {open && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-auto self-stretch rounded-xl"
                          onClick={() => setRecording({ order: o, time: "" })}
                        >
                          {t("care.stay.giveNow")}
                        </Button>
                      )}
                      {!doses.length && !open && (
                        <span className="text-xs text-muted-foreground">
                          {t("care.stay.notGivenToday")}
                        </span>
                      )}
                    </>
                  )}
                </div>
                {open && canPrescribe && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("care.stay.stop", { medicine: o.medicine })}
                    onClick={() => void stop(o)}
                  >
                    <X />
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t("care.stay.noMedicines")}
        </p>
      )}

      {stay.orders.some((o) => o.times.length) && (
        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
          {(["given", "due", "late", "later"] as const).map((s) => (
            <span key={s} className="flex items-center gap-1.5">
              <span
                className={cn("size-2.5 rounded-[3px] border", DOSE_STYLE[s])}
              />
              {t(`care.stay.legend.${s}`)}
            </span>
          ))}
        </div>
      )}

      {recording && (
        <DoseDialog
          stayId={stay.id}
          order={recording.order}
          time={recording.time}
          onClose={() => setRecording(undefined)}
        />
      )}
    </Card>
  )
}

function doseBy(dose: Dose) {
  const first = dose.by.split(" ")
  return `${first[0]} ${first[1]?.[0] ?? ""}.`
}

/** Record one dose: given now, or not given and why. */
function DoseDialog({
  stayId,
  order,
  time,
  onClose,
}: {
  stayId: string
  order: Order
  time: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [notGiven, setNotGiven] = useState(false)
  const [reason, setReason] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function record(status: "given" | "missed") {
    if (status === "missed" && !reason.trim())
      return setError(t("care.stay.whyNotGiven"))
    setPending(true)
    setError("")
    try {
      await api(`admissions/${stayId}/doses`, {
        orderId: order.id,
        time,
        status,
        reason,
      })
      void queryClient.invalidateQueries({ queryKey: ["stay"] })
      toast.success(
        t(
          status === "given"
            ? "care.stay.toast.given"
            : "care.stay.toast.notGiven",
          {
            medicine: order.medicine,
          }
        )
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
          <DialogTitle>{order.medicine}</DialogTitle>
          <DialogDescription>
            {[
              order.dose,
              time
                ? t("care.stay.doseAt", { time })
                : t("care.stay.whenNeeded"),
            ]
              .filter(Boolean)
              .join(" · ")}
          </DialogDescription>
        </DialogHeader>
        {notGiven && (
          <Field label={t("care.stay.whyNotGivenLabel")} required>
            <Textarea
              rows={2}
              maxLength={300}
              autoFocus
              placeholder={t("care.stay.whyNotGivenHint")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <DialogFooter>
          {notGiven ? (
            <>
              <Button variant="outline" onClick={() => setNotGiven(false)}>
                {t("common.cancel")}
              </Button>
              <Button disabled={pending} onClick={() => void record("missed")}>
                {t("care.stay.saveNotGiven")}
              </Button>
            </>
          ) : (
            <>
              {time && (
                <Button variant="outline" onClick={() => setNotGiven(true)}>
                  {t("care.stay.notGiven")}
                </Button>
              )}
              <Button disabled={pending} onClick={() => void record("given")}>
                {t("care.stay.givenNow")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** A medicine added to the chart, picked from the pharmacy's list: the
 *  pharmacy sends 3 days of it to the ward. */
function AddOrder({
  stayId,
  onClose,
}: {
  stayId: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  return (
    <MedicineEntry
      ward
      addLabel={t("care.stay.addToChart")}
      onCancel={onClose}
      onAdd={async (row) => {
        try {
          await api(`admissions/${stayId}/orders`, row)
          void queryClient.invalidateQueries({ queryKey: ["stay"] })
          onClose()
        } catch (cause) {
          toast.error(errorText(cause))
          throw cause
        }
      }}
    />
  )
}

const NOTE_FILTERS = ["all", "round", "nursing"] as const

function Notes({
  stay,
  open,
  defaultKind,
}: {
  stay: Stay
  open: boolean
  defaultKind: "round" | "nursing"
}) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<(typeof NOTE_FILTERS)[number]>("all")
  const [kind, setKind] = useState(defaultKind)
  const [text, setText] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const notes = stay.notes.filter((n) => filter === "all" || n.kind === filter)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!text.trim()) return setError(t("care.stay.writeFirst"))
    setPending(true)
    setError("")
    try {
      await api(`admissions/${stay.id}/notes`, { kind, text })
      setText("")
      void queryClient.invalidateQueries({ queryKey: ["stay"] })
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Card className="gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{t("care.stay.notes")}</h3>
        <div
          className="flex gap-1.5"
          role="group"
          aria-label={t("care.stay.whoseNotes")}
        >
          {NOTE_FILTERS.map((f) => (
            <Button
              key={f}
              size="sm"
              variant={filter === f ? "default" : "outline"}
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {t(`care.stay.filter.${f}`)}
            </Button>
          ))}
        </div>
      </div>

      {open && (
        <form
          onSubmit={submit}
          className="flex flex-col gap-2 rounded-xl bg-muted/50 p-3"
        >
          <Textarea
            rows={2}
            maxLength={2000}
            aria-label={t("care.stay.newNote")}
            placeholder={t("care.stay.newNoteHint")}
            className="bg-card"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex rounded-full bg-muted p-1"
              role="radiogroup"
              aria-label={t("care.stay.noteKind")}
            >
              {(["round", "nursing"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  onClick={() => setKind(k)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs",
                    kind === k
                      ? "bg-card font-semibold shadow-sm"
                      : "text-muted-foreground"
                  )}
                >
                  {t(`care.stay.kind.${k}`)}
                </button>
              ))}
            </div>
            <Button type="submit" size="sm" disabled={pending}>
              {t("care.stay.addNote")}
            </Button>
          </div>
        </form>
      )}

      {notes.length ? (
        <div className="flex flex-col">
          {notes.map((n) => (
            <NoteRow key={n.id} note={n} language={i18n.language} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t("care.stay.noNotes")}
        </p>
      )}
    </Card>
  )
}

function NoteRow({ note, language }: { note: StayNote; language: string }) {
  const { t } = useTranslation()
  return (
    <div className="flex gap-4 border-t py-3 first:border-t-0">
      <div className="flex w-24 shrink-0 flex-col">
        <span className="text-sm font-medium tabular-nums">
          {time(note.at)}
        </span>
        <span className="text-xs text-muted-foreground">
          {day(note.at, language)}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-semibold",
              note.kind === "round"
                ? "bg-primary text-primary-foreground"
                : note.kind === "admission"
                  ? "bg-brand-gold/25 text-brand-900 dark:text-brand-gold"
                  : "bg-muted"
            )}
          >
            {t(`care.stay.kind.${note.kind}`)}
          </span>
          <span className="text-xs text-muted-foreground">
            {note.role === "doctor" ? `Dr. ${note.by}` : note.by}
          </span>
        </span>
        <p className="text-sm leading-relaxed whitespace-pre-line">
          {note.text}
        </p>
      </div>
    </div>
  )
}

/** Readings across the stay, oldest to newest, red when out of range. */
function Observations({
  observations,
  onRecord,
}: {
  observations: Vitals[]
  onRecord?: () => void
}) {
  const { t, i18n } = useTranslation()
  const shown = observations.slice(-6)
  const all: {
    label: string
    value: (v: Vitals) => string | undefined
    bad: (v: Vitals) => boolean
  }[] = [
    {
      label: t("care.short.temperature"),
      value: (v) => v.temperature?.toString(),
      bad: (v) => !!flagOf("temperature", v.temperature),
    },
    {
      label: t("care.short.pulse"),
      value: (v) => v.pulse?.toString(),
      bad: (v) => !!flagOf("pulse", v.pulse),
    },
    {
      label: t("care.short.pressure"),
      value: (v) =>
        v.systolic && v.diastolic ? `${v.systolic}/${v.diastolic}` : undefined,
      bad: (v) => !!pressureFlag(v),
    },
    {
      label: "SpO₂",
      value: (v) => v.spo2?.toString(),
      bad: (v) => !!flagOf("spo2", v.spo2),
    },
    {
      label: t("care.stay.breaths"),
      value: (v) => v.respiration?.toString(),
      bad: (v) => !!flagOf("respiration", v.respiration),
    },
    {
      label: t("care.stay.sugar"),
      value: (v) => v.sugar?.toString(),
      bad: (v) => !!flagOf("sugar", v.sugar),
    },
  ]
  const rows = all.filter((row) =>
    shown.some((v) => row.value(v) !== undefined)
  )

  return (
    <Card className="gap-3 p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{t("care.stay.vitals")}</h3>
        {onRecord && (
          <Button variant="link" className="h-auto p-0" onClick={onRecord}>
            <HeartPulse />
            {t("care.vitals.record")}
          </Button>
        )}
      </div>
      {shown.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-muted-foreground">
                <th />
                {shown.map((v) => (
                  <th
                    key={v.takenAt}
                    className="px-1.5 py-1 text-right font-medium whitespace-nowrap"
                  >
                    <div>
                      {day(v.takenAt, i18n.language).replace(/^\S+\s/, "")}
                    </div>
                    <div>{time(v.takenAt)}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-t">
                  <td className="py-2 pr-2 whitespace-nowrap text-muted-foreground">
                    {row.label}
                  </td>
                  {shown.map((v) => (
                    <td
                      key={v.takenAt}
                      className={cn(
                        "px-1.5 py-2 text-right whitespace-nowrap tabular-nums",
                        row.bad(v) && "font-semibold text-destructive"
                      )}
                    >
                      {row.value(v) ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t("care.stay.noVitals")}
        </p>
      )}
      {shown.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {t("care.stay.vitalsHint", {
            name: shown.at(-1)!.takenBy,
          })}
        </p>
      )}
    </Card>
  )
}

/** Under a chart line: where the pharmacy's 3-day supply stands. */
function SupplyNote({ stay, orderId }: { stay: Stay; orderId: string }) {
  const { t } = useTranslation()
  const rx = stay.pharmacy.find(
    (x) => x.source === "ward" && x.lines.some((l) => l.orderId === orderId)
  )
  const line = rx?.lines.find((l) => l.orderId === orderId)
  if (!rx || !line) return null
  const out =
    line.outcome === "out" ||
    (rx.status === "waiting" && (!line.medicineId || line.onHand === 0))
  return (
    <span
      className={cn(
        "text-xs",
        out ? "font-semibold text-destructive" : "text-muted-foreground"
      )}
    >
      {out
        ? t("pharm.supply.out")
        : rx.status === "waiting"
          ? t("pharm.supply.waiting")
          : rx.status === "ready"
            ? t("pharm.supply.ready")
            : rx.status === "given"
              ? t("pharm.supply.sent", { time: clock(rx.givenAt) })
              : t("pharm.supply.returned")}
    </span>
  )
}
