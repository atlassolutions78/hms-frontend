import { useContext, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import type { TFunction } from "i18next"
import { ErrorNote } from "@/components/field"
import { Button } from "@/components/ui/button"
import { AuthContext, hasRole } from "@/lib/auth"
import { errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { cn } from "@/lib/utils"
import { EMERGENCY } from "@/pages/intake/departments"
import {
  isActive,
  minutesSince,
  useTodayQueue,
  type QueueEntry,
} from "@/pages/queue/queue"
import { useWait } from "@/pages/queue/queue-lane"
import { clock } from "@/pages/diagnostics/diagnostics"
import { flagOf, pressureFlag } from "./care"
import {
  ACUITY_LEVELS,
  ACUITY_TARGET,
  overTarget,
  type Acuity,
} from "./emergency"
import { VitalsDialog } from "./vitals-dialog"

/** Not graded yet: between levels 2 and 3, to be graded soon. */
const rank = (e: QueueEntry) => e.acuity ?? 2.5

/**
 * The Emergency Department at a glance: everyone there, most serious
 * first. The nurse or doctor sets each patient's level (1 resuscitation to
 * 5 non-urgent) and the list, and every doctor's OPD list, follows it.
 */
export function EmergencyBoardPage() {
  const { t } = useTranslation()
  usePageTitle(t("emergency.title"))
  const auth = useContext(AuthContext)
  const canGrade = hasRole(auth, ["admin", "nurse", "doctor"])
  const queue = useTodayQueue(5000)
  const client = useQueryClient()
  const wait = useWait()
  const [assessing, setAssessing] = useState<QueueEntry>()

  const here = (queue.data ?? []).filter(
    (e) => e.department === EMERGENCY && isActive(e.status)
  )
  const byTurn = (a: QueueEntry, b: QueueEntry) =>
    rank(a) - rank(b) || a.arrivedAt.localeCompare(b.arrivedAt)
  const waiting = here.filter((e) => e.status === "waiting").sort(byTurn)
  const seen = here.filter((e) => e.status !== "waiting").sort(byTurn)
  const ungraded = waiting.filter((e) => !e.acuity).length
  const late = waiting.filter((e) =>
    overTarget(e, minutesSince(e.arrivedAt))
  ).length

  const row = (entry: QueueEntry) => {
    const waited = minutesSince(entry.arrivedAt)
    const over = overTarget(entry, waited)
    return (
      <article key={entry.id} className="flex flex-wrap items-center gap-4 p-4">
        <LevelBadge level={entry.acuity} />
        <span className="rounded-lg bg-muted px-3 py-2 font-mono font-semibold">
          {entry.ticket}
        </span>
        <div className="min-w-48 flex-1">
          <h2 className="font-semibold">{entry.patientName}</h2>
          <p className="text-sm text-muted-foreground">{entry.urgentReason}</p>
          <Readings entry={entry} />
          <History entry={entry} />
        </div>
        <div className="flex min-w-36 flex-col text-sm">
          <span className={cn("font-medium", over && "text-destructive")}>
            {t("emergency.waited", { time: wait(waited) })}
          </span>
          <span className="text-xs text-muted-foreground">
            {entry.status !== "waiting"
              ? entry.doctorName
                ? t("emergency.withDoctorName", { name: entry.doctorName })
                : t("emergency.withDoctor")
              : entry.acuity
                ? targetText(t, entry.acuity)
                : t("emergency.gradeSoon")}
          </span>
        </div>
        {canGrade && (
          <Button
            className="w-32"
            variant={entry.acuity ? "outline" : "default"}
            onClick={() => setAssessing(entry)}
          >
            {t(entry.acuity ? "emergency.reassess" : "emergency.assessShort")}
          </Button>
        )}
      </article>
    )
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">{t("emergency.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("emergency.hint")}</p>
      </header>
      {queue.error && <ErrorNote>{errorText(queue.error)}</ErrorNote>}

      <div className="grid gap-3 sm:grid-cols-4">
        <Tile label={t("emergency.tile.waiting")} value={waiting.length} />
        <Tile label={t("emergency.tile.ungraded")} value={ungraded} />
        <Tile label={t("emergency.tile.over")} value={late} />
        <Tile label={t("emergency.tile.withDoctor")} value={seen.length} />
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-2 rounded-2xl border bg-card px-4 py-3 text-xs">
        {ACUITY_LEVELS.map((level) => (
          <span key={level} className="flex items-center gap-2">
            <LevelBadge level={level} small />
            <span>
              <span className="font-medium">
                {t(`emergency.level.${level}`)}
              </span>{" "}
              <span className="text-muted-foreground">
                · {targetText(t, level)}
              </span>
            </span>
          </span>
        ))}
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">
          {t("emergency.waitingSection")} · {waiting.length}
        </h2>
        <div className="divide-y rounded-2xl border bg-card shadow-sm">
          {waiting.map(row)}
          {!waiting.length && !queue.error && (
            <p className="p-8 text-center text-muted-foreground">
              {t(queue.isPending ? "queue.loading" : "emergency.empty")}
            </p>
          )}
        </div>
      </section>

      {seen.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">
            {t("emergency.withDoctor")} · {seen.length}
          </h2>
          <div className="divide-y rounded-2xl border bg-card shadow-sm">
            {seen.map(row)}
          </div>
        </section>
      )}
      {assessing && (
        <VitalsDialog
          emergency
          entry={assessing}
          onClose={() => {
            setAssessing(undefined)
            void client.invalidateQueries({ queryKey: ["queue"] })
          }}
        />
      )}
    </div>
  )
}

/** Who set the level and when, and the levels before it. */
function History({ entry }: { entry: QueueEntry }) {
  const { t } = useTranslation()
  const history = entry.acuityHistory ?? []
  const last =
    history.at(-1) ??
    (entry.acuity && entry.acuityBy && entry.acuityAt
      ? { level: entry.acuity, by: entry.acuityBy, at: entry.acuityAt }
      : undefined)
  if (!last) return null
  const before = history.slice(0, -1).map((h) => h.level)
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      {t("emergency.setBy", { name: last.by, time: clock(last.at) })}
      {before.length > 0 &&
        ` · ${t("emergency.before", { levels: before.join(" → ") })}`}
    </p>
  )
}

/** The last readings, short: out-of-range ones in red. */
function Readings({ entry }: { entry: QueueEntry }) {
  const { t } = useTranslation()
  const v = entry.vitals
  if (!v) return null
  const items: { label: string; value: string; flag: boolean }[] = []
  if (v.systolic !== undefined || v.diastolic !== undefined)
    items.push({
      label: t("emergency.reading.bp"),
      value: `${v.systolic ?? "–"}/${v.diastolic ?? "–"}`,
      flag: !!pressureFlag(v),
    })
  for (const [key, label] of [
    ["pulse", t("emergency.reading.pulse")],
    ["spo2", t("emergency.reading.spo2")],
    ["temperature", t("emergency.reading.temperature")],
    ["respiration", t("emergency.reading.respiration")],
  ] as const) {
    const value = v[key]
    if (value === undefined) continue
    items.push({
      label,
      value: key === "spo2" ? `${value}%` : String(value),
      flag: !!flagOf(key, value),
    })
  }
  if (!items.length) return null
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 text-xs">
      {items.map((item) => (
        <span key={item.label}>
          <span className="text-muted-foreground">{item.label}</span>{" "}
          <span
            className={cn(
              "font-medium",
              item.flag && "font-semibold text-destructive"
            )}
          >
            {item.value}
          </span>
        </span>
      ))}
    </p>
  )
}

function targetText(t: TFunction, level: Acuity) {
  const minutes = ACUITY_TARGET[level]
  return minutes
    ? t("emergency.target", { count: minutes })
    : t("emergency.targetNow")
}

/** The level as an outlined square: red for the two most serious, gold
 *  for 3. */
function LevelBadge({ level, small }: { level?: Acuity; small?: boolean }) {
  const { t } = useTranslation()
  return (
    <span
      title={level ? t(`emergency.level.${level}`) : t("emergency.ungraded")}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-lg font-bold",
        small ? "size-6 text-xs" : "size-11 text-lg",
        "border-2",
        (level === 1 || level === 2) && "border-destructive text-destructive",
        level === 3 && "border-brand-gold text-foreground",
        (level === 4 || level === 5) && "border-border text-foreground",
        !level && "border-dashed text-muted-foreground"
      )}
    >
      {level ?? "?"}
    </span>
  )
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-2xl font-semibold">{value}</span>
    </div>
  )
}
