import { useContext, useEffect, useRef, useState } from "react"
import { Link, useNavigate, useParams } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { Info, Search, Star, X } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { BackButton } from "@/components/back-button"
import { ErrorNote, Field } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useDebouncedValue } from "@/hooks/use-debounced-value"
import { AuthContext } from "@/lib/auth"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { ageOnDate, fullName, kigaliDate, patientNumber } from "@/lib/patients"
import { rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import { EMERGENCY } from "@/pages/intake/departments"
import { useDepartmentNames, unitLabel } from "@/lib/departments"
import { minutesSince, timeLabel } from "@/pages/queue/queue"
import { useWait } from "@/pages/queue/queue-lane"
import {
  OUTCOMES,
  EMERGENCY_OUTCOMES,
  useVisit,
  useWards,
  type Consultation,
  type Diagnosis,
  type Outcome,
  type Visit,
  type Ward,
} from "./care"
import { useOrders } from "@/pages/diagnostics/diagnostics"
import { TestsCard } from "@/pages/diagnostics/tests-card"
import { useMedicines } from "@/pages/pharmacy/pharmacy"
import { MedicineEntry, PickedRows } from "@/pages/pharmacy/medicine-picker"
import { PharmacyStatus } from "@/pages/pharmacy/pharmacy-status"
import { VitalsGrid } from "./care-parts"
import { searchDiagnoses } from "./diagnoses"
import { VitalsDialog } from "./vitals-dialog"
import { AllergyNotice } from "@/pages/patients/health-card"

const FOLLOW_UP_DAYS = [3, 7, 14, 28]

const dateLabel = (iso: string, language: string) =>
  new Intl.DateTimeFormat(language, {
    timeZone: "Africa/Kigali",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso))

/** /opd/visits/:id: the doctor's record of one visit. */
export function VisitPage() {
  const { id = "" } = useParams()
  const { t } = useTranslation()
  const visit = useVisit(id)
  usePageTitle(
    visit.data
      ? t("care.visit.title", { ticket: visit.data.ticket })
      : t("care.opd.title")
  )
  if (visit.error) return <ErrorNote>{errorText(visit.error)}</ErrorNote>
  if (!visit.data) return <ProgressBar />
  return <VisitForm key={visit.data.id} visit={visit.data} />
}

function VisitForm({ visit }: { visit: Visit }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const wait = useWait()
  const wards = useWards()
  const finished = visit.status === "done"
  const auth = useContext(AuthContext)
  const canChange =
    auth?.user?.role === "doctor" || auth?.user?.role === "admin"
  const canOrder =
    (visit.status === "with-doctor" || visit.status === "investigations") &&
    canChange &&
    (auth?.user.role === "admin" ||
      !visit.doctorId ||
      auth?.user.doctorId === visit.doctorId)
  const orders = useOrders({ encounterId: visit.id })
  const blocked = orders.error
    ? "flow.loadError"
    : !orders.data
      ? "diag.loading"
      : orders.data.some((o) => !o.done)
        ? "flow.sent"
        : visit.status === "investigations"
          ? "flow.returnHint"
          : orders.data.some((o) => !o.reviewedAt)
            ? "flow.reviewHint"
            : ""
  const start = visit.consultation
  const [form, setForm] = useState<Consultation>({
    diagnoses: [],
    prescriptions: [],
    ...start,
  })
  const medicines = useMedicines()
  const external = form.prescriptions.filter(
    (line) =>
      line.outside ??
      (!line.medicineId ||
        (medicines.data?.find((m) => m.id === line.medicineId)?.onHand ?? 0) ===
          0)
  )
  const outsideOnly =
    external.length > 0 && external.length === form.prescriptions.length
  const [followUpDays, setFollowUpDays] = useState(start?.followUpDays ?? 7)
  const [saved, setSaved] = useState<"idle" | "saving" | "saved" | "error">(
    "idle"
  )
  const [vitalsOpen, setVitalsOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  // Saved as the doctor types, a moment after they stop.
  const debounced = useDebouncedValue(form, 800)
  const lastSaved = useRef(JSON.stringify(form))
  useEffect(() => {
    const body = JSON.stringify(debounced)
    if (finished || body === lastSaved.current) return
    lastSaved.current = body
    let stale = false
    api(`visits/${visit.id}`, debounced, "PATCH")
      .then(() => !stale && setSaved("saved"))
      .catch(() => {
        lastSaved.current = ""
        if (!stale) setSaved("error")
      })
    return () => {
      stale = true
    }
  }, [debounced, finished, visit.id])

  const set = <K extends keyof Consultation>(
    key: K,
    value: Consultation[K]
  ) => {
    setForm((current) => ({ ...current, [key]: value }))
    setSaved("saving")
  }

  async function leave() {
    setPending(true)
    try {
      await api("visits/" + visit.id, { ...form, followUpDays }, "PATCH")
      for (const key of ["queue", "visit", "dashboard"])
        void queryClient.invalidateQueries({ queryKey: [key] })
      navigate("/opd")
    } catch (cause) {
      setError(errorText(cause))
      setPending(false)
    }
  }

  async function finish() {
    setPending(true)
    setError("")
    try {
      const result = await api<{
        outsideOnly?: boolean
        followUp?: { startsAt: string }
        referral?: { ticket: string }
      }>(`visits/${visit.id}/finish`, { ...form, followUpDays })
      for (const key of [
        "queue",
        "visit",
        "medicines",
        "prescriptions",
        "bills",
        "dashboard",
        "appointments",
        "admissions",
        "intake-history",
      ])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(
        form.outcome === "follow-up" && result.followUp
          ? t("care.visit.toast.followUp", {
              name: visit.patientName,
              when: `${dateLabel(result.followUp.startsAt, i18n.language)} ${timeLabel(result.followUp.startsAt)}`,
            })
          : form.outcome === "refer" && result.referral
            ? t("care.visit.toast.referred", {
                name: visit.patientName,
                ticket: result.referral.ticket,
              })
            : form.outcome === "admit"
              ? t("care.visit.toast.admit", { name: visit.patientName })
              : form.outcome === "theatre" ||
                  form.outcome === "transfer" ||
                  form.outcome === "died"
                ? t(`care.visit.toast.${form.outcome}`, {
                    name: visit.patientName,
                    hospital: form.transferTo,
                  })
                : result.outsideOnly
                  ? t("pharm.pick.directBilling")
                  : t("care.visit.toast.home", { name: visit.patientName })
      )
      navigate("/opd")
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  const p = visit.patient
  const initials = `${p.firstName[0] ?? ""}${p.lastName[0] ?? ""}`

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackButton to="/opd">{t("care.visit.back")}</BackButton>
        <span className="text-sm text-muted-foreground" role="status">
          {finished
            ? t("care.visit.finishedAt", {
                time: timeLabel(visit.doneAt ?? visit.arrivedAt),
              })
            : saved === "saving"
              ? t("care.visit.saving")
              : saved === "saved"
                ? t("care.visit.saved")
                : saved === "error"
                  ? t("care.visit.saveFailed")
                  : t("care.visit.autosave")}
        </span>
      </div>

      <section className="flex flex-wrap items-center gap-4 rounded-3xl border-t-4 border-brand-gold bg-sidebar px-6 py-5 text-sidebar-foreground">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-gold/20 text-lg font-bold text-brand-gold">
          {initials}
        </span>
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col">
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
                t("care.visit.blood", {
                  group: p.bloodGroup
                    .replace("_POSITIVE", "+")
                    .replace("_NEGATIVE", "-"),
                }),
              `${visit.ticket} · ${unitLabel(visit.department)}`,
              !finished &&
                t("care.visit.since", {
                  wait: wait(minutesSince(visit.startedAt ?? visit.arrivedAt)),
                }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link to={`/patients/${p.id}`} />}
          className="border-white/30 bg-transparent text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-foreground"
        >
          {t("care.visit.fullRecord")}
        </Button>
      </section>

      <AllergyNotice patientId={p.id} />

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <aside className="flex flex-col gap-5 lg:w-80 lg:shrink-0">
          {visit.triage && (
            <Card className="gap-2 p-4 text-sm wrap-anywhere">
              <h3 className="font-semibold">
                {t("nav.triage")} ·{" "}
                {t(
                  visit.triage.priority === "urgent"
                    ? "queue.urgent"
                    : "queue.normal"
                )}
              </h3>
              <p>{visit.triage.complaint}</p>
              {visit.triage.readings.takenAt !== visit.vitals?.takenAt && (
                <>
                  <VitalsGrid vitals={visit.triage.readings} />
                  <p>{visit.triage.readings.note}</p>
                </>
              )}
              <span className="text-xs text-muted-foreground">
                {visit.triage.readings.takenBy} ·{" "}
                {timeLabel(visit.triage.readings.takenAt)}
              </span>
            </Card>
          )}
          <Card className="gap-3 p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">
                {visit.vitals
                  ? t("care.visit.vitalsAt", {
                      time: timeLabel(visit.vitals.takenAt),
                    })
                  : t("care.visit.vitals")}
              </h3>
              {!finished && (
                <Button
                  variant="link"
                  className="h-auto p-0"
                  onClick={() => setVitalsOpen(true)}
                >
                  {visit.vitals
                    ? t("care.visit.update")
                    : t("care.opd.takeVitals")}
                </Button>
              )}
            </div>
            {visit.vitals ? (
              <>
                <VitalsGrid vitals={visit.vitals} />
                <p className="text-xs text-muted-foreground">
                  {t("care.visit.takenBy", { name: visit.vitals.takenBy })}
                  {visit.vitals.note && ` · ${visit.vitals.note}`}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("care.opd.noVitals")}
              </p>
            )}
          </Card>

          <Card className="gap-1 p-4">
            <h3 className="mb-1 font-semibold">{t("care.visit.earlier")}</h3>
            {visit.history.length ? (
              visit.history.map((h) => (
                <div
                  key={h.id}
                  className="flex flex-col gap-0.5 border-t py-2.5"
                >
                  <span className="text-xs text-muted-foreground">
                    {[dateLabel(h.arrivedAt, i18n.language), h.doctorName]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <span className="text-sm font-medium">
                    {h.consultation?.diagnoses.find((d) => d.main)?.label ??
                      unitLabel(h.department)}
                  </span>
                  {h.consultation?.outcome && (
                    <span className="text-xs text-muted-foreground">
                      {t(`care.outcome.${h.consultation.outcome}`)}
                      {h.consultation.prescriptions.length > 0 &&
                        ` · ${h.consultation.prescriptions.map((m) => m.medicine).join(", ")}`}
                    </span>
                  )}
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("care.visit.firstVisit")}
              </p>
            )}
          </Card>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <fieldset disabled={!canOrder} className="contents">
            <Step title={t("care.visit.step1")}>
              {visit.triage && !form.complaint && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    set("complaint", visit.triage?.complaint.slice(0, 300))
                  }
                >
                  {t("flow.copy")}
                </Button>
              )}
              <Field label={t("care.visit.complaint")}>
                <Input
                  maxLength={300}
                  value={form.complaint ?? ""}
                  onChange={(e) => set("complaint", e.target.value)}
                />
              </Field>
              <Field label={t("care.visit.history")}>
                <Textarea
                  rows={3}
                  maxLength={4000}
                  value={form.history ?? ""}
                  onChange={(e) => set("history", e.target.value)}
                />
              </Field>
            </Step>

            <Step title={t("care.visit.step2")}>
              <Textarea
                rows={3}
                maxLength={4000}
                aria-label={t("care.visit.step2")}
                value={form.examination ?? ""}
                onChange={(e) => set("examination", e.target.value)}
              />
            </Step>
          </fieldset>
          <TestsCard
            priority={visit.priority === "urgent"}
            patientId={visit.patientId}
            encounterId={visit.id}
            subtitle={[
              [rankLabel(visit.patient.rank), visit.patientName]
                .filter(Boolean)
                .join(" "),
              patientNumber(visit.patient.number),
              `${t("diag.opd")} ${visit.ticket}`,
            ].join(" · ")}
            canOrder={canOrder}
          />

          <fieldset disabled={!canOrder} className="contents">
            <Step title={t("care.visit.step3")}>
              <Field label={t("flow.provisional")}>
                <Input
                  maxLength={500}
                  value={form.provisional ?? ""}
                  onChange={(e) => set("provisional", e.target.value)}
                />
              </Field>
              <p className="text-sm font-medium">{t("flow.final")}</p>
              <DiagnosisPicker
                value={form.diagnoses}
                onChange={(next) => set("diagnoses", next)}
                readOnly={!canOrder}
              />
            </Step>
          </fieldset>

          <Step title={t("care.visit.step4")}>
            {!canOrder ? (
              visit.pharmacy ? (
                <>
                  <PharmacyStatus rx={visit.pharmacy} canChange={canChange} />
                  <PickedRows
                    rows={form.prescriptions.filter((line) => line.outside)}
                  />
                </>
              ) : (
                <>
                  {form.prescriptions.length ? (
                    <PickedRows rows={form.prescriptions} />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {t("care.visit.noMedicine")}
                    </p>
                  )}
                  {form.outcome === "admit" &&
                    form.prescriptions.length > 0 && (
                      <p className="text-xs text-muted-foreground">
                        {t("pharm.pick.toChart")}
                      </p>
                    )}
                </>
              )
            ) : (
              <>
                {form.prescriptions.length ? (
                  <PickedRows
                    rows={form.prescriptions}
                    onRemove={(index) =>
                      set(
                        "prescriptions",
                        form.prescriptions.filter((_, i) => i !== index)
                      )
                    }
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {t("care.visit.noMedicine")}
                  </p>
                )}
                <MedicineEntry
                  onAdd={(row) =>
                    set("prescriptions", [...form.prescriptions, row])
                  }
                />
                {form.prescriptions.length > 0 && medicines.data && (
                  <div className="flex items-start gap-2.5 rounded-xl bg-brand-gold/15 px-3.5 py-3 text-[13px] text-muted-foreground">
                    <Info
                      className="mt-0.5 size-4 shrink-0 text-[#8a7a45] dark:text-brand-gold"
                      aria-hidden
                    />
                    <span>
                      {t(
                        form.outcome === "admit"
                          ? "pharm.pick.toChart"
                          : outsideOnly
                            ? form.outcome === "refer"
                              ? "pharm.pick.external"
                              : "pharm.pick.directBilling"
                            : external.length
                              ? "pharm.pick.mixed"
                              : "pharm.pick.goesToPharmacy"
                      )}
                    </span>
                  </div>
                )}
              </>
            )}
          </Step>

          <fieldset disabled={!canOrder} className="contents">
            <Step title={t("care.visit.step5")}>
              <div role="radiogroup" className="grid gap-2 sm:grid-cols-4">
                {(visit.department === EMERGENCY
                  ? [...OUTCOMES, ...EMERGENCY_OUTCOMES]
                  : OUTCOMES
                ).map((outcome) => (
                  <button
                    key={outcome}
                    type="button"
                    role="radio"
                    aria-checked={form.outcome === outcome}
                    onClick={() => set("outcome", outcome)}
                    className={cn(
                      "flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:opacity-70",
                      form.outcome === outcome
                        ? "border-primary bg-brand-50 ring-1 ring-primary dark:bg-primary/15"
                        : "hover:bg-muted"
                    )}
                  >
                    <span className="text-sm font-medium">
                      {t(`care.outcome.${outcome}`)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t(`care.outcomeHint.${outcome}`)}
                    </span>
                  </button>
                ))}
              </div>
              <OutcomeDetails
                outcome={form.outcome}
                finished={finished}
                form={form}
                set={set}
                department={visit.department}
                followUpDays={followUpDays}
                setFollowUpDays={setFollowUpDays}
                wards={wards.data ?? []}
                language={i18n.language}
              />
            </Step>

            {error && <ErrorNote>{error}</ErrorNote>}
            {canOrder && blocked && (
              <p role="status" className="rounded-xl bg-muted p-3 text-sm">
                {t(blocked)}
              </p>
            )}
            {canOrder && (
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={pending}
                  onClick={() => void leave()}
                >
                  {t("care.visit.later")}
                </Button>
                <Button
                  type="button"
                  size="lg"
                  disabled={
                    pending ||
                    !!blocked ||
                    !form.diagnoses.length ||
                    !form.outcome ||
                    visit.status !== "with-doctor"
                  }
                  onClick={() => void finish()}
                >
                  {pending
                    ? t("common.saving")
                    : form.outcome === "admit"
                      ? t("care.visit.finishAdmit")
                      : t("care.visit.finish")}
                </Button>
              </div>
            )}
          </fieldset>
        </div>
      </div>

      {vitalsOpen && (
        <VitalsDialog entry={visit} onClose={() => setVitalsOpen(false)} />
      )}
    </div>
  )
}

function Step({
  title,
  action,
  children,
}: {
  title: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Card className="gap-3.5 p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </Card>
  )
}

/** Search ICD-10 by code or words; the first pick is the main one, and a
 *  star moves it. Anything not on the list is added as typed. */
function DiagnosisPicker({
  value,
  onChange,
  readOnly,
}: {
  value: Diagnosis[]
  onChange: (next: Diagnosis[]) => void
  readOnly: boolean
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState("")
  const matches = searchDiagnoses(query, value)
  const add = (d: Diagnosis) => {
    onChange([...value, { ...d, main: value.length === 0 }])
    setQuery("")
  }
  return (
    <div className="flex flex-col gap-3">
      {!readOnly && (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label={t("care.visit.searchDiagnosis")}
            placeholder={t("care.visit.searchDiagnosis")}
            className="pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                if (matches[0]) add(matches[0])
                else if (query.trim()) add({ code: "—", label: query.trim() })
              }
            }}
          />
          {query.trim() && (
            <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border bg-popover shadow-md">
              {matches.map((d) => (
                <button
                  key={d.code}
                  type="button"
                  onClick={() => add(d)}
                  className="flex w-full gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <span className="w-14 font-mono text-muted-foreground">
                    {d.code}
                  </span>
                  {d.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => add({ code: "—", label: query.trim() })}
                className="flex w-full px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted"
              >
                {t("care.visit.addAsTyped", { text: query.trim() })}
              </button>
            </div>
          )}
        </div>
      )}
      {value.length ? (
        <div className="flex flex-wrap gap-2">
          {value.map((d) => (
            <span
              key={`${d.code}-${d.label}`}
              className={cn(
                "flex items-center gap-1.5 rounded-full py-1 pr-1.5 pl-3 text-sm",
                d.main ? "bg-primary text-primary-foreground" : "bg-muted"
              )}
            >
              {d.code !== "—" && (
                <span className="font-mono opacity-80">{d.code}</span>
              )}
              {d.label}
              {d.main && (
                <span className="opacity-75">· {t("care.visit.main")}</span>
              )}
              {!readOnly && !d.main && (
                <button
                  type="button"
                  aria-label={t("care.visit.makeMain", { label: d.label })}
                  onClick={() =>
                    onChange(value.map((x) => ({ ...x, main: x === d })))
                  }
                  className="rounded-full p-0.5 hover:bg-black/10"
                >
                  <Star className="size-3.5" />
                </button>
              )}
              {!readOnly && (
                <button
                  type="button"
                  aria-label={t("care.visit.remove", { label: d.label })}
                  onClick={() => {
                    const rest = value.filter((x) => x !== d)
                    if (d.main && rest[0]) rest[0] = { ...rest[0], main: true }
                    onChange(rest)
                  }}
                  className="rounded-full p-0.5 hover:bg-black/10"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t("care.visit.noDiagnosis")}
        </p>
      )}
    </div>
  )
}

/** What each outcome needs: when to come back, where to, which ward. */
function OutcomeDetails({
  outcome,
  finished,
  form,
  set,
  department,
  followUpDays,
  setFollowUpDays,
  wards,
  language,
}: {
  outcome?: Outcome
  finished: boolean
  form: Consultation
  set: <K extends keyof Consultation>(key: K, value: Consultation[K]) => void
  department: string
  followUpDays: number
  setFollowUpDays: (days: number) => void
  wards: Ward[]
  language: string
}) {
  const departmentNames = useDepartmentNames()
  const { t } = useTranslation()
  if (!outcome) return null
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-muted/50 p-4 text-sm">
      {outcome === "home" && (
        <p className="text-muted-foreground">{t("care.visit.homeHint")}</p>
      )}
      {outcome === "follow-up" &&
        (finished && form.followUpAt ? (
          <p>
            {t("care.visit.followUpBooked", {
              when: `${dateLabel(form.followUpAt, language)} ${timeLabel(form.followUpAt)}`,
            })}
          </p>
        ) : (
          <Field label={t("care.visit.followUpIn")} className="sm:w-64">
            <OptionSelect
              value={String(followUpDays)}
              onChange={(v) => setFollowUpDays(Number(v))}
              options={FOLLOW_UP_DAYS.map((d) => ({
                value: String(d),
                label: t("care.visit.days", { count: d }),
              }))}
            />
          </Field>
        ))}
      {outcome === "refer" && (
        <Field label={t("care.visit.referTo")} className="sm:w-80">
          <OptionSelect
            value={form.referTo ?? ""}
            placeholder={t("intake.selectDepartment")}
            onChange={(v) => set("referTo", v)}
            options={departmentNames
              .filter((d) => d !== department)
              .map((d) => ({
                value: d,
                label: unitLabel(d),
              }))}
          />
        </Field>
      )}
      {outcome === "admit" && (
        <>
          <div
            role="radiogroup"
            aria-label={t("care.admit.ward")}
            className="grid gap-2 sm:grid-cols-4"
          >
            {wards
              .filter((w) => w.open || form.admitWard === w.id)
              .map((w) => (
                <button
                  key={w.id}
                  type="button"
                  role="radio"
                  aria-checked={form.admitWard === w.id}
                  onClick={() => set("admitWard", w.id)}
                  className={cn(
                    "flex flex-col items-start rounded-xl border bg-card px-3 py-2 text-left",
                    form.admitWard === w.id &&
                      "border-primary ring-1 ring-primary"
                  )}
                >
                  <span className="font-medium">{unitLabel(w.name)}</span>
                  <span className="text-xs text-muted-foreground">
                    {t("care.admit.free", { count: w.free })}
                  </span>
                </button>
              ))}
          </div>
          <Field label={t("care.admit.reason")} required>
            <Input
              maxLength={300}
              value={form.admitReason ?? ""}
              onChange={(e) => set("admitReason", e.target.value)}
            />
          </Field>
          <p className="text-muted-foreground">{t("care.visit.admitHint")}</p>
        </>
      )}
      {outcome === "theatre" && (
        <Field label={t("care.emergency.theatreReason")} required>
          <Input
            maxLength={300}
            value={form.theatreReason ?? ""}
            onChange={(e) => set("theatreReason", e.target.value)}
          />
        </Field>
      )}
      {outcome === "transfer" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("care.emergency.transferTo")} required>
            <Input
              maxLength={150}
              value={form.transferTo ?? ""}
              onChange={(e) => set("transferTo", e.target.value)}
            />
          </Field>
          <Field label={t("care.emergency.transferReason")} required>
            <Input
              maxLength={300}
              value={form.transferReason ?? ""}
              onChange={(e) => set("transferReason", e.target.value)}
            />
          </Field>
        </div>
      )}
      {outcome === "died" &&
        (finished && form.deathAt ? (
          <p>
            {t("care.emergency.diedAt", {
              when: `${dateLabel(form.deathAt, language)} ${timeLabel(form.deathAt)}`,
            })}
          </p>
        ) : (
          <>
            <Field label={t("care.emergency.deathCause")} required>
              <Input
                maxLength={300}
                value={form.deathCause ?? ""}
                onChange={(e) => set("deathCause", e.target.value)}
              />
            </Field>
            <p className="text-muted-foreground">
              {t("care.emergency.diedHint")}
            </p>
          </>
        ))}
    </div>
  )
}
