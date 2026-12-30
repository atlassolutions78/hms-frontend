import { useContext } from "react"
import { Link } from "react-router"
import { ChartNoAxesColumn, CirclePlus } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import { AuthContext } from "@/lib/auth"
import { cn } from "@/lib/utils"
import { cdf, shortDay } from "@/pages/billing/billing"
import {
  LONG_WAIT,
  canOpen,
  someNames,
  timeOf,
  waitText,
  weekday,
  type Attention,
  type HospitalDashboard,
} from "./dashboard"
import { DepartmentCards } from "@/pages/departments/department-cards"
import { useDepartmentsToday } from "@/pages/departments/departments"
import { Card, CardLink, Figure, Greeting, Row } from "./parts"
import { unitLabel } from "@/lib/departments"

/** The whole hospital today: for everyone but a doctor. Links show only
 *  where the role may go. */
export function HospitalView({ data }: { data: HospitalDashboard }) {
  const { t } = useTranslation()
  const auth = useContext(AuthContext)
  const departments = useDepartmentsToday()
  if (!auth) return null
  const can = (url: string) => canOpen(auth, url)
  const firstName = auth.user.name.split(" ")[0]

  return (
    <div className="flex flex-col gap-6">
      <Greeting
        name={firstName}
        intro={t("dash.hospital.intro")}
        actions={
          <>
            {can("/reports") && (
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link to="/reports" />}
              >
                <ChartNoAxesColumn />
                {t("nav.reports")}
              </Button>
            )}
            {can("/patients") &&
              ["admin", "reception"].includes(auth.user.role ?? "") && (
                <Button
                  nativeButton={false}
                  render={<Link to="/patients" state={{ register: true }} />}
                >
                  <CirclePlus />
                  {t("app.dashboard.registerPatient")}
                </Button>
              )}
          </>
        }
      />

      <section
        aria-label={t("dash.inNumbers")}
        className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3"
      >
        <Figure
          dark
          label={t("dash.patientsToday")}
          value={String(data.patients.today)}
          sub={t("dash.patientsSub", {
            done: data.patients.done,
            here: data.patients.here,
          })}
        />
        <Figure
          label={t("dash.waitingNow")}
          value={String(data.waiting.count)}
          sub={
            data.waiting.longest === null
              ? t("dash.nobodyWaiting")
              : t("dash.longestWait", {
                  wait: waitText(t, data.waiting.longest),
                })
          }
          alert={(data.waiting.longest ?? 0) > LONG_WAIT}
        />
        <Figure
          label={t("dash.bedsInUse")}
          value={String(data.beds.used)}
          of={t("dash.ofN", { count: data.beds.total })}
          sub={t("dash.bedsSub", {
            free: data.beds.free,
            home: data.beds.goingHome,
          })}
        />
        <Figure
          label={t("dash.testsNotDone")}
          value={String(data.tests.lab + data.tests.imaging)}
          sub={t("dash.testsSub", {
            lab: data.tests.lab,
            imaging: data.tests.imaging,
          })}
        />
        {data.money && (
          <Figure
            label={t("dash.cashToday")}
            value={cdf(data.money.taken)}
            sub={[
              t("dash.receiptsN", { count: data.money.receipts }),
              t("dash.tillsOpenN", { count: data.money.tillsOpen }),
            ].join(" · ")}
          />
        )}
      </section>

      <Card
        title={t("nav.departments")}
        link={
          can("/departments") && (
            <CardLink to="/departments">{t("dash.openDepartments")}</CardLink>
          )
        }
      >
        <DepartmentCards
          list={departments.list}
          canOpenWards={can("/ipd/wards")}
          linked={can("/departments")}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Week data={data} className="lg:col-span-2" />
        <NeedsAttention items={data.attention} can={can} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card
          title={t("dash.queueNow")}
          link={
            can("/queue") && (
              <CardLink to="/queue">{t("dash.openQueue")}</CardLink>
            )
          }
          className="min-w-0 lg:col-span-2"
        >
          {data.queue.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">
              {t("dash.queueEmpty")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th
                      scope="col"
                      className="py-2 pr-2 font-medium whitespace-nowrap"
                    >
                      {t("dash.col.department")}
                    </th>
                    <th
                      scope="col"
                      className="px-2 py-2 text-right font-medium whitespace-nowrap"
                    >
                      {t("dash.col.waiting")}
                    </th>
                    <th
                      scope="col"
                      className="px-2 py-2 text-right font-medium whitespace-nowrap"
                    >
                      {t("dash.col.withDoctor")}
                    </th>
                    <th
                      scope="col"
                      className="px-2 py-2 text-right font-medium whitespace-nowrap"
                    >
                      {t("dash.col.longestWait")}
                    </th>
                    <th
                      scope="col"
                      className="py-2 pl-2 font-medium whitespace-nowrap"
                    >
                      {t("dash.col.doctors")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.queue.map((q) => (
                    <tr key={q.department} className="border-b last:border-0">
                      <th
                        scope="row"
                        className="py-2.5 pr-2 text-left font-medium"
                      >
                        {unitLabel(q.department)}
                      </th>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        {q.waiting}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        {q.withDoctor}
                      </td>
                      <td
                        className={cn(
                          "px-2 py-2.5 text-right whitespace-nowrap tabular-nums",
                          (q.longestWait ?? 0) > LONG_WAIT &&
                            "font-semibold text-destructive"
                        )}
                      >
                        {q.longestWait === null
                          ? "—"
                          : waitText(t, q.longestWait)}
                      </td>
                      <td className="py-2.5 pl-2 text-muted-foreground">
                        {q.doctors.length
                          ? q.doctors.join(", ")
                          : t("dash.noDoctor")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card
          title={t("dash.bedsByWard")}
          link={
            can("/ipd/wards") && (
              <CardLink to="/ipd/wards">{t("nav.ipd.wards")}</CardLink>
            )
          }
        >
          <div className="flex flex-col gap-4 pt-1">
            {data.wards.map((w) => {
              const tight = w.free <= 1
              return (
                <div key={w.id} className="flex flex-col gap-1.5">
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="font-medium">{unitLabel(w.name)}</span>
                    <span
                      className={cn(
                        "text-muted-foreground tabular-nums",
                        tight && "font-semibold text-destructive"
                      )}
                    >
                      {t("dash.wardLine", {
                        used: w.used,
                        beds: w.beds,
                        free: w.free,
                      })}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        tight ? "bg-destructive" : "bg-brand-700"
                      )}
                      style={{
                        width: `${w.beds ? Math.round((w.used / w.beds) * 100) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              )
            })}
            <p className="text-xs text-muted-foreground">
              {t("dash.wardRedNote")}
            </p>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Appointments data={data} can={can} />
        <Card
          title={t("dash.labImaging")}
          link={
            can("/laboratory") && (
              <CardLink to="/laboratory">
                {t("nav.diagnostics.laboratory")}
              </CardLink>
            )
          }
        >
          <dl className="flex flex-col text-sm">
            <Row label={t("dash.lab.toCollect")} value={data.tests.toCollect} />
            <Row label={t("dash.lab.testing")} value={data.tests.testing} />
            <Row label={t("dash.lab.imaging")} value={data.tests.imaging} />
            <Row label={t("dash.lab.doneToday")} value={data.tests.doneToday} />
          </dl>
        </Card>
        <Card
          title={t("nav.pharmacy")}
          link={
            can("/pharmacy/dispensing") && (
              <CardLink to="/pharmacy/dispensing">
                {t("nav.pharmacy.dispensing")}
              </CardLink>
            )
          }
        >
          <dl className="flex flex-col text-sm">
            <Row
              label={t("dash.pharmacy.toHandOut")}
              value={data.pharmacy.toHandOut}
            />
            <Row
              label={t("dash.pharmacy.givenToday")}
              value={data.pharmacy.givenToday}
            />
            <Row
              label={t("dash.pharmacy.low")}
              value={data.pharmacy.low}
              alert={data.pharmacy.low > 0}
            />
          </dl>
        </Card>
      </div>
    </div>
  )
}

/** Patients a day for the last 7 days, today in gold. */
function Week({
  data,
  className,
}: {
  data: HospitalDashboard
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const total = data.week.reduce((n, d) => n + d.count, 0)
  // Today isn't over: the average is of the six full days before it.
  const before = data.week.slice(0, -1)
  const avg = Math.round(
    before.reduce((n, d) => n + d.count, 0) / Math.max(1, before.length)
  )
  const max = Math.max(1, ...data.week.map((d) => d.count))
  const described = data.week
    .map((d, i) =>
      i === data.week.length - 1
        ? t("dash.week.todayN", { count: d.count })
        : `${weekday(d.day, i18n.language)} ${d.count}`
    )
    .join(", ")
  return (
    <Card
      title={t("dash.week.title")}
      link={
        <span className="text-xs text-muted-foreground">
          {t("dash.week.sub", { total, avg })}
        </span>
      }
      className={className}
    >
      <div
        role="img"
        aria-label={t("dash.week.described", { days: described })}
        className="grid min-h-[200px] flex-1 grid-cols-7 gap-3 border-b pt-2"
      >
        {data.week.map((d, i) => {
          const today = i === data.week.length - 1
          return (
            <div
              key={d.day}
              className="flex h-full flex-col items-center justify-end gap-1.5"
            >
              <span className="text-xs font-medium tabular-nums">
                {d.count}
              </span>
              <div
                className={cn(
                  "w-full max-w-14 rounded-t-lg",
                  today ? "bg-brand-gold" : "bg-brand-700"
                )}
                style={{ height: `${Math.round((d.count / max) * 85)}%` }}
              />
            </div>
          )
        })}
      </div>
      <div className="grid grid-cols-7 gap-3 pt-1.5">
        {data.week.map((d, i) => {
          const today = i === data.week.length - 1
          return (
            <span
              key={d.day}
              className={cn(
                "text-center text-xs",
                today ? "font-semibold" : "text-muted-foreground"
              )}
            >
              {today ? t("dash.week.today") : weekday(d.day, i18n.language)}
            </span>
          )
        })}
      </div>
    </Card>
  )
}

/** Red: something is wrong or short. Gold: work waiting. */
const RED: Attention["kind"][] = ["results", "stock", "tillShort", "locked"]

function NeedsAttention({
  items,
  can,
}: {
  items: Attention[]
  can: (url: string) => boolean
}) {
  const { t, i18n } = useTranslation()
  const line = (a: Attention) => {
    switch (a.kind) {
      case "tillShort":
        return {
          title: t("dash.att.tillShort", {
            till: a.till,
            amount: cdf(a.amount ?? 0),
          }),
          sub: `${shortDay(a.day ? `${a.day}T12:00:00Z` : undefined, i18n.language)} · ${a.by}`,
        }
      case "owing":
        return {
          title: t("dash.att.owing", { count: a.count }),
          sub: t("dash.att.owingSub", { amount: cdf(a.amount ?? 0) }),
        }
      default:
        return {
          title: t(`dash.att.${a.kind}`, { count: a.count }),
          sub: someNames(t, a.names),
        }
    }
  }
  return (
    <Card
      title={t("dash.att.title")}
      link={
        items.length > 0 && (
          <span className="rounded-full bg-destructive px-2 py-0.5 text-xs font-semibold text-white">
            {items.length}
          </span>
        )
      }
    >
      {items.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">
          {t("dash.att.none")}
        </p>
      ) : (
        <ul className="flex flex-col">
          {items.map((a, i) => {
            const { title, sub } = line(a)
            return (
              <li
                key={`${a.kind}-${i}`}
                className="flex gap-3 border-b py-2.5 last:border-0"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-1.5 size-2 shrink-0 rounded-full",
                    RED.includes(a.kind) ? "bg-destructive" : "bg-brand-gold"
                  )}
                />
                <div className="flex min-w-0 flex-col gap-0.5 text-sm">
                  {can(a.link) ? (
                    <Link
                      to={a.link}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {title}
                    </Link>
                  ) : (
                    <span className="font-medium">{title}</span>
                  )}
                  {sub && (
                    <span className="text-xs text-muted-foreground">{sub}</span>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function Appointments({
  data,
  can,
}: {
  data: HospitalDashboard
  can: (url: string) => boolean
}) {
  const { t } = useTranslation()
  const a = data.appointments
  const parts = [
    { n: a.came, className: "bg-brand-700" },
    { n: a.toCome, className: "bg-brand-gold" },
    { n: a.late, className: "bg-destructive" },
  ].filter((p) => p.n > 0)
  return (
    <Card
      title={t("dash.appts.title")}
      link={
        can("/appointments") && (
          <CardLink to="/appointments">{t("nav.appointments.list")}</CardLink>
        )
      }
    >
      <div className="flex flex-col gap-3 pt-1">
        <div
          aria-hidden="true"
          className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted"
        >
          {parts.map((p, i) => (
            <div key={i} className={p.className} style={{ flex: p.n }} />
          ))}
        </div>
        <dl className="grid grid-cols-3 gap-2 text-xs">
          <div>
            <dt className="text-muted-foreground">{t("dash.appts.came")}</dt>
            <dd className="text-xl font-semibold tabular-nums">{a.came}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("dash.appts.toCome")}</dt>
            <dd className="text-xl font-semibold tabular-nums">{a.toCome}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("dash.appts.late")}</dt>
            <dd
              className={cn(
                "text-xl font-semibold tabular-nums",
                a.late > 0 && "text-destructive"
              )}
            >
              {a.late}
            </dd>
          </div>
        </dl>
        <p className="text-xs text-muted-foreground">
          {[
            t("dash.appts.booked", { count: a.booked }),
            a.next
              ? a.next.doctor
                ? t("dash.appts.nextWith", {
                    time: timeOf(a.next.at),
                    doctor: a.next.doctor,
                  })
                : t("dash.appts.next", { time: timeOf(a.next.at) })
              : t("dash.appts.noMore"),
          ].join(" · ")}
        </p>
      </div>
    </Card>
  )
}
