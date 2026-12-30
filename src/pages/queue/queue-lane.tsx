import { Link } from "react-router"
import {
  ArrowRightLeft,
  BellRing,
  Eye,
  MoreHorizontal,
  Siren,
  Stethoscope,
  Undo2,
  XCircle,
} from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { doctorName } from "@/lib/doctors"
import { cn } from "@/lib/utils"
import { needsTriage } from "@/pages/care/triage"
import { EMERGENCY } from "@/pages/intake/departments"
import { minutesSince, type Lane, type QueueEntry } from "./queue"
import { unitLabel } from "@/lib/departments"

/** What the desk can do to a ticket. */
export type QueueActions = {
  busy: boolean
  /** POST queue/:id/<action>. */
  run: (entry: QueueEntry, action: string) => void
  onUrgent: (entry: QueueEntry) => void
  onMove: (entry: QueueEntry) => void
  onTakeOff: (entry: QueueEntry) => void
  canPrioritize: boolean
}

/** "35 min" or "1 h 5 min". */
export function useWait() {
  const { t } = useTranslation()
  return (minutes: number) =>
    minutes < 60
      ? t("queue.minutes", { count: minutes })
      : t("queue.hours", {
          hours: Math.floor(minutes / 60),
          minutes: minutes % 60,
        })
}

/** One department: who's with a doctor, then who's waiting, in order. */
export function QueueLane({
  lane,
  actions,
}: {
  lane: Lane
  actions: QueueActions
}) {
  const { t } = useTranslation()
  return (
    <Card className="gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-semibold">{unitLabel(lane.department)}</h2>
          <p className="text-xs text-muted-foreground">
            {lane.doctors.length
              ? lane.doctors.length === 1
                ? doctorName(lane.doctors[0])
                : t("queue.doctorsOnDuty", { count: lane.doctors.length })
              : t("queue.nobodyOnDuty")}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">
          {t("queue.waitingCount", { count: lane.waiting.length })}
        </span>
      </div>

      {lane.serving.map((entry) => (
        <ServingRow key={entry.id} entry={entry} actions={actions} />
      ))}

      {lane.waiting.length ? (
        <ol className="flex flex-col">
          {lane.waiting.map((entry, index) => (
            <WaitingRow
              key={entry.id}
              entry={entry}
              position={index + 1}
              actions={actions}
            />
          ))}
        </ol>
      ) : (
        <p className="py-1 text-sm text-muted-foreground">
          {t("queue.nobodyWaiting")}
        </p>
      )}
    </Card>
  )
}

/** A patient called or in with a doctor: the dark strip at the top. */
function ServingRow({
  entry,
  actions,
}: {
  entry: QueueEntry
  actions: QueueActions
}) {
  const { t } = useTranslation()
  const wait = useWait()
  const called = entry.status === "called"
  const where = [entry.room, entry.doctorName].filter(Boolean).join(" · ")
  return (
    <div className="flex items-center gap-3 rounded-xl bg-sidebar px-3 py-2.5 text-sidebar-foreground">
      <span className="font-mono text-sm font-bold">{entry.ticket}</span>
      <div className="min-w-0 flex-1">
        <Link
          to={`/patients/${entry.patientId}`}
          className="block truncate text-sm font-medium hover:underline"
        >
          {entry.patientName}
        </Link>
        <span className="block text-xs break-words text-sidebar-foreground/75">
          {called
            ? t("queue.calledTo", {
                where: where || t("queue.frontDesk"),
                wait: wait(minutesSince(entry.calledAt ?? entry.arrivedAt)),
              })
            : t("queue.withDoctor", {
                where: where || t("queue.frontDesk"),
                wait: wait(minutesSince(entry.startedAt ?? entry.arrivedAt)),
              })}
        </span>
      </div>
      {called && (
        <Button
          size="sm"
          variant="secondary"
          disabled={actions.busy}
          onClick={() => actions.run(entry, "start")}
        >
          <Stethoscope />
          {t("queue.start")}
        </Button>
      )}
      {called && (
        <TicketMenu entry={entry} actions={actions} dark>
          <DropdownMenuItem onClick={() => actions.run(entry, "call")}>
            <BellRing className="mr-2 h-4 w-4" />
            {t("queue.callAgain")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => actions.run(entry, "requeue")}>
            <Undo2 className="mr-2 h-4 w-4" />
            {t("queue.backToWaiting")}
          </DropdownMenuItem>
        </TicketMenu>
      )}
    </div>
  )
}

/** A patient waiting: their place, ticket, how long, and why urgent. */
function WaitingRow({
  entry,
  position,
  actions,
}: {
  entry: QueueEntry
  position: number
  actions: QueueActions
}) {
  const { t } = useTranslation()
  const wait = useWait()
  const urgent = entry.priority === "urgent"
  const how = wait(minutesSince(entry.arrivedAt))
  return (
    <li className="flex items-center gap-2.5 border-t py-2.5">
      <span className="w-5 text-center text-xs text-muted-foreground">
        {position}
      </span>
      <span className="w-16 font-mono text-sm font-bold">{entry.ticket}</span>
      <div className="min-w-0 flex-1">
        <Link
          to={`/patients/${entry.patientId}`}
          className="block text-sm leading-snug font-medium break-words hover:underline"
        >
          {entry.patientName}
        </Link>
        <span className="block text-xs break-words text-muted-foreground">
          {urgent ? (
            <>
              <span className="font-semibold text-destructive">
                {entry.acuity
                  ? t("emergency.levelShort", { level: entry.acuity })
                  : t("queue.urgent")}
              </span>
              {[entry.urgentReason, how]
                .filter(Boolean)
                .map((part) => ` · ${part}`)
                .join("")}
            </>
          ) : (
            `${entry.appointmentId ? t("queue.appointment") : t("queue.walkIn")} · ${how}`
          )}
        </span>
        <span className="mt-0.5 block text-xs font-medium text-primary">
          {t(
            needsTriage(entry)
              ? entry.triageStarted
                ? "triage.active"
                : "triage.wait"
              : "triage.ready"
          )}
        </span>
      </div>
      {!needsTriage(entry) && position === 1 && (
        <Button
          size="sm"
          disabled={actions.busy}
          onClick={() => actions.run(entry, "call")}
        >
          <BellRing />
          {t("queue.call")}
        </Button>
      )}
      <TicketMenu entry={entry} actions={actions}>
        {!needsTriage(entry) && position > 1 && (
          <DropdownMenuItem onClick={() => actions.run(entry, "call")}>
            <BellRing className="mr-2 h-4 w-4" />
            {t("queue.callNow")}
          </DropdownMenuItem>
        )}
        {actions.canPrioritize && entry.department !== EMERGENCY && (
          <DropdownMenuItem onClick={() => actions.onUrgent(entry)}>
            <Siren className="mr-2 h-4 w-4" />
            {urgent ? t("queue.notUrgent") : t("queue.markUrgent")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => actions.onMove(entry)}>
          <ArrowRightLeft className="mr-2 h-4 w-4" />
          {t("queue.changeDepartment")}
        </DropdownMenuItem>
      </TicketMenu>
    </li>
  )
}

/** A ticket's ⋯ menu: the row's own items, then view and take off. */
function TicketMenu({
  entry,
  actions,
  dark,
  children,
}: {
  entry: QueueEntry
  actions: QueueActions
  dark?: boolean
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={actions.busy}
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("queue.ticketActions", { ticket: entry.ticket })}
            className={cn(
              dark
                ? "text-sidebar-foreground/80 hover:bg-white/10 hover:text-sidebar-foreground aria-expanded:bg-white/10 aria-expanded:text-sidebar-foreground"
                : "text-muted-foreground"
            )}
          />
        }
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {children}
        <DropdownMenuItem render={<Link to={`/patients/${entry.patientId}`} />}>
          <Eye className="mr-2 h-4 w-4" />
          {t("intake.viewPatient")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => actions.onTakeOff(entry)}
        >
          <XCircle className="mr-2 h-4 w-4" />
          {t("queue.takeOff")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
