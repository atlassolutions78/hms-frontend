import { useTodayQueue } from "@/pages/queue/queue"
import { useContext } from "react"
import { Link } from "react-router"
import { Stethoscope } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import { AuthContext } from "@/lib/auth"
import { cn } from "@/lib/utils"
import {
  LONG_WAIT,
  canOpen,
  clock,
  timeOf,
  waitText,
  type DoctorDashboard,
} from "./dashboard"
import { Card, CardLink, Figure, Greeting } from "./parts"
import { unitLabel } from "@/lib/departments"

/** A doctor's own day: who waits for them, what came back, their ward
 *  patients and the bookings still to come. */
export function DoctorView({ data }: { data: DoctorDashboard }) {
  const { t } = useTranslation()
  const auth = useContext(AuthContext)
  const queue = useTodayQueue()
  if (!auth) return null
  const paused =
    queue.data?.filter(
      (e) => e.doctorId === auth.user.doctorId && e.status === "investigations"
    ) ?? []
  const ready = paused.filter((e) => e.investigationStage === "ready").length
  const can = (url: string) => canOpen(auth, url)
  const unread = data.results.filter(
    (r) => r.isNew && (r.abnormal > 0 || r.critical)
  ).length
  const goingHome = data.stays.filter((s) => s.condition === "ready").length
  const next = data.waiting.find((w) => w.status !== "with-doctor")

  return (
    <div className="flex flex-col gap-6">
      <Greeting
        name={data.doctorName ?? auth.user.name}
        line={[
          data.departments.map(unitLabel).join(", "),
          data.hours
            ? t("dash.doc.hours", {
                from: clock(data.hours.from),
                to: clock(data.hours.to),
              })
            : t("dash.doc.off"),
        ]
          .filter(Boolean)
          .join(" · ")}
        intro={t("dash.doc.intro")}
        actions={
          can("/opd") && (
            <Button nativeButton={false} render={<Link to="/opd" />}>
              <Stethoscope />
              {t("dash.doc.openOpd")}
            </Button>
          )
        }
      />

      <section
        aria-label={t("dash.inNumbers")}
        className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3"
      >
        <Figure
          dark
          label={t("dash.doc.waitingForYou")}
          value={String(
            data.waiting.filter((w) => w.status !== "with-doctor").length
          )}
          sub={
            next
              ? t("dash.doc.next", { name: next.patientName })
              : t("dash.nobodyWaiting")
          }
        />
        <Figure
          label={t("dash.doc.seenToday")}
          value={String(data.seen)}
          sub={
            data.minutesEach === null
              ? undefined
              : t("dash.doc.minutesEach", { count: data.minutesEach })
          }
        />
        <Figure
          label={t("dash.doc.resultsBack")}
          value={String(data.results.length)}
          sub={
            unread
              ? t("dash.doc.unreadAbnormal", { count: unread })
              : data.results.some((r) => r.isNew)
                ? t("dash.doc.someNew", {
                    count: data.results.filter((r) => r.isNew).length,
                  })
                : t("dash.doc.allRead")
          }
          alert={unread > 0}
        />
        <Figure
          label={t("dash.doc.onWards")}
          value={String(data.stays.length)}
          sub={t("dash.doc.goingHome", { count: goingHome })}
        />
      </section>

      {paused.length > 0 && can("/opd") && (
        <Link
          to="/opd"
          className="flex flex-wrap gap-4 rounded-xl border bg-card p-4 text-sm font-medium hover:bg-muted"
        >
          <span className="text-primary">
            {t("flow.ready")} · {ready}
          </span>
          <span>
            {t("flow.waiting")} · {paused.length - ready}
          </span>
          <span className="ml-auto">{t("dash.doc.openOpd")} →</span>
        </Link>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card
          title={t("dash.doc.waitingForYou")}
          link={
            <span className="text-xs text-muted-foreground">
              {t("dash.doc.inOrder")}
            </span>
          }
          className="min-w-0 lg:col-span-2"
        >
          {data.waiting.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">
              {t("dash.nobodyWaiting")}
            </p>
          ) : (
            <ol className="flex flex-col">
              {data.waiting.map((w) => (
                <li
                  key={w.id}
                  className="flex flex-wrap items-center gap-3 border-b py-2.5 last:border-0"
                >
                  <span className="flex h-9 min-w-12 shrink-0 items-center justify-center rounded-lg bg-brand-50 px-1.5 text-xs font-semibold text-brand-800 dark:bg-brand-900 dark:text-brand-100">
                    {w.ticket}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {w.patientName}
                      {w.urgent && (
                        <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive">
                          {t("dash.doc.urgent")}
                        </span>
                      )}
                      {w.status !== "waiting" && (
                        <span className="rounded-full bg-brand-gold/25 px-2 py-0.5 text-[11px] font-semibold text-brand-900 dark:text-brand-100">
                          {t(`dash.doc.status.${w.status}`)}
                        </span>
                      )}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {[
                        w.sex && t(`patients.sexShort.${w.sex}`),
                        w.age != null && t("dash.doc.years", { count: w.age }),
                        w.reason,
                        w.department,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 text-xs tabular-nums",
                      w.status === "waiting" && w.wait > LONG_WAIT
                        ? "font-semibold text-destructive"
                        : "text-muted-foreground"
                    )}
                  >
                    {waitText(t, w.wait)}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    nativeButton={false}
                    render={<Link to={`/opd/visits/${w.id}`} />}
                  >
                    {t("dash.doc.open")}
                  </Button>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card title={t("dash.doc.resultsBack")}>
          {data.results.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">
              {t("dash.doc.noResults")}
            </p>
          ) : (
            <ul className="flex flex-col">
              {data.results.map((r) => {
                const bad = r.abnormal > 0 || r.critical
                return (
                  <li
                    key={r.id}
                    className="flex flex-col gap-0.5 border-b py-2.5 last:border-0"
                  >
                    <div className="flex justify-between gap-2 text-sm">
                      <Link
                        to={r.link}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {r.patientName}
                      </Link>
                      <span
                        className={cn(
                          "text-xs",
                          bad
                            ? "font-semibold text-destructive"
                            : "text-muted-foreground"
                        )}
                      >
                        {bad
                          ? r.critical
                            ? t("dash.doc.urgentResult")
                            : t("dash.doc.abnormal")
                          : r.kind === "imaging"
                            ? t("dash.doc.reportReady")
                            : t("dash.doc.normal")}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {[
                        r.names.join(", "),
                        r.at && timeOf(r.at),
                        r.isNew ? t("dash.doc.notRead") : t("dash.doc.read"),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title={t("dash.doc.apptsLeft")}
          link={
            data.appointments.booked > 0 && (
              <span className="text-xs text-muted-foreground">
                {t("dash.doc.apptsOf", {
                  left: data.appointments.left.length,
                  count: data.appointments.booked,
                })}
              </span>
            )
          }
        >
          {data.appointments.left.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">
              {t("dash.appts.noMore")}
            </p>
          ) : (
            <ul className="flex flex-col">
              {data.appointments.left.map((a) => (
                <li
                  key={a.id}
                  className="flex items-baseline gap-3 border-b py-2 text-sm last:border-0"
                >
                  <span className="w-12 shrink-0 font-semibold tabular-nums">
                    {timeOf(a.at)}
                  </span>
                  <span className="min-w-0 flex-1">{a.patientName}</span>
                  {a.reason && (
                    <span className="truncate text-xs text-muted-foreground">
                      {a.reason}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {data.breakFrom && data.breakTo && (
            <p className="text-xs text-muted-foreground">
              {t("dash.doc.break", {
                from: data.breakFrom,
                to: data.breakTo,
              })}
            </p>
          )}
        </Card>

        <Card
          title={t("dash.doc.onWards")}
          link={
            can("/ipd/admissions") && (
              <CardLink to="/ipd/admissions">
                {t("nav.ipd.admissions")}
              </CardLink>
            )
          }
        >
          {data.stays.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">
              {t("dash.doc.noStays")}
            </p>
          ) : (
            <ul className="flex flex-col">
              {data.stays.map((s) => {
                const note = s.newResult
                  ? { text: t("dash.doc.newResult"), red: true }
                  : s.condition === "watch"
                    ? { text: t("dash.doc.watch"), red: true }
                    : s.condition === "ready"
                      ? { text: t("dash.doc.canGoHome"), red: false }
                      : {
                          text: s.day ? t("dash.doc.dayN", { n: s.day }) : "",
                          red: false,
                        }
                return (
                  <li
                    key={s.id}
                    className="flex items-baseline gap-3 border-b py-2 text-sm last:border-0"
                  >
                    <Link
                      to={`/ipd/stays/${s.id}`}
                      className="min-w-0 flex-1 font-medium underline-offset-4 hover:underline"
                    >
                      {s.patientName}
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {s.bed
                        ? t("dash.doc.wardBed", {
                            ward: unitLabel(s.wardName),
                            bed: s.bed,
                          })
                        : unitLabel(s.wardName)}
                    </span>
                    <span
                      className={cn(
                        "w-28 text-right text-xs",
                        note.red
                          ? "font-semibold text-destructive"
                          : "text-muted-foreground"
                      )}
                    >
                      {note.text}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
