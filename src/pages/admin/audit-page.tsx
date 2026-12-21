import { useState } from "react"
import { Link, useSearchParams } from "react-router"
import { Download, Info, Search } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { DatePicker } from "@/components/date-picker"
import { ErrorNote } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { cn } from "@/lib/utils"
import { downloadCsv } from "@/pages/billing/billing"
import {
  AREAS,
  actionText,
  auditPath,
  changeValue,
  roleText,
  timeOf,
  useAudit,
  whenText,
  type AuditData,
  type AuditLine,
  type AuditQuery,
} from "./admin"

const PERIODS = ["today", "week", "month", "range"] as const

/** /admin/audit: who did what, and when. */
export function AuditPage() {
  const { t, i18n } = useTranslation()
  usePageTitle(t("nav.admin.audit"))
  const [params] = useSearchParams()
  const [q, setQ] = useState<AuditQuery>(() => ({
    period: (PERIODS as readonly string[]).includes(params.get("period") ?? "")
      ? (params.get("period") as AuditQuery["period"])
      : "today",
    user: params.get("user") ?? undefined,
    limit: 50,
  }))
  const [selected, setSelected] = useState<string>()
  const audit = useAudit(q)
  const set = (patch: Partial<AuditQuery>) =>
    setQ((old) => ({ ...old, limit: 50, ...patch }))
  const data = audit.data
  const f = data?.figures
  const line = data?.lines.find((l) => l.id === selected) ?? data?.lines[0]

  async function exportCsv() {
    try {
      const all = await api<AuditData>(auditPath({ ...q, limit: 100_000 }))
      downloadCsv(
        `audit-${all.from}${all.to !== all.from ? `-${all.to}` : ""}.csv`,
        [
          [
            t("audit.col.when"),
            t("audit.col.who"),
            t("admin.field.role"),
            t("audit.col.what"),
            t("audit.col.record"),
            t("audit.col.from"),
            t("audit.col.outcome"),
            t("audit.changed"),
          ],
          ...all.lines.map((l) => [
            new Date(l.at).toLocaleString(i18n.language, {
              timeZone: "Africa/Kigali",
            }),
            l.byName,
            l.byRole ? roleText(t, l.byRole) : "",
            actionText(t, l),
            l.record ?? "",
            l.from,
            t(l.refused ? "audit.refused" : "audit.done"),
            (l.changes ?? [])
              .map(
                (c) =>
                  `${t(`audit.field.${c.field}`)}: ${changeValue(t, c.field, c.before)} → ${changeValue(t, c.field, c.after)}`
              )
              .join("; "),
          ]),
        ]
      )
    } catch (cause) {
      toast.error(errorText(cause))
    }
  }

  if (audit.error) return <ErrorNote>{errorText(audit.error)}</ErrorNote>

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {t("audit.kept")}
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">
            {t("audit.heading")}
          </h2>
        </div>
        <Button
          variant="outline"
          className="h-11 rounded-full px-5"
          onClick={exportCsv}
        >
          <Download aria-hidden />
          {t("audit.export")}
        </Button>
      </div>

      <section
        aria-label={t("audit.figures")}
        className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3"
      >
        <button
          type="button"
          onClick={() => set({ refused: false })}
          className="flex flex-col gap-1 rounded-[18px] border-t-4 border-brand-gold bg-brand-700 p-4 text-left text-brand-canvas"
        >
          <span className="text-xs text-brand-canvas/75">
            {t(`audit.fig.lines.${q.period}`)}
          </span>
          <span className="text-[22px] font-semibold tabular-nums">
            {f?.lines ?? 0}
          </span>
          <span className="text-xs text-brand-gold">
            {t("audit.fig.byPeople", { count: f?.people ?? 0 })}
          </span>
        </button>
        <Figure
          label={t("audit.fig.signIns")}
          value={f?.signIns ?? 0}
          sub={t("audit.fig.signInsSub", {
            count: f?.signInPeople ?? 0,
            phones: f?.signInPhones ?? 0,
          })}
          onClick={() => set({ area: "signin", refused: false })}
        />
        <Figure
          label={t("audit.fig.refused")}
          value={f?.refused ?? 0}
          sub={t("audit.fig.refusedSub", {
            passwords: f?.refusedPasswords ?? 0,
            pages: f?.refusedPages ?? 0,
          })}
          urgent={!!f?.refused}
          onClick={() => set({ refused: true, area: undefined })}
        />
        <Figure
          label={t("audit.fig.changed")}
          value={f?.changed ?? 0}
          sub={
            f?.changedBy.length
              ? t("audit.fig.changedBy", { names: f.changedBy.join(", ") })
              : "—"
          }
          onClick={() => set({ area: "admin", refused: false })}
        />
      </section>

      <section className="flex flex-col gap-3.5 rounded-[20px] border bg-card p-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label={t("audit.period")}
            className="flex flex-wrap gap-1.5"
          >
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={q.period === p}
                onClick={() => set({ period: p })}
                className={cn(
                  "h-10 rounded-full border px-3.5 text-[13px]",
                  q.period === p
                    ? "border-primary bg-primary font-medium text-primary-foreground"
                    : "bg-card"
                )}
              >
                {t(`audit.periodName.${p}`)}
              </button>
            ))}
          </div>
          {q.period === "range" && (
            <div className="flex items-center gap-2">
              <DatePicker
                range="past"
                value={q.from}
                onChange={(from) => set({ from })}
                placeholder={t("audit.from")}
              />
              <span className="text-muted-foreground">–</span>
              <DatePicker
                range="past"
                value={q.to}
                onChange={(to) => set({ to })}
                placeholder={t("audit.to")}
              />
            </div>
          )}
          <span className="flex-1" />
          <OptionSelect
            aria-label={t("audit.person")}
            className="h-10 w-auto min-w-36 rounded-full"
            value={q.user ?? ""}
            onChange={(user) => set({ user: user || undefined })}
            options={[
              { value: "", label: t("audit.everyone") },
              ...(data?.people ?? []).map((p) => ({
                value: p.id,
                label: p.name,
              })),
            ]}
          />
          <OptionSelect
            aria-label={t("audit.area")}
            className="h-10 w-auto min-w-36 rounded-full"
            value={q.area ?? ""}
            onChange={(area) => set({ area: area || undefined })}
            options={[
              { value: "", label: t("audit.allAreas") },
              ...AREAS.map((a) => ({
                value: a,
                label: t(`audit.areaName.${a}`),
              })),
            ]}
          />
          <label className="flex h-10 min-w-60 items-center gap-2 rounded-full border px-3.5 text-[13px]">
            <Search className="size-3.5 text-muted-foreground" aria-hidden />
            <span className="sr-only">{t("audit.find")}</span>
            <input
              value={q.q ?? ""}
              onChange={(e) => set({ q: e.target.value })}
              placeholder={t("audit.search")}
              className="flex-1 bg-transparent outline-none"
            />
          </label>
          <button
            type="button"
            aria-pressed={!!q.refused}
            onClick={() => set({ refused: !q.refused })}
            className={cn(
              "h-10 rounded-full border px-3.5 text-[13px]",
              q.refused
                ? "border-red-200 bg-red-50 font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                : "bg-card"
            )}
          >
            {t("audit.onlyRefused")}
          </button>
        </div>

        {audit.isPending && <ProgressBar />}
        {data && !data.lines.length && (
          <p className="border-t px-1 py-4 text-sm text-muted-foreground">
            {t("audit.nothing")}
          </p>
        )}
        {data && data.lines.length > 0 && (
          <div className="flex flex-wrap items-start gap-4">
            <div className="min-w-0 flex-[999_1_600px] overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-[13px]">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="p-2 font-medium">{t("audit.col.when")}</th>
                    <th className="p-2 font-medium">{t("audit.col.who")}</th>
                    <th className="p-2 font-medium">{t("audit.col.what")}</th>
                    <th className="p-2 font-medium">{t("audit.col.record")}</th>
                    <th className="p-2 font-medium">{t("audit.col.from")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.lines.map((l) => (
                    <tr
                      key={l.id}
                      onClick={() => setSelected(l.id)}
                      className={cn(
                        "cursor-pointer border-t hover:bg-muted/50",
                        line?.id === l.id && "bg-muted"
                      )}
                    >
                      <td className="px-2 py-2.5 whitespace-nowrap tabular-nums">
                        {q.period === "today"
                          ? timeOf(l.at, i18n.language)
                          : whenText(t, i18n.language, l.at)}
                      </td>
                      <td className="px-2 py-2.5">
                        <button
                          type="button"
                          onClick={() => setSelected(l.id)}
                          className="text-left font-medium whitespace-nowrap"
                        >
                          {l.byName}
                        </button>
                        <div className="text-xs text-muted-foreground">
                          {l.byRole
                            ? t(`admin.roleOne.${l.byRole}`)
                            : t("audit.unknown")}
                        </div>
                      </td>
                      <td className="px-2 py-2.5">
                        {l.refused && <RefusedChip />}
                        {actionText(t, l)}
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap text-brand-700 dark:text-brand-gold">
                        {l.record ?? "—"}
                      </td>
                      <td className="px-2 py-2.5 text-xs whitespace-nowrap text-muted-foreground">
                        {l.from}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex items-center justify-between px-2 pt-3 text-xs text-muted-foreground">
                <span>
                  {t("audit.showing", {
                    shown: data.lines.length,
                    count: data.total,
                  })}
                </span>
                {data.lines.length < data.total && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-full"
                    onClick={() =>
                      setQ((old) => ({ ...old, limit: old.limit + 50 }))
                    }
                  >
                    {t("audit.more")}
                  </Button>
                )}
              </div>
            </div>
            {line && <Details line={line} />}
          </div>
        )}
      </section>

      <div className="flex items-start gap-2.5 px-1 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{t("audit.footnote")}</span>
      </div>
    </div>
  )
}

function RefusedChip() {
  const { t } = useTranslation()
  return (
    <span className="mr-2 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-red-700 dark:bg-red-950/40 dark:text-red-300">
      {t("audit.refused")}
    </span>
  )
}

function Details({ line: l }: { line: AuditLine }) {
  const { t, i18n } = useTranslation()
  return (
    <aside
      aria-label={t("audit.details")}
      className="flex min-w-0 flex-[1_1_280px] flex-col gap-2.5 rounded-[18px] bg-muted/60 p-4"
    >
      <span className="text-xs text-muted-foreground">
        {whenText(t, i18n.language, l.at)}
      </span>
      <h3 className="font-semibold">{actionText(t, l)}</h3>
      <span
        className={cn(
          "self-start rounded-full px-2.5 py-1 text-[11px] font-semibold",
          l.refused
            ? "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
            : "bg-card text-brand-800 dark:text-brand-canvas"
        )}
      >
        {t(l.refused ? "audit.refused" : "audit.done")}
      </span>
      <div className="grid grid-cols-[80px_1fr] gap-x-2.5 gap-y-1.5 text-[13px]">
        <span className="text-muted-foreground">{t("audit.col.who")}</span>
        <span>
          {l.byName}
          {l.byRole ? ` · ${roleText(t, l.byRole)}` : ""}
        </span>
        <span className="text-muted-foreground">{t("audit.col.record")}</span>
        <span>{l.record ?? "—"}</span>
        <span className="text-muted-foreground">{t("audit.col.from")}</span>
        <span>{l.from}</span>
      </div>
      {l.changes && l.changes.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">
            {t("audit.changed")}
          </span>
          {l.changes.map((c) => (
            <div
              key={c.field}
              className="flex flex-col gap-0.5 rounded-xl bg-card px-3 py-2.5 text-[13px]"
            >
              <span className="font-medium">{t(`audit.field.${c.field}`)}</span>
              <span>
                <span className="text-muted-foreground line-through">
                  {changeValue(t, c.field, c.before)}
                </span>
                {" → "}
                <strong>{changeValue(t, c.field, c.after)}</strong>
              </span>
            </div>
          ))}
        </div>
      )}
      {(l.why || l.whyText) && (
        <p className="text-xs text-muted-foreground">
          {[l.why ? t(`audit.why.${l.why}`) : "", l.whyText]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {l.href && (
        <Link
          to={l.href}
          className="text-[13px] text-brand-700 hover:underline dark:text-brand-gold"
        >
          {t("audit.open")}
        </Link>
      )}
    </aside>
  )
}

function Figure({
  label,
  value,
  sub,
  urgent,
  onClick,
}: {
  label: string
  value: number
  sub: string
  urgent?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-col gap-1 rounded-[18px] border bg-card p-4 text-left hover:bg-muted/40",
        urgent && "border-red-200 dark:border-red-900"
      )}
    >
      <span className="text-xs text-muted-foreground">{label}</span>
      <span
        className={cn(
          "text-[22px] font-semibold tabular-nums",
          urgent && "text-red-700 dark:text-red-300"
        )}
      >
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{sub}</span>
    </button>
  )
}
