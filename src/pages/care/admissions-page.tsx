import { useState } from "react"
import { Link } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import {
  BedDouble,
  CircleCheck,
  Eye,
  HeartPulse,
  LogOut,
  MoreHorizontal,
  Plus,
  ShieldCheck,
} from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote, PageHeader } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api, errorText, patientNumber } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { AlertDot } from "@/pages/diagnostics/alert-dot"
import { rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import { minutesSince } from "@/pages/queue/queue"
import { useWait } from "@/pages/queue/queue-lane"
import {
  stayDay,
  useAdmissions,
  useWards,
  type Admission,
  type Condition,
} from "./care"
import { AdmitDialog } from "./admit-dialog"
import { DischargeDialog } from "./discharge-dialog"
import { unitLabel } from "@/lib/departments"

const CONDITIONS: Condition[] = ["stable", "watch", "ready"]

/** /ipd/admissions: who needs a bed, who is in one, and how full each ward is. */
export function AdmissionsPage() {
  const { t } = useTranslation()
  usePageTitle(t("care.ipd.title"))
  const queryClient = useQueryClient()
  const wait = useWait()
  const wards = useWards()
  const admissions = useAdmissions()
  const [wardFilter, setWardFilter] = useState("ALL")
  const [admitting, setAdmitting] = useState<Admission | "new">()
  const [discharging, setDischarging] = useState<Admission>()
  const [busy, setBusy] = useState(false)

  const all = admissions.data ?? []
  const requests = all.filter((a) => a.status === "requested")
  const inpatients = all
    .filter((a) => a.status === "admitted")
    .filter((a) => wardFilter === "ALL" || a.ward === wardFilter)
    .sort(
      (a, b) =>
        a.wardName.localeCompare(b.wardName) || (a.bed ?? 0) - (b.bed ?? 0)
    )

  async function post(path: string, body: object, message: string) {
    setBusy(true)
    try {
      await api(path, body)
      for (const key of ["admissions", "wards"])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(message)
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  if (admissions.error)
    return <ErrorNote>{errorText(admissions.error)}</ErrorNote>

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("care.ipd.title")}
        description={t("care.ipd.description")}
        actions={
          <Button onClick={() => setAdmitting("new")}>
            <Plus />
            {t("care.ipd.admit")}
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(wards.data ?? []).map((w) => {
          const used = w.taken.length
          const full = used / w.beds > 0.85
          return (
            <Link
              key={w.id}
              to={`/ipd/wards?ward=${w.id}`}
              className="rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <Card className="h-full gap-2.5 p-4 transition-colors hover:bg-muted/40">
                <div className="flex items-baseline justify-between">
                  <span className="font-semibold">{unitLabel(w.name)}</span>
                  <span
                    className={cn(
                      "text-sm tabular-nums",
                      full
                        ? "font-semibold text-destructive"
                        : "text-muted-foreground"
                    )}
                  >
                    {used}/{w.beds}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      full ? "bg-destructive" : "bg-primary"
                    )}
                    style={{ width: `${(used / w.beds) * 100}%` }}
                  />
                </div>
                <span className="text-xs text-muted-foreground">
                  {w.open
                    ? t("wards.readyCount", { count: w.free })
                    : t("wards.notTaking")}
                </span>
              </Card>
            </Link>
          )
        })}
      </div>

      {admissions.isPending ? (
        <ProgressBar />
      ) : (
        <>
          <section className="flex flex-col gap-3">
            <h3 className="flex items-center gap-2 font-semibold">
              {t("care.ipd.requests")}
              {requests.length > 0 && (
                <span className="rounded-full bg-brand-gold px-2 py-0.5 text-xs text-brand-900">
                  {requests.length}
                </span>
              )}
            </h3>
            {requests.length ? (
              <Card className="gap-0 py-0">
                {requests.map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-center gap-3 border-b px-4 py-3 last:border-b-0"
                  >
                    <div className="flex min-w-0 flex-[1_1_18rem] flex-col">
                      <span className="font-medium">
                        {a.rank && `${rankLabel(a.rank)} `}
                        {a.patientName}{" "}
                        <span className="text-sm font-normal text-muted-foreground">
                          {patientNumber(a.patientNumber)}
                        </span>
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {[
                          a.diagnosis ?? a.reason,
                          unitLabel(a.wardName),
                          a.requestedByName ?? a.source,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                    <span className="text-sm text-muted-foreground">
                      {t("care.ipd.waiting", {
                        wait: wait(minutesSince(a.requestedAt)),
                      })}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onClick={() =>
                          void post(
                            `admissions/${a.id}/cancel`,
                            {},
                            t("care.ipd.toast.cancelled", {
                              name: a.patientName,
                            })
                          )
                        }
                      >
                        {t("care.ipd.cancelRequest")}
                      </Button>
                      <Button disabled={busy} onClick={() => setAdmitting(a)}>
                        <BedDouble />
                        {t("care.ipd.giveBed")}
                      </Button>
                    </div>
                  </div>
                ))}
              </Card>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("care.ipd.noRequests")}
              </p>
            )}
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">{t("care.ipd.inpatients")}</h3>
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label={t("care.admit.ward")}
              >
                {[
                  { id: "ALL", name: t("care.ipd.allWards") },
                  ...(wards.data ?? []),
                ].map((w) => (
                  <Button
                    key={w.id}
                    size="sm"
                    variant={wardFilter === w.id ? "default" : "outline"}
                    aria-pressed={wardFilter === w.id}
                    onClick={() => setWardFilter(w.id)}
                  >
                    {unitLabel(w.name)}
                  </Button>
                ))}
              </div>
            </div>
            {inpatients.length ? (
              <Card className="gap-0 overflow-x-auto py-0">
                <table className="w-full min-w-[48rem] text-sm">
                  <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">
                        {t("care.ipd.col.bed")}
                      </th>
                      <th className="px-4 py-2.5 font-medium">
                        {t("care.ipd.col.patient")}
                      </th>
                      <th className="px-4 py-2.5 font-medium">
                        {t("care.ipd.col.why")}
                      </th>
                      <th className="px-4 py-2.5 font-medium">
                        {t("care.ipd.col.doctor")}
                      </th>
                      <th className="px-4 py-2.5 font-medium">
                        {t("care.ipd.col.day")}
                      </th>
                      <th className="px-4 py-2.5 font-medium">
                        {t("care.ipd.col.condition")}
                      </th>
                      <th className="w-12" />
                    </tr>
                  </thead>
                  <tbody>
                    {inpatients.map((a) => {
                      const day = stayDay(a.admittedAt ?? a.requestedAt)
                      return (
                        <tr key={a.id} className="border-t">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="font-medium">
                              {unitLabel(a.wardName)}
                            </span>
                            <span className="text-muted-foreground">
                              {" "}
                              · {t("care.admit.bedN", { n: a.bed })}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <Link
                              to={`/ipd/stays/${a.id}`}
                              className="font-medium hover:underline"
                            >
                              {a.rank && `${rankLabel(a.rank)} `}
                              {a.patientName}
                            </Link>
                            <AlertDot patientId={a.patientId} />
                            <div className="text-xs text-muted-foreground">
                              {patientNumber(a.patientNumber)}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {a.diagnosis ?? a.reason}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {a.doctorName ?? "—"}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                            {a.expectedDays
                              ? t("care.ipd.dayOf", { day, of: a.expectedDays })
                              : t("care.ipd.day", { day })}
                          </td>
                          <td className="px-4 py-3">
                            <ConditionBadge condition={a.condition} />
                          </td>
                          <td className="px-2 py-3 text-right">
                            <InpatientMenu
                              admission={a}
                              busy={busy}
                              onCondition={(condition) =>
                                void post(
                                  `admissions/${a.id}/condition`,
                                  { condition },
                                  t("care.ipd.toast.condition", {
                                    name: a.patientName,
                                    condition: t(`care.condition.${condition}`),
                                  })
                                )
                              }
                              onDischarge={() => setDischarging(a)}
                            />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </Card>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("care.ipd.noInpatients")}
              </p>
            )}
          </section>
        </>
      )}

      {admitting && (
        <AdmitDialog
          request={admitting === "new" ? undefined : admitting}
          onClose={() => setAdmitting(undefined)}
        />
      )}
      {discharging && (
        <DischargeDialog
          admission={discharging}
          onClose={() => setDischarging(undefined)}
        />
      )}
    </div>
  )
}

function ConditionBadge({ condition }: { condition: Condition }) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        condition === "watch"
          ? "bg-destructive/10 text-destructive"
          : condition === "ready"
            ? "bg-brand-gold/25 text-brand-900 dark:text-brand-gold"
            : "bg-muted text-muted-foreground"
      )}
    >
      {t(`care.condition.${condition}`)}
    </span>
  )
}

const CONDITION_ICON = {
  stable: ShieldCheck,
  watch: HeartPulse,
  ready: CircleCheck,
}

function InpatientMenu({
  admission,
  busy,
  onCondition,
  onDischarge,
}: {
  admission: Admission
  busy: boolean
  onCondition: (condition: Condition) => void
  onDischarge: () => void
}) {
  const { t } = useTranslation()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={busy}
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("care.ipd.actions", { name: admission.patientName })}
            className="text-muted-foreground"
          />
        }
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        {CONDITIONS.filter((c) => c !== admission.condition).map((c) => {
          const Icon = CONDITION_ICON[c]
          return (
            <DropdownMenuItem key={c} onClick={() => onCondition(c)}>
              <Icon className="mr-2 h-4 w-4" />
              {t(`care.ipd.mark.${c}`)}
            </DropdownMenuItem>
          )
        })}
        <DropdownMenuItem render={<Link to={`/ipd/stays/${admission.id}`} />}>
          <BedDouble className="mr-2 h-4 w-4" />
          {t("care.ipd.openStay")}
        </DropdownMenuItem>
        <DropdownMenuItem
          render={<Link to={`/patients/${admission.patientId}`} />}
        >
          <Eye className="mr-2 h-4 w-4" />
          {t("intake.viewPatient")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onDischarge}>
          <LogOut className="mr-2 h-4 w-4" />
          {t("care.ipd.discharge")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
