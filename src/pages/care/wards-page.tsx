import { useContext, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { BedDouble, Package, Plus, Settings } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote, PageHeader } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { AuthContext } from "@/lib/auth"
import { api, errorText, patientNumber } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { rankLabel } from "@/lib/roster"
import { cn } from "@/lib/utils"
import { minutesSince } from "@/pages/queue/queue"
import { useWait } from "@/pages/queue/queue-lane"
import { AdmitDialog } from "./admit-dialog"
import {
  stayDay,
  useBedMap,
  useWards,
  type Admission,
  type Bed,
  type BedMap,
} from "./care"
import { AskStoreDialog } from "@/pages/stores/ask-store-dialog"
import { DischargeDialog } from "./discharge-dialog"
import { unitLabel } from "@/lib/departments"

const CLOSE_REASONS = [0, 1, 2, 3]

/** A date and time in Kigali, short: "Wed 16 Dec, 10:00". */
function when(iso: string, language: string) {
  return new Intl.DateTimeFormat(language, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Kigali",
  }).format(new Date(iso))
}

/** The reasons the system writes itself, said in the reader's language. */
const SYSTEM_REASONS: Record<string, string> = {
  "Patient went home": "wards.reason.home",
  "Patient moved to another bed": "wards.reason.moved",
  "Broken side rail": "wards.reason.rail",
  "Kept as an isolation room": "wards.reason.isolation",
}

function useReasonText() {
  const { t } = useTranslation()
  return (reason?: string) =>
    reason && SYSTEM_REASONS[reason] ? t(SYSTEM_REASONS[reason]) : reason
}

/** A date in Kigali: "Fri 18 Dec". */
function dateOnly(iso: string, language: string) {
  return new Intl.DateTimeFormat(language, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Africa/Kigali",
  }).format(new Date(iso))
}

/** /ipd/wards: every bed of a ward, what state it is in, and what to do. */
export function WardsPage() {
  const { t } = useTranslation()
  usePageTitle(t("wards.title"))
  const auth = useContext(AuthContext)
  const isAdmin = auth?.user?.role === "admin"
  const wards = useWards()
  const [params, setParams] = useSearchParams()
  const wardId = params.get("ward") ?? wards.data?.[0]?.id
  const map = useBedMap(wardId)
  const [admitting, setAdmitting] = useState(false)
  const [asking, setAsking] = useState(false)

  if (wards.error) return <ErrorNote>{errorText(wards.error)}</ErrorNote>
  const all = wards.data ?? []
  const patients = all.reduce((sum, w) => sum + w.taken.length, 0)
  const beds = all.reduce((sum, w) => sum + w.beds, 0)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("wards.title")}
        description={
          wards.data ? t("wards.description", { patients, beds }) : undefined
        }
        actions={
          <>
            {isAdmin && (
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link to="/ipd/wards/setup" />}
              >
                <Settings />
                {t("wards.setUp")}
              </Button>
            )}
            <Button variant="outline" onClick={() => setAsking(true)}>
              <Package />
              {t("pharm.ask.title")}
            </Button>
            <Button onClick={() => setAdmitting(true)}>
              <Plus />
              {t("care.ipd.admit")}
            </Button>
          </>
        }
      />

      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={t("care.admit.ward")}
      >
        {all.map((w) => {
          const on = w.id === wardId
          return (
            <Button
              key={w.id}
              variant={on ? "default" : "outline"}
              aria-pressed={on}
              onClick={() => setParams({ ward: w.id }, { replace: true })}
            >
              {unitLabel(w.name)}
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs",
                  on
                    ? "bg-white/15"
                    : w.free === 0 || !w.open
                      ? "bg-destructive/10 font-semibold text-destructive"
                      : "bg-muted text-muted-foreground"
                )}
              >
                {w.open
                  ? t("wards.readyCount", { count: w.free })
                  : t("wards.notTaking")}
              </span>
            </Button>
          )
        })}
      </div>

      {map.error ? (
        <ErrorNote>{errorText(map.error)}</ErrorNote>
      ) : !map.data ? (
        <ProgressBar />
      ) : (
        <WardView key={map.data.id} map={map.data} />
      )}

      {admitting && <AdmitDialog onClose={() => setAdmitting(false)} />}
      {asking && (
        <AskStoreDialog wardId={wardId} onClose={() => setAsking(false)} />
      )}
    </div>
  )
}

function WardView({ map }: { map: BedMap }) {
  const { t } = useTranslation()
  const wait = useWait()
  const firstUsed = map.beds.find((b) => b.state === "used")?.n
  const [selected, setSelected] = useState(firstUsed ?? 1)
  const [giving, setGiving] = useState<{ request?: Admission; bed?: number }>()
  const bed = map.beds.find((b) => b.n === selected) ?? map.beds[0]
  const stays = map.beds.flatMap((b) => (b.stay ? [b.stay] : []))
  const figures = [
    { key: "free", value: map.free, dark: true },
    { key: "used", value: map.taken.length },
    { key: "cleaning", value: map.cleaning.length },
    { key: "closed", value: map.closed.length },
    {
      key: "home",
      value: stays.filter((s) => s.condition === "ready").length,
    },
  ]

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {figures.map((f) => (
          <Card
            key={f.key}
            className={cn(
              "gap-1 p-4",
              f.dark && "border-transparent bg-brand-900 text-white"
            )}
          >
            <span
              className={cn(
                "text-xs",
                f.dark ? "text-white/75" : "text-muted-foreground"
              )}
            >
              {t(`wards.figure.${f.key}`)}
            </span>
            <span
              className={cn(
                "text-3xl font-semibold tabular-nums",
                f.dark && "text-brand-gold"
              )}
            >
              {f.value}
            </span>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <Card className="min-w-0 flex-[999_1_30rem] gap-4 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-semibold">
              {t("wards.wardBeds", {
                name: unitLabel(map.name),
                count: map.beds.length,
              })}
            </h3>
            <span className="text-xs text-muted-foreground">
              {[
                unitLabel(map.where),
                t("wards.nurseInCharge", { name: map.nurse }),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          {!map.open && (
            <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {t("wards.closedWard")}
            </p>
          )}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2.5">
            {map.beds.map((b) => (
              <BedTile
                key={b.n}
                bed={b}
                selected={b.n === bed.n}
                onPick={() => setSelected(b.n)}
              />
            ))}
          </div>
          <Legend />
        </Card>

        <BedPanel
          map={map}
          bed={bed}
          onGive={() => setGiving({ bed: bed.n })}
        />
      </div>

      <Card className="gap-0 p-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{t("wards.coming")}</h3>
          <span className="text-xs text-muted-foreground">
            {t("wards.comingHint")}
          </span>
        </div>
        {map.coming.length ? (
          map.coming.map((a) => (
            <div
              key={a.id}
              className="flex flex-wrap items-center gap-3 border-t py-3"
            >
              <div className="flex min-w-0 flex-[1_1_16rem] flex-col">
                <span className="font-medium">
                  {a.rank && `${rankLabel(a.rank)} `}
                  {a.patientName}
                </span>
                <span className="text-sm text-muted-foreground">
                  {[a.diagnosis ?? a.reason, a.requestedByName ?? a.source]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              <span className="text-sm text-muted-foreground">
                {t("care.ipd.waiting", {
                  wait: wait(minutesSince(a.requestedAt)),
                })}
              </span>
              <Button size="sm" onClick={() => setGiving({ request: a })}>
                <BedDouble />
                {t("care.ipd.giveBed")}
              </Button>
            </div>
          ))
        ) : (
          <p className="border-t py-3 text-sm text-muted-foreground">
            {t("wards.noneComing")}
          </p>
        )}
      </Card>

      {giving && (
        <AdmitDialog
          request={giving.request}
          start={giving.bed ? { ward: map.id, bed: giving.bed } : undefined}
          onClose={() => setGiving(undefined)}
        />
      )}
    </>
  )
}

function BedTile({
  bed,
  selected,
  onPick,
}: {
  bed: Bed
  selected: boolean
  onPick: () => void
}) {
  const { t } = useTranslation()
  const reasonOf = useReasonText()
  const stay = bed.stay
  const tag =
    stay?.condition === "watch"
      ? {
          label: t("wards.tag.watch"),
          className: "bg-destructive/10 text-destructive",
        }
      : stay?.condition === "ready"
        ? {
            label: t("wards.tag.home"),
            className: "bg-brand-gold text-brand-900",
          }
        : undefined
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      className={cn(
        "flex min-h-26 flex-col items-start gap-1 rounded-2xl p-3 text-left transition-shadow",
        selected && "ring-3 ring-brand-gold",
        bed.state === "used" &&
          "border border-brand-200 bg-brand-50 dark:bg-primary/15",
        bed.state === "free" && "border-[1.5px] border-primary/70 bg-card",
        bed.state === "cleaning" &&
          "border border-dashed border-muted-foreground/60 bg-card",
        bed.state === "closed" && "bg-muted text-muted-foreground"
      )}
    >
      <span className="flex w-full items-center justify-between gap-1">
        <span className="text-xs font-semibold">
          {t("care.admit.bedN", { n: bed.n })}
        </span>
        {tag && (
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[10px] font-semibold",
              tag.className
            )}
          >
            {tag.label}
          </span>
        )}
      </span>
      <span className="w-full truncate text-sm font-medium">
        {stay
          ? `${stay.rank ? `${rankLabel(stay.rank)} ` : ""}${stay.patientName}`
          : t(`wards.state.${bed.state}`)}
      </span>
      <span className="line-clamp-2 text-xs text-muted-foreground">
        {stay
          ? [
              t("care.ipd.day", {
                day: stayDay(stay.admittedAt ?? stay.requestedAt),
              }),
              stay.doctorName,
            ]
              .filter(Boolean)
              .join(" · ")
          : bed.state === "free"
            ? t("wards.readyHint")
            : reasonOf(bed.reason)}
      </span>
    </button>
  )
}

function Legend() {
  const { t } = useTranslation()
  const items = [
    { key: "used", swatch: "border border-brand-200 bg-brand-50" },
    { key: "free", swatch: "border-[1.5px] border-primary/70 bg-card" },
    {
      key: "cleaning",
      swatch: "border border-dashed border-muted-foreground/60 bg-card",
    },
    { key: "closed", swatch: "bg-muted" },
  ]
  return (
    <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
      {items.map((i) => (
        <span key={i.key} className="inline-flex items-center gap-1.5">
          <span className={cn("size-3.5 rounded", i.swatch)} />
          {t(`wards.state.${i.key}`)}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-destructive" />
        {t("care.condition.watch")}
      </span>
    </div>
  )
}

function BedPanel({
  map,
  bed,
  onGive,
}: {
  map: BedMap
  bed: Bed
  onGive: () => void
}) {
  const { t, i18n } = useTranslation()
  const reasonOf = useReasonText()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState("0")
  const [moving, setMoving] = useState(false)
  const [discharging, setDischarging] = useState(false)
  const stay = bed.stay

  async function act(action: string, message: string) {
    setBusy(true)
    try {
      await api(`wards/${map.id}/beds/${bed.n}`, {
        action,
        reason: t(`wards.closeReason.${reason}`),
      })
      void queryClient.invalidateQueries({ queryKey: ["wards"] })
      toast.success(message)
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  const label = t("wards.bedOf", { ward: unitLabel(map.name), n: bed.n })
  return (
    <Card className="flex-[1_1_18rem] gap-4 p-5 lg:max-w-sm">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{label}</h3>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
            bed.state === "free"
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground"
          )}
        >
          {t(`wards.state.${bed.state}`)}
        </span>
      </div>

      {stay && (
        <>
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-xl bg-brand-900 text-sm font-bold text-brand-gold">
              {stay.patientName
                .split(" ")
                .slice(0, 2)
                .map((part) => part[0])
                .join("")}
            </span>
            <div className="flex flex-col">
              <span className="font-semibold">
                {stay.rank && `${rankLabel(stay.rank)} `}
                {stay.patientName}
              </span>
              <span className="text-xs text-muted-foreground">
                {patientNumber(stay.patientNumber)}
              </span>
            </div>
          </div>
          <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{t("care.ipd.col.why")}</dt>
            <dd>{stay.diagnosis ?? stay.reason}</dd>
            <dt className="text-muted-foreground">{t("wards.inSince")}</dt>
            <dd>
              {when(stay.admittedAt ?? stay.requestedAt, i18n.language)} ·{" "}
              {t("care.ipd.day", {
                day: stayDay(stay.admittedAt ?? stay.requestedAt),
              })}
            </dd>
            <dt className="text-muted-foreground">
              {t("care.ipd.col.doctor")}
            </dt>
            <dd>{stay.doctorName ?? "—"}</dd>
            <dt className="text-muted-foreground">
              {t("care.ipd.col.condition")}
            </dt>
            <dd
              className={cn(
                stay.condition === "watch" && "font-semibold text-destructive"
              )}
            >
              {t(`care.condition.${stay.condition}`)}
            </dd>
            <dt className="text-muted-foreground">{t("wards.expectedHome")}</dt>
            <dd>
              {stay.expectedHome
                ? dateOnly(stay.expectedHome, i18n.language)
                : t("wards.notSet")}
            </dd>
          </dl>
          <Button
            nativeButton={false}
            render={<Link to={`/ipd/stays/${stay.id}`} />}
          >
            {t("care.ipd.openStay")}
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="flex-[1_1_8rem]"
              onClick={() => setMoving(true)}
            >
              {t("care.stay.move")}
            </Button>
            <Button
              variant="outline"
              className="flex-[1_1_8rem]"
              onClick={() => setDischarging(true)}
            >
              {t("care.ipd.discharge")}
            </Button>
          </div>
          {moving && (
            <AdmitDialog
              request={stay}
              moving
              onClose={() => setMoving(false)}
            />
          )}
          {discharging && (
            <DischargeDialog
              admission={stay}
              onClose={() => setDischarging(false)}
            />
          )}
        </>
      )}

      {bed.state === "free" && (
        <>
          <p className="text-sm text-muted-foreground">{t("wards.freeHint")}</p>
          <Button disabled={!map.open} onClick={onGive}>
            <BedDouble />
            {t("wards.giveThis")}
          </Button>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">
              {t("wards.closeBecause")}
            </span>
            <OptionSelect
              value={reason}
              onChange={setReason}
              options={CLOSE_REASONS.map((r) => ({
                value: String(r),
                label: t(`wards.closeReason.${r}`),
              }))}
            />
          </div>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void act("close", t("wards.toast.closed", { bed: label }))
            }
          >
            {t("wards.closeBed")}
          </Button>
        </>
      )}

      {bed.state === "cleaning" && (
        <>
          <p className="text-sm text-muted-foreground">
            {[reasonOf(bed.reason), bed.at && when(bed.at, i18n.language)]
              .filter(Boolean)
              .join(" · ")}
            . {t("wards.cleaningHint")}
          </p>
          <Button
            disabled={busy}
            onClick={() =>
              void act("clean", t("wards.toast.clean", { bed: label }))
            }
          >
            {t("wards.markClean")}
          </Button>
        </>
      )}

      {bed.state === "closed" && (
        <>
          <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{t("care.ipd.col.why")}</dt>
            <dd>{reasonOf(bed.reason)}</dd>
            <dt className="text-muted-foreground">{t("wards.closedBy")}</dt>
            <dd>
              {[bed.by, bed.at && when(bed.at, i18n.language)]
                .filter(Boolean)
                .join(" · ")}
            </dd>
          </dl>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void act("open", t("wards.toast.opened", { bed: label }))
            }
          >
            {t("wards.reopen")}
          </Button>
        </>
      )}
    </Card>
  )
}
