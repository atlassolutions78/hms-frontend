import { InvestigationQueues } from "@/pages/queue/investigation-queues"
import { useState } from "react"
import { Link } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { DoorOpen, LogIn, MonitorPlay } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog"
import { ErrorNote, Field } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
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
import { Input } from "@/components/ui/input"
import { useDoctors } from "@/lib/doctors"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { cn } from "@/lib/utils"
import { useDepartmentNames, unitLabel } from "@/lib/departments"
import type { IntakeEntry } from "@/pages/intake/intake"
import { IntakeFormDialog } from "@/pages/intake/intake-form-dialog"
import {
  buildLanes,
  minutesSince,
  minutesUntil,
  queueFigures,
  timeLabel,
  useExpectedToday,
  useTodayQueue,
  type QueueEntry,
} from "./queue"
import { useContext } from "react"
import { AuthContext } from "@/lib/auth"
import { QueueLane, useWait, type QueueActions } from "./queue-lane"

/** "Friday 18 December", in the app's language. */
function longDay(language: string, date: Date) {
  return new Intl.DateTimeFormat(language, {
    timeZone: "Africa/Kigali",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date)
}

/** Toasts for each ticket action. */
const DONE_TOAST: Record<string, string> = {
  call: "queue.toast.called",
  start: "queue.toast.started",

  requeue: "queue.toast.requeued",
}

/**
 * /queue: the front desk's board. One lane per department, with who is in
 * with a doctor and who waits next; the day's figures above, and who is
 * still expected today beside it.
 */
export function QueuePage() {
  const { t, i18n } = useTranslation()
  usePageTitle(t("queue.title"))
  const queryClient = useQueryClient()
  const queue = useTodayQueue()
  const doctors = useDoctors()
  const expected = useExpectedToday()
  const wait = useWait()

  const [department, setDepartment] = useState("ALL")
  const [walkIn, setWalkIn] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [urgent, setUrgent] = useState<QueueEntry>()
  const [moving, setMoving] = useState<QueueEntry>()
  const [takingOff, setTakingOff] = useState<QueueEntry>()
  const auth = useContext(AuthContext)

  const lanes = buildLanes(queue.data, doctors.data)
  const shown =
    department === "ALL"
      ? lanes
      : lanes.filter((lane) => lane.department === department)
  const figures = queueFigures(queue.data)

  function refresh() {
    for (const key of ["queue", "appointments", "intake-history"])
      void queryClient.invalidateQueries({ queryKey: [key] })
  }

  async function post(path: string, body: object, success: string) {
    setBusy(true)
    try {
      const result = await api<QueueEntry | undefined>(path, body)
      refresh()
      toast.success(success)
      return result ?? true
    } catch (cause) {
      toast.error(errorText(cause))
      refresh()
      return false
    } finally {
      setBusy(false)
    }
  }

  const actions: QueueActions = {
    busy,
    run: (entry, action) =>
      void post(
        `queue/${entry.id}/${action}`,
        {},
        t(DONE_TOAST[action], {
          ticket: entry.ticket,
          name: entry.patientName,
        })
      ),
    onUrgent: (entry) =>
      entry.priority === "urgent"
        ? void post(
            `queue/${entry.id}/priority`,
            { urgentReason: "" },
            t("queue.toast.notUrgent", { ticket: entry.ticket })
          )
        : setUrgent(entry),
    onMove: setMoving,
    onTakeOff: setTakingOff,
    canPrioritize: auth?.user.role !== "reception",
  }

  function checkIn(entry: IntakeEntry) {
    void post(
      `appointments/${entry.id}/check-in`,
      {},
      t("intake.toast.checkedIn", { name: entry.patientName })
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {t("queue.subtitle", { day: longDay(i18n.language, new Date()) })}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            nativeButton={false}
            render={
              <a href="/queue/display" target="_blank" rel="noreferrer" />
            }
          >
            <MonitorPlay />
            {t("queue.openDisplay")}
          </Button>
          <Button onClick={() => setWalkIn(`walk-in-${Date.now()}`)}>
            <DoorOpen />
            {t("intake.form.walkIn")}
          </Button>
        </div>
      </div>

      <Card className="grid grid-cols-2 gap-4 px-6 py-4 lg:grid-cols-4">
        <Figure label={t("queue.figures.waiting")} value={figures.waiting} />
        <Figure
          label={t("queue.figures.withDoctor")}
          value={figures.withDoctor}
          divided
        />
        <Figure
          label={t("queue.figures.longest")}
          value={
            figures.longest
              ? wait(minutesSince(figures.longest.arrivedAt))
              : "—"
          }
          hint={
            figures.longest &&
            `${figures.longest.ticket} · ${unitLabel(figures.longest.department)}`
          }
          divided
        />
        <Figure label={t("queue.figures.seen")} value={figures.seen} divided />
      </Card>

      {queue.error && <ErrorNote>{errorText(queue.error)}</ErrorNote>}

      <InvestigationQueues
        entries={(queue.data ?? []).filter(
          (e) => department === "ALL" || e.department === department
        )}
        busy={busy}
        confirm={
          auth?.user.role === "doctor"
            ? undefined
            : (e) =>
                void post(
                  "queue/" + e.id + "/confirm-return",
                  {},
                  t("flow.returned")
                )
        }
      />
      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div
            role="group"
            aria-label={t("queue.departments")}
            className="flex flex-wrap gap-1.5"
          >
            {[
              {
                value: "ALL",
                label: t("intake.allDepartments"),
                count: figures.waiting,
              },
              ...lanes.map((lane) => ({
                value: lane.department,
                label: lane.department,
                count: lane.waiting.length,
              })),
            ].map((chip) => (
              <Button
                key={chip.value}
                variant={department === chip.value ? "default" : "outline"}
                aria-pressed={department === chip.value}
                className="rounded-full"
                onClick={() => setDepartment(chip.value)}
              >
                {chip.label}
                <span className="opacity-70">{chip.count}</span>
              </Button>
            ))}
          </div>

          {queue.isPending ? (
            <p role="status" className="text-sm text-muted-foreground">
              {t("queue.loading")}
            </p>
          ) : shown.length ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(22rem,1fr))] items-start gap-4">
              {shown.map((lane) => (
                <QueueLane
                  key={lane.department}
                  lane={lane}
                  actions={actions}
                />
              ))}
            </div>
          ) : (
            <Card className="items-center gap-1 py-12 text-center">
              <p className="font-medium">{t("queue.emptyTitle")}</p>
              <p className="text-sm text-muted-foreground">
                {t("queue.emptyBody")}
              </p>
            </Card>
          )}
        </div>

        <Card className="gap-1 px-5 py-4 xl:w-80 xl:shrink-0">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="font-semibold">{t("queue.expected.title")}</h2>
            <span className="text-xs text-muted-foreground">
              {t("queue.expected.count", { count: expected.data?.length ?? 0 })}
            </span>
          </div>
          {expected.data?.length ? (
            expected.data.map((entry) => (
              <ExpectedRow
                key={entry.id}
                entry={entry}
                busy={busy}
                onCheckIn={() => checkIn(entry)}
              />
            ))
          ) : (
            <p className="py-2 text-sm text-muted-foreground">
              {expected.isPending
                ? t("queue.loading")
                : t("queue.expected.none")}
            </p>
          )}
          <Link
            to="/appointments"
            className="mt-2 text-sm font-medium text-primary hover:underline dark:text-foreground"
          >
            {t("queue.expected.all")}
          </Link>
        </Card>
      </div>

      {walkIn && (
        <IntakeFormDialog
          key={walkIn}
          mode="queue"
          open
          onOpenChange={(open) => !open && setWalkIn(undefined)}
          preset={department === "ALL" ? undefined : { department }}
        />
      )}

      {urgent && (
        <UrgentDialog
          entry={urgent}
          onClose={() => setUrgent(undefined)}
          onSave={async (reason) =>
            !!(await post(
              `queue/${urgent.id}/priority`,
              { urgentReason: reason },
              t("queue.toast.urgent", { ticket: urgent.ticket })
            ))
          }
        />
      )}

      {moving && (
        <MoveDialog
          entry={moving}
          onClose={() => setMoving(undefined)}
          onSave={async (next) => {
            const result = await post(
              `queue/${moving.id}/department`,
              { department: next },
              t("queue.toast.moved", {
                name: moving.patientName,
                department: next,
              })
            )
            return !!result
          }}
        />
      )}

      <DeleteConfirmationDialog
        open={!!takingOff}
        onOpenChange={(open) => !open && setTakingOff(undefined)}
        onConfirm={() =>
          takingOff &&
          void post(
            `queue/${takingOff.id}/cancel`,
            {},
            t("intake.toast.cancelled", { name: takingOff.patientName })
          )
        }
        title={t("intake.cancelQueue")}
        description={t("intake.cancelBody", { name: takingOff?.patientName })}
        confirmLabel={t("intake.confirmCancel")}
        dismissLabel={t("intake.keep")}
      />
    </div>
  )
}

function Figure({
  label,
  value,
  hint,
  divided,
}: {
  label: string
  value: React.ReactNode
  hint?: string
  divided?: boolean
}) {
  return (
    <div className={cn("flex flex-col", divided && "lg:border-l lg:pl-4")}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-2xl font-bold tabular-nums">{value}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  )
}

/** An appointment not arrived yet: its time, how late, and Check in. */
function ExpectedRow({
  entry,
  busy,
  onCheckIn,
}: {
  entry: IntakeEntry
  busy: boolean
  onCheckIn: () => void
}) {
  const { t } = useTranslation()
  const wait = useWait()
  const startsAt = entry.startsAt ?? ""
  const late = minutesSince(startsAt)
  const ahead = minutesUntil(startsAt)
  return (
    <div className="flex items-center gap-3 border-t py-2.5">
      <div className="w-16 shrink-0">
        <div className="text-sm font-semibold">{timeLabel(startsAt)}</div>
        <div
          className={cn(
            "text-xs",
            late > 0
              ? "font-semibold text-destructive"
              : "text-muted-foreground"
          )}
        >
          {late > 0
            ? t("queue.expected.late", { wait: wait(late) })
            : t("queue.expected.in", { wait: wait(ahead) })}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <Link
          to={`/patients/${entry.patientId}`}
          className="block truncate text-sm font-medium hover:underline"
        >
          {entry.patientName}
        </Link>
        <div className="truncate text-xs text-muted-foreground">
          {unitLabel(entry.department)} ·{" "}
          {entry.doctorName ?? t("intake.anyDoctor")}
        </div>
      </div>
      <Button size="sm" variant="outline" disabled={busy} onClick={onCheckIn}>
        <LogIn />
        {t("intake.checkIn")}
      </Button>
    </div>
  )
}

/** Marking a ticket urgent asks why, so the doctor knows. */
function UrgentDialog({
  entry,
  onClose,
  onSave,
}: {
  entry: QueueEntry
  onClose: () => void
  onSave: (reason: string) => Promise<boolean>
}) {
  const { t } = useTranslation()
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("queue.urgentDialog.title", { ticket: entry.ticket })}
          </DialogTitle>
          <DialogDescription>
            {t("queue.urgentDialog.body", { name: entry.patientName })}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={async (event) => {
            event.preventDefault()
            if (!reason.trim()) return setError(t("queue.reasonRequired"))
            if (await onSave(reason)) onClose()
          }}
        >
          <Field label={t("queue.reason")} required>
            <Input
              autoFocus
              maxLength={200}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          {error && <ErrorNote>{error}</ErrorNote>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit">{t("queue.markUrgent")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Sending a waiting patient to another department: a new ticket there. */
function MoveDialog({
  entry,
  onClose,
  onSave,
}: {
  entry: QueueEntry
  onClose: () => void
  onSave: (department: string) => Promise<boolean>
}) {
  const departmentNames = useDepartmentNames()
  const { t } = useTranslation()
  const [department, setDepartment] = useState(entry.department)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("queue.moveDialog.title")}</DialogTitle>
          <DialogDescription>
            {t("queue.moveDialog.body", { name: entry.patientName })}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={async (event) => {
            event.preventDefault()
            if (department === entry.department) return onClose()
            if (await onSave(department)) onClose()
          }}
        >
          <Field label={t("intake.department")} required>
            <OptionSelect
              value={department}
              onChange={setDepartment}
              options={departmentNames.map((name) => ({
                value: name,
                label: unitLabel(name),
              }))}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit">{t("queue.moveDialog.save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
