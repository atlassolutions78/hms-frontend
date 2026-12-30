import { useState } from "react"
import { TRIAGE } from "@/pages/intake/departments"
import { Link } from "react-router"
import { CalendarClock, DoorOpen, LogIn, UserX, XCircle } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { isActive } from "@/pages/queue/queue"
import {
  type HistoryAppointment,
  type HistoryVisit,
  TIMELINE_FILTERS,
  type TimelineFilter,
  type TimelineItem,
  isOverdue,
  isToday,
  kigaliDay,
  mediumDay,
  minutesSince,
  monthLabel,
  shortDay,
  timeLabel,
} from "./patient-history"
import { unitLabel } from "@/lib/departments"

/** What the booking buttons do. */
export type AppointmentActions = {
  busy: boolean
  onCheckIn: (a: HistoryAppointment) => void
  onNoShow: (a: HistoryAppointment) => void
  onReschedule: (a: HistoryAppointment) => void
  onCancel: (a: HistoryAppointment) => void
}

/** Statuses stay quiet: olive for what's live, grey for what's done, and
 *  red text only for a missed booking. */
const BADGE: Record<string, string> = {
  waiting: "bg-primary text-primary-foreground",
  investigations: "bg-primary text-primary-foreground",
  called: "bg-primary text-primary-foreground",
  "with-doctor": "bg-primary text-primary-foreground",
  scheduled: "bg-brand-50 font-semibold text-brand-800",
  "no-show": "bg-muted font-semibold text-red-700",
}

function Status({ status }: { status: string }) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        BADGE[status] ?? "bg-muted text-muted-foreground"
      )}
    >
      {t(`intake.status.${status}`, { defaultValue: status })}
    </span>
  )
}

/** "13 h 2 min" or "35 min". */
function useWait() {
  const { t } = useTranslation()
  return (minutes: number) =>
    minutes < 60
      ? t("patients.glance.minutes", { count: minutes })
      : t("patients.glance.hours", {
          hours: Math.floor(minutes / 60),
          minutes: minutes % 60,
        })
}

/**
 * Where the patient is today: waiting in the queue, expected for a booking,
 * or not here, with the one or two things the desk would do next.
 */
export function NowCard({
  waiting,
  expected,
  position,
  actions,
  onTakeOff,
  onWalkIn,
}: {
  waiting?: HistoryVisit
  /** Today's booking, when they aren't in the queue yet. */
  expected?: HistoryAppointment
  position?: number
  actions: AppointmentActions
  onTakeOff: (visit: HistoryVisit) => void
  onWalkIn: () => void
}) {
  const { t } = useTranslation()
  const wait = useWait()

  let badge: React.ReactNode
  let label: string
  let title: string
  let detail: string
  let buttons: React.ReactNode
  if (waiting) {
    badge = (
      <div className="flex size-21 shrink-0 flex-col items-center justify-center rounded-2xl bg-sidebar text-sidebar-foreground">
        <span className="text-[11px] font-semibold tracking-wider text-sidebar-foreground/75 uppercase">
          {t("patients.now.ticket")}
        </span>
        <span className="font-mono text-lg leading-tight font-bold">
          {waiting.ticket}
        </span>
      </div>
    )
    label = t("patients.now.here")
    const where = [waiting.room, waiting.doctorName].filter(Boolean).join(" · ")
    title =
      waiting.status === "investigations"
        ? t(
            "flow." +
              (waiting.returnedAt
                ? "returned"
                : (waiting.investigationStage ?? "waiting"))
          )
        : waiting.status === "called"
          ? t("patients.now.calledTo", { where: where || t("queue.frontDesk") })
          : waiting.status === "with-doctor"
            ? t("patients.now.withDoctor", {
                where: where || waiting.department,
              })
            : waiting.department === TRIAGE
              ? t("triage.wait")
              : t("patients.now.waitingIn", { department: waiting.department })
    detail = [
      t(
        waiting.appointmentId
          ? "patients.now.fromAppointmentAt"
          : "patients.now.walkInAt",
        { time: timeLabel(waiting.arrivedAt) }
      ),
      t("patients.now.soFar", { wait: wait(minutesSince(waiting.arrivedAt)) }),
      waiting.priority === "urgent" && t("queue.urgent"),
      waiting.status !== "waiting"
        ? undefined
        : position === 1
          ? t("patients.now.next")
          : position && t("patients.now.ahead", { count: position - 1 }),
    ]
      .filter(Boolean)
      .join(" · ")
    buttons = (
      <>
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link to="/queue" />}
        >
          {t("patients.now.openQueue")}
        </Button>
        {(waiting.status === "called" || waiting.status === "waiting") && (
          <Button
            variant="ghost"
            className="text-muted-foreground"
            onClick={() => onTakeOff(waiting)}
          >
            {t("patients.now.takeOff")}
          </Button>
        )}
      </>
    )
  } else if (expected) {
    badge = <DayBadge iso={expected.startsAt} />
    label = t("patients.now.expected")
    title = `${timeLabel(expected.startsAt)} · ${unitLabel(expected.department)}`
    detail = [
      expected.doctorName ?? t("intake.anyDoctor"),
      isOverdue(expected) && t("intake.overdue"),
    ]
      .filter(Boolean)
      .join(" · ")
    buttons = (
      <>
        <Button
          disabled={actions.busy}
          onClick={() => actions.onCheckIn(expected)}
        >
          <LogIn />
          {t("intake.checkIn")}
        </Button>
        <Button
          variant="outline"
          disabled={actions.busy}
          onClick={() => actions.onReschedule(expected)}
        >
          {t("intake.reschedule")}
        </Button>
      </>
    )
  } else {
    badge = (
      <div className="flex size-21 shrink-0 items-center justify-center rounded-2xl bg-muted text-primary">
        <DoorOpen className="size-7" aria-hidden="true" />
      </div>
    )
    label = t("patients.now.today")
    title = t("patients.now.notHere")
    detail = t("patients.now.notHereHint")
    buttons = (
      <Button onClick={onWalkIn}>
        <DoorOpen />
        {t("patients.profile.walkIn")}
      </Button>
    )
  }

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-5">
        {badge}
        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
          <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-primary uppercase">
            {waiting && <span className="size-2 rounded-full bg-primary" />}
            {label}
          </span>
          <span className="text-xl font-semibold">{title}</span>
          <span className="text-sm text-muted-foreground">{detail}</span>
        </div>
        <div className="flex flex-col gap-2">{buttons}</div>
      </CardContent>
    </Card>
  )
}

/** A calendar-page date: "DEC / 21". */
function DayBadge({ iso }: { iso: string }) {
  const { i18n } = useTranslation()
  const date = new Date(iso)
  return (
    <div className="flex size-21 shrink-0 flex-col items-center justify-center rounded-2xl bg-sidebar text-sidebar-foreground">
      <span className="text-[11px] font-semibold tracking-wider text-sidebar-foreground/75 uppercase">
        {date.toLocaleDateString(i18n.language, {
          timeZone: "Africa/Kigali",
          month: "short",
        })}
      </span>
      <span className="text-2xl leading-tight font-bold">
        {date.toLocaleDateString("en-GB", {
          timeZone: "Africa/Kigali",
          day: "numeric",
        })}
      </span>
    </div>
  )
}

type Group = {
  key: string
  label?: string
  today?: boolean
  items: TimelineItem[]
}

/**
 * Bookings still ahead, a "Today" line, then everything that happened,
 * newest first and grouped by month.
 */
export function CareTimeline({
  upcoming,
  past,
  actions,
}: {
  upcoming: TimelineItem[]
  past: TimelineItem[]
  actions: AppointmentActions
}) {
  const { t, i18n } = useTranslation()
  const [filter, setFilter] = useState<TimelineFilter>("all")
  const pick = (items: TimelineItem[]) =>
    items.filter((item) => item.filters.includes(filter))

  const thisMonth = kigaliDay(new Date()).slice(0, 7)
  const groups: Group[] = [
    {
      key: "upcoming",
      label: t("patients.timeline.upcoming"),
      items: pick(upcoming),
    },
    {
      key: "today",
      today: true,
      items: pick(past.filter((i) => isToday(i.at))),
    },
  ]
  for (const item of pick(past.filter((i) => !isToday(i.at)))) {
    const month = kigaliDay(item.at).slice(0, 7)
    let group = groups.find((g) => g.key === month)
    if (!group) {
      group = {
        key: month,
        label:
          month === thisMonth
            ? t("patients.timeline.earlierThisMonth")
            : monthLabel(item.at, i18n.language),
        items: [],
      }
      groups.push(group)
    }
    group.items.push(item)
  }
  const shown = groups.filter(
    (g) => g.items.length || (g.today && filter === "all")
  )
  const total = upcoming.length + past.length

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            {t("patients.timeline.title")}
          </h2>
          <div
            role="group"
            aria-label={t("patients.timeline.show")}
            className="flex flex-wrap gap-1.5"
          >
            {TIMELINE_FILTERS.map((id) => (
              <Button
                key={id}
                size="sm"
                variant={id === filter ? "default" : "outline"}
                className="h-8 rounded-full px-3.5"
                aria-pressed={id === filter}
                onClick={() => setFilter(id)}
              >
                {t(`patients.timeline.filter.${id}`)}
              </Button>
            ))}
          </div>
        </div>

        {total === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t("patients.timeline.empty")}
          </p>
        ) : shown.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t("patients.timeline.noneMatch")}
          </p>
        ) : (
          shown.map((group) => (
            <div key={group.key} className="flex flex-col">
              {group.today ? (
                <div className="my-2 flex items-center gap-3">
                  <span className="rounded-full bg-primary px-3 py-1 text-xs font-bold whitespace-nowrap text-primary-foreground">
                    {t("patients.timeline.today", {
                      date: mediumDay(new Date().toISOString(), i18n.language),
                    })}
                  </span>
                  <span className="h-0.5 flex-1 rounded bg-primary" />
                </div>
              ) : (
                <span className="mt-1.5 mb-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  {group.label}
                </span>
              )}
              {group.items.map((item) => (
                <Entry key={item.id} item={item} actions={actions} />
              ))}
            </div>
          ))
        )}
        <p className="border-t pt-3.5 text-xs text-muted-foreground">
          {t("patients.phase2Note")}
        </p>
      </CardContent>
    </Card>
  )
}

function Entry({
  item,
  actions,
}: {
  item: TimelineItem
  actions: AppointmentActions
}) {
  const { t, i18n } = useTranslation()
  const { appointment, visit } = item
  const upcoming = appointment?.status === "scheduled"
  const live = upcoming || isActive(item.status)

  const kind = appointment
    ? visit
      ? t("patients.timeline.became")
      : t("patients.timeline.appointment")
    : t("patients.timeline.walkIn")
  const detail = appointment
    ? [appointment.doctorName ?? t("intake.anyDoctor"), appointment.reason]
        .filter(Boolean)
        .join(" · ")
    : t("patients.ticket", { number: visit?.ticket })
  const steps =
    appointment && visit
      ? [
          t("patients.timeline.arrived", { time: timeLabel(visit.arrivedAt) }),
          t("patients.ticket", { number: visit.ticket }),
        ]
      : []

  return (
    <div className="flex gap-3.5">
      <div className="flex w-16 shrink-0 flex-col pt-3.5 text-right">
        <span className="text-sm font-semibold">
          {isToday(item.at)
            ? t("patients.today")
            : shortDay(item.at, i18n.language)}
        </span>
        <span className="text-xs text-muted-foreground">
          {timeLabel(item.at)}
        </span>
      </div>
      <div
        className="flex w-4 shrink-0 flex-col items-center"
        aria-hidden="true"
      >
        <span className="h-4 w-0.5 bg-border" />
        <span
          className={cn(
            "size-3 shrink-0 rounded-full",
            live ? "bg-primary" : "border-2 border-brand-300 bg-card"
          )}
        />
        <span className="w-0.5 flex-1 bg-border" />
      </div>
      <div
        className={cn(
          "my-1.5 min-w-0 flex-1 rounded-2xl border px-4 py-3.5",
          upcoming ? "bg-background" : "bg-card"
        )}
      >
        <div className="flex flex-wrap items-start gap-3">
          <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5">
            <span className="text-xs font-semibold text-muted-foreground">
              {kind}
            </span>
            <span className="text-[15px] font-semibold">
              {unitLabel(item.department)}
            </span>
            <span className="text-sm text-muted-foreground">{detail}</span>
          </div>
          <div className="flex items-center gap-2">
            {appointment && isOverdue(appointment) && (
              <span className="text-xs font-medium text-muted-foreground">
                {t("intake.overdue")}
              </span>
            )}
            <Status status={item.status} />
          </div>
        </div>
        {steps.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            {steps.map((step) => (
              <span
                key={step}
                className="rounded-full bg-muted px-2.5 py-1 text-xs text-foreground/80"
              >
                {step}
              </span>
            ))}
          </div>
        )}
        {upcoming && appointment && (
          <div className="mt-3 flex flex-wrap gap-2">
            {isToday(appointment.startsAt) && (
              <Button
                size="sm"
                className="h-9 rounded-full px-3.5"
                disabled={actions.busy}
                onClick={() => actions.onCheckIn(appointment)}
              >
                <LogIn />
                {t("intake.checkIn")}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              className="h-9 rounded-full px-3.5"
              disabled={actions.busy}
              onClick={() => actions.onReschedule(appointment)}
            >
              <CalendarClock />
              {t("intake.reschedule")}
            </Button>
            {isOverdue(appointment) && (
              <Button
                size="sm"
                variant="outline"
                className="h-9 rounded-full px-3.5"
                disabled={actions.busy}
                onClick={() => actions.onNoShow(appointment)}
              >
                <UserX />
                {t("intake.markNoShow")}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              className="h-9 rounded-full px-3.5 text-muted-foreground"
              disabled={actions.busy}
              onClick={() => actions.onCancel(appointment)}
            >
              <XCircle />
              {t("common.cancel")}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
