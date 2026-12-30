import { EMERGENCY } from "@/pages/intake/departments"
import { InvestigationQueues } from "@/pages/queue/investigation-queues"
import { useContext, useState } from "react"
import { Link, useNavigate } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import {
  ArrowRight,
  BellRing,
  Building2,
  HeartPulse,
  Stethoscope,
} from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { AuthContext } from "@/lib/auth"
import { doctorName, useDoctors } from "@/lib/doctors"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { hoursOn, kigaliDate } from "@/lib/schedule"
import { cn } from "@/lib/utils"
import { AlertDot } from "@/pages/diagnostics/alert-dot"
import {
  minutesSince,
  timeLabel,
  useTodayQueue,
  type QueueEntry,
} from "@/pages/queue/queue"
import { needsTriage } from "./triage"
import { useWait } from "@/pages/queue/queue-lane"
import { VitalsChips } from "./care-parts"
import { VitalsDialog } from "./vitals-dialog"
import { unitLabel } from "@/lib/departments"

/**
 * /opd: one doctor's day. Who is with them now, who waits next in their
 * departments (urgent first), and who they have seen today. A doctor sees
 * their own day; others pick whose day to look at.
 */
/** The department picker's "All departments" choice. */
const ALL = "all"

export function OpdPage() {
  const { t } = useTranslation()
  usePageTitle(t("care.opd.title"))
  const auth = useContext(AuthContext)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const queue = useTodayQueue()
  const doctors = useDoctors()
  const wait = useWait()

  const today = kigaliDate(new Date())
  const onDuty = (doctors.data ?? []).filter((d) => hoursOn(d.schedule, today))
  const own = auth?.user.doctorId
  const [picked, setPicked] = useState<string>()
  const [department, setDepartment] = useState(ALL)
  const allDepartments = [
    ...new Set(
      (doctors.data ?? []).flatMap((d) => d.schedule?.departments ?? [])
    ),
  ].sort()
  const inDepartment = (doctors.data ?? []).filter(
    (d) => department === ALL || d.schedule?.departments.includes(department)
  )
  const doctorId =
    own ??
    Number(
      (inDepartment.some((d) => String(d.id) === picked) && picked) ||
        (onDuty.find((d) => inDepartment.includes(d)) ?? inDepartment[0])?.id
    )
  const doctor = doctors.data?.find((d) => d.id === doctorId)
  const departments = doctor?.schedule?.departments ?? []

  const [scope, setScope] = useState<"mine" | "all">("mine")
  const [vitalsFor, setVitalsFor] = useState<QueueEntry>()
  const [busy, setBusy] = useState(false)

  const entries = queue.data ?? []
  const withMe = entries.filter(
    (e) =>
      e.doctorId === doctorId &&
      (e.status === "called" || e.status === "with-doctor")
  )
  const waiting = entries.filter(
    (e) =>
      e.status === "waiting" &&
      !needsTriage(e) &&
      (departments.includes(e.department) || e.department === EMERGENCY) &&
      (scope === "all" ||
        e.bookedDoctorId === undefined ||
        e.bookedDoctorId === doctorId)
  )
  const seen = entries
    .filter((e) => e.status === "done" && e.doctorId === doctorId)
    .sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""))
  const admitted = seen.filter(
    (e) => e.consultation?.outcome === "admit"
  ).length

  async function run(path: string, success: string, then?: () => void) {
    setBusy(true)
    try {
      await api(path, { doctorId })
      await queryClient.invalidateQueries({ queryKey: ["visit"] })
      void queryClient.invalidateQueries({ queryKey: ["queue"] })
      toast.success(success)
      then?.()
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            {[
              doctor && departments.map(unitLabel).join(", "),
              doctor?.schedule?.services?.map(unitLabel).join(", "),
              doctor && t("care.opd.today"),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <h2 className="text-2xl font-semibold">
            {doctor
              ? t("care.opd.dayOf", { name: doctorName(doctor) })
              : t("care.opd.title")}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {own === undefined && (
            <OptionSelect
              aria-label={t("care.opd.department")}
              className="w-64"
              icon={<Building2 />}
              value={department}
              onChange={setDepartment}
              options={[
                { value: ALL, label: t("intake.allDepartments") },
                ...allDepartments.map((d) => ({
                  value: d,
                  label: unitLabel(d),
                })),
              ]}
            />
          )}
          {own === undefined && (
            <OptionSelect
              aria-label={t("care.opd.whoseDay")}
              className="w-72"
              icon={<Stethoscope />}
              value={doctor ? String(doctor.id) : ""}
              placeholder={t("care.opd.whoseDay")}
              onChange={setPicked}
              options={inDepartment.map((d) => ({
                value: String(d.id),
                label: doctorName(d),
              }))}
            />
          )}
          <div
            role="group"
            aria-label={t("care.opd.whose")}
            className="flex rounded-full bg-muted p-1"
          >
            {(["mine", "all"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={scope === value}
                onClick={() => setScope(value)}
                className={cn(
                  "h-8 rounded-full px-3.5 text-sm transition-colors",
                  scope === value
                    ? "bg-card font-medium shadow-sm"
                    : "text-muted-foreground"
                )}
              >
                {value === "mine" ? t("care.opd.mine") : t("care.opd.all")}
              </button>
            ))}
          </div>
        </div>
      </div>

      {queue.error && <ErrorNote>{errorText(queue.error)}</ErrorNote>}
      {doctor && !departments.length && (
        <ErrorNote>{t("care.opd.noSchedule")}</ErrorNote>
      )}

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          {withMe.length ? (
            withMe.map((entry) => (
              <WithMeCard
                key={entry.id}
                entry={entry}
                busy={busy}
                onStart={() =>
                  void run(
                    `queue/${entry.id}/start`,
                    t("queue.toast.started", { name: entry.patientName }),
                    () => navigate(`/opd/visits/${entry.id}`)
                  )
                }
              />
            ))
          ) : (
            <Card className="flex-row items-center gap-4 px-6 py-5">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                <Stethoscope className="size-5" />
              </span>
              <div>
                <p className="font-medium">{t("care.opd.nobodyWithYou")}</p>
                <p className="text-sm text-muted-foreground">
                  {waiting.length
                    ? t("care.opd.callNext")
                    : t("care.opd.nobodyWaiting")}
                </p>
              </div>
            </Card>
          )}

          <InvestigationQueues
            entries={entries.filter(
              (e) =>
                e.doctorId === doctorId ||
                (!e.doctorId && auth?.user.role === "admin")
            )}
            busy={busy || auth?.user.role === "nurse"}
            resume={(entry) =>
              void run("queue/" + entry.id + "/resume", t("flow.resumed"), () =>
                navigate("/opd/visits/" + entry.id)
              )
            }
          />
          <Card className="gap-1 p-5">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h3 className="font-semibold">{t("care.opd.upNext")}</h3>
              <span className="text-xs text-muted-foreground">
                {scope === "mine"
                  ? t("care.opd.mineHint")
                  : t("care.opd.allHint")}
              </span>
            </div>
            {queue.isPending ? (
              <p className="py-2 text-sm text-muted-foreground">
                {t("queue.loading")}
              </p>
            ) : waiting.length ? (
              waiting.map((entry, index) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center gap-3 border-t py-3"
                >
                  <span className="w-16 font-mono text-sm font-bold">
                    {entry.ticket}
                  </span>
                  <div className="min-w-0 flex-[1_1_12rem]">
                    <span className="flex min-w-0 items-center">
                      <Link
                        to={`/patients/${entry.patientId}`}
                        className="block truncate text-sm font-medium hover:underline"
                      >
                        {entry.patientName}
                      </Link>
                      <AlertDot patientId={entry.patientId} />
                    </span>
                    <span
                      className={cn(
                        "block truncate text-xs",
                        entry.priority === "urgent"
                          ? "font-semibold text-destructive"
                          : "text-muted-foreground"
                      )}
                    >
                      {entryMeta(entry, t, doctorId)}
                    </span>
                  </div>
                  {entry.vitals ? (
                    <button
                      type="button"
                      onClick={() => setVitalsFor(entry)}
                      className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold hover:bg-muted/70"
                    >
                      {t("care.opd.vitalsTaken")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setVitalsFor(entry)}
                      className="flex items-center gap-1 rounded-full border border-dashed px-2.5 py-0.5 text-xs font-semibold text-muted-foreground hover:bg-muted"
                    >
                      <HeartPulse className="size-3.5" />
                      {t("care.opd.takeVitals")}
                    </button>
                  )}
                  <span className="w-16 text-right text-xs text-muted-foreground">
                    {wait(minutesSince(entry.arrivedAt))}
                  </span>
                  {index === 0 ? (
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          `queue/${entry.id}/call`,
                          t("queue.toast.called", { ticket: entry.ticket })
                        )
                      }
                    >
                      <BellRing />
                      {t("care.opd.callIn")}
                    </Button>
                  ) : (
                    <span className="w-[5.5rem]" />
                  )}
                </div>
              ))
            ) : (
              <p className="border-t py-3 text-sm text-muted-foreground">
                {t("care.opd.nobodyWaiting")}
              </p>
            )}
          </Card>
        </div>

        <aside className="flex flex-col gap-5 xl:w-88 xl:shrink-0">
          <Card className="grid grid-cols-3 gap-3 px-5 py-4">
            <Figure label={t("care.opd.seen")} value={seen.length} />
            <Figure label={t("care.opd.waiting")} value={waiting.length} />
            <Figure label={t("care.opd.admitted")} value={admitted} />
          </Card>
          <Card className="gap-1 px-5 py-4">
            <h3 className="mb-1 font-semibold">{t("care.opd.seenToday")}</h3>
            {seen.length ? (
              seen.map((entry) => (
                <Link
                  key={entry.id}
                  to={`/opd/visits/${entry.id}`}
                  className="-mx-2 flex gap-3 rounded-lg border-t px-2 py-2.5 hover:bg-muted/50"
                >
                  <span className="w-11 shrink-0 pt-0.5 text-xs text-muted-foreground">
                    {timeLabel(entry.doneAt ?? entry.arrivedAt)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center text-sm font-medium">
                      <span className="truncate">{entry.patientName}</span>
                      <AlertDot patientId={entry.patientId} />
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {entry.consultation?.diagnoses.find((d) => d.main)
                        ?.label ?? unitLabel(entry.department)}
                    </div>
                  </div>
                  {entry.consultation?.outcome && (
                    <span className="h-fit rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap">
                      {t(`care.outcome.${entry.consultation.outcome}`)}
                    </span>
                  )}
                </Link>
              ))
            ) : (
              <p className="py-1 text-sm text-muted-foreground">
                {t("care.opd.noneSeen")}
              </p>
            )}
          </Card>
        </aside>
      </div>

      {vitalsFor && (
        <VitalsDialog
          entry={vitalsFor}
          onClose={() => setVitalsFor(undefined)}
        />
      )}
    </div>
  )
}

/** "Urgent · chest pain", "Appointment 10:40 · with you" or "Walk-in". */
function entryMeta(
  entry: QueueEntry,
  t: (key: string, options?: Record<string, unknown>) => string,
  doctorId: number
) {
  if (entry.priority === "urgent")
    return [
      entry.acuity
        ? t("emergency.levelShort", { level: entry.acuity })
        : t("queue.urgent"),
      entry.urgentReason,
    ]
      .filter(Boolean)
      .join(" · ")
  const parts = [
    entry.referredFrom
      ? t("care.opd.referredFrom", { department: entry.referredFrom })
      : entry.appointmentId
        ? t("queue.appointment")
        : t("queue.walkIn"),
    entry.department,
  ]
  if (entry.bookedDoctorId === doctorId) parts.push(t("care.opd.withYou"))
  return parts.join(" · ")
}

function Figure({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-2xl font-bold tabular-nums">{value}</span>
    </div>
  )
}

/** The patient called in or in the room: the dark card at the top. */
function WithMeCard({
  entry,
  busy,
  onStart,
}: {
  entry: QueueEntry
  busy: boolean
  onStart: () => void
}) {
  const { t } = useTranslation()
  const wait = useWait()
  const called = entry.status === "called"
  return (
    <section className="flex flex-wrap items-center gap-5 rounded-3xl bg-sidebar p-6 text-sidebar-foreground">
      <div className="flex size-22 shrink-0 flex-col items-center justify-center rounded-2xl border border-dashed border-brand-gold/80">
        <span className="text-[11px] tracking-wider text-brand-gold uppercase">
          {t("queue.ticket")}
        </span>
        <span className="font-mono text-lg font-bold">{entry.ticket}</span>
      </div>
      <div className="flex min-w-0 flex-[1_1_18rem] flex-col gap-1">
        <span className="text-xs font-semibold tracking-wider text-brand-gold uppercase">
          {called
            ? t("care.opd.calledIn", {
                wait: wait(minutesSince(entry.calledAt ?? entry.arrivedAt)),
              })
            : t("care.opd.withYouNow", {
                wait: wait(minutesSince(entry.startedAt ?? entry.arrivedAt)),
              })}
        </span>
        <span className="flex items-center text-xl font-semibold">
          <span className="truncate">{entry.patientName}</span>
          <AlertDot patientId={entry.patientId} />
        </span>
        <span className="text-sm text-sidebar-foreground/80">
          {[
            entry.department,
            entry.priority === "urgent" && entry.urgentReason,
            entry.consultation?.complaint || entry.triage?.complaint,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <div className="mt-1.5">
          {entry.vitals ? (
            <VitalsChips vitals={entry.vitals} dark />
          ) : (
            <span className="text-xs text-sidebar-foreground/70">
              {t("care.opd.noVitals")}
            </span>
          )}
        </div>
      </div>
      {called ? (
        <Button
          size="lg"
          disabled={busy}
          onClick={onStart}
          className="bg-brand-gold text-brand-900 hover:bg-brand-gold/90"
        >
          {t("care.opd.startVisit")}
          <ArrowRight />
        </Button>
      ) : (
        <Button
          size="lg"
          nativeButton={false}
          render={<Link to={`/opd/visits/${entry.id}`} />}
          className="bg-brand-gold text-brand-900 hover:bg-brand-gold/90"
        >
          {t("care.opd.openVisit")}
          <ArrowRight />
        </Button>
      )}
    </section>
  )
}
