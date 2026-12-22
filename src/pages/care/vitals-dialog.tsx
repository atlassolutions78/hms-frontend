import { useState, type FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { TriangleAlert } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote } from "@/components/field"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { api, errorText } from "@/lib/hms-api"
import { cn } from "@/lib/utils"
import type { QueueEntry } from "@/pages/queue/queue"
import {
  VITAL_FIELDS,
  bmiOf,
  flagOf,
  outOfRange,
  pressureFlag,
  type Flag,
  type Vitals,
} from "./care"

type Draft = Record<string, string>

const toNumber = (value?: string) =>
  value === undefined || value.trim() === "" ? undefined : Number(value)

/**
 * The nurse's readings for a waiting patient. Out-of-range values show in
 * red, and a waiting patient with any can be marked urgent in the same go.
 */
export function VitalsDialog({
  entry,
  triage = false,
  stayId,
  onClose,
}: {
  /** Record for a ward stay instead of a queue ticket. */
  triage?: boolean
  stayId?: string
  entry: Pick<
    QueueEntry,
    "id" | "ticket" | "patientName" | "status" | "priority" | "vitals"
  >
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const old = entry.vitals
  const [complaint, setComplaint] = useState("")
  const [urgent, setUrgent] = useState(entry.priority === "urgent")
  const [draft, setDraft] = useState<Draft>(() => {
    const start: Draft = {}
    for (const key of [
      "systolic",
      "diastolic",
      ...VITAL_FIELDS.map((f) => f.key),
    ])
      start[key] = old?.[key as keyof Vitals]?.toString() ?? ""
    return start
  })
  const [pain, setPain] = useState<number | undefined>(old?.pain)
  const [note, setNote] = useState(old?.note ?? "")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  const values: Partial<Vitals> = Object.fromEntries(
    Object.entries(draft).map(([key, value]) => [key, toNumber(value)])
  )
  const flagged = outOfRange(values)
  const canMarkUrgent =
    flagged.length > 0 &&
    entry.status === "waiting" &&
    entry.priority !== "urgent"
  const reason = flagged
    .map((key) => t(`care.vitals.reasons.${key}`))
    .join(", ")
  const [markUrgent, setMarkUrgent] = useState(true)
  const bmi = bmiOf(values)

  const set = (key: string) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setDraft((current) => ({ ...current, [key]: event.target.value }))

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (
      Object.values(values).every((v) => v === undefined) &&
      pain === undefined
    ) {
      setError(t("care.vitals.empty"))
      return
    }
    setPending(true)
    setError("")
    try {
      await api(
        stayId
          ? `admissions/${stayId}/vitals`
          : `queue/${entry.id}/${triage ? "complete-triage" : "vitals"}`,
        {
          ...values,
          pain,
          note,
          complaint: triage ? complaint.trim() : undefined,
          urgentReason: triage
            ? urgent
              ? t("nav.triage")
              : undefined
            : canMarkUrgent && markUrgent
              ? reason
              : undefined,
        }
      )
      for (const key of stayId ? ["stay"] : ["queue", "visit"])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(t("care.vitals.saved", { ticket: entry.ticket }))
      onClose()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {t(triage ? "nav.triage" : "care.vitals.title")}
          </DialogTitle>
          <DialogDescription>
            {entry.ticket} · {entry.patientName}
          </DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
          {triage && (
            <label className="grid gap-2 text-sm font-medium">
              {t("triage.complaint")}
              <Textarea
                required
                maxLength={500}
                rows={2}
                value={complaint}
                onChange={(e) => setComplaint(e.target.value)}
              />
            </label>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Reading
              label={t("care.vitals.pressure")}
              unit="mmHg"
              flag={pressureFlag(values)}
              hint={t("care.vitals.normal.pressure")}
            >
              <input
                inputMode="numeric"
                aria-label={t("care.vitals.systolic")}
                placeholder="120"
                value={draft.systolic}
                onChange={set("systolic")}
                className="w-12 min-w-0 bg-transparent text-center outline-none"
              />
              <span className="text-muted-foreground">/</span>
              <input
                inputMode="numeric"
                aria-label={t("care.vitals.diastolic")}
                placeholder="80"
                value={draft.diastolic}
                onChange={set("diastolic")}
                className="w-12 min-w-0 bg-transparent text-center outline-none"
              />
            </Reading>
            {VITAL_FIELDS.map((field) => {
              const flag = flagOf(field.key, values[field.key])
              return (
                <Reading
                  key={field.key}
                  label={t(`care.vitals.${field.key}`)}
                  unit={field.unit}
                  flag={flag}
                  hint={
                    field.key === "height" && bmi
                      ? t("care.vitals.bmi", { bmi })
                      : field.normal
                        ? t("care.vitals.normalRange", {
                            from: field.normal[0],
                            to: field.normal[1],
                          })
                        : t("care.vitals.optional")
                  }
                >
                  <input
                    type="number"
                    step={field.step}
                    aria-label={t(`care.vitals.${field.key}`)}
                    value={draft[field.key]}
                    onChange={set(field.key)}
                    className="min-w-0 flex-1 [appearance:textfield] bg-transparent outline-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                </Reading>
              )
            })}
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t("care.vitals.pain")}</span>
            <div
              role="radiogroup"
              aria-label={t("care.vitals.pain")}
              className="grid grid-cols-11 gap-1"
            >
              {Array.from({ length: 11 }, (_, n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={pain === n}
                  onClick={() => setPain(pain === n ? undefined : n)}
                  className={cn(
                    "h-9 rounded-lg border text-sm transition-colors",
                    pain === n
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:bg-muted"
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t("care.vitals.note")}
            <Textarea
              rows={2}
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>

          {triage && (
            <label className="flex items-center gap-3 text-sm font-medium">
              {t("triage.priority")}
              <select
                className="rounded-lg border bg-background p-2"
                value={urgent ? "urgent" : "normal"}
                onChange={(e) => setUrgent(e.target.value === "urgent")}
              >
                <option value="normal">{t("queue.normal")}</option>
                <option value="urgent">{t("queue.urgent")}</option>
              </select>
            </label>
          )}
          {!triage && canMarkUrgent && (
            <div className="flex flex-col gap-2 rounded-xl bg-destructive/10 px-3.5 py-3 text-sm">
              <span className="flex items-start gap-2 text-destructive">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                {t("care.vitals.outOfRange", { count: flagged.length })}
              </span>
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={markUrgent}
                  onCheckedChange={(checked) => setMarkUrgent(!!checked)}
                />
                {t("care.vitals.markUrgent", { ticket: entry.ticket, reason })}
              </label>
            </div>
          )}

          {error && <ErrorNote>{error}</ErrorNote>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={pending || (triage && !complaint.trim())}
            >
              {pending
                ? t("common.saving")
                : t(triage ? "triage.complete" : "care.vitals.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** One reading: its box turns red when out of range. */
function Reading({
  label,
  unit,
  flag,
  hint,
  children,
}: {
  label: string
  unit: string
  flag: Flag
  hint: string
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div
        className={cn(
          "flex h-10 items-center gap-2 rounded-xl border px-3 text-sm font-medium",
          flag ? "border-destructive bg-destructive/5" : "bg-input/30"
        )}
      >
        {children}
        <span className="ml-auto text-xs font-normal text-muted-foreground">
          {unit}
        </span>
      </div>
      <span
        className={cn(
          "text-xs",
          flag ? "font-semibold text-destructive" : "text-muted-foreground"
        )}
      >
        {flag ? `${t(`care.flag.${flag}`)} · ${hint}` : hint}
      </span>
    </div>
  )
}
