import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Check, Plus, Search } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote } from "@/components/field"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api, errorText } from "@/lib/hms-api"
import { IMAGING_EXAMS, LAB_TESTS, imagingExam, labTest } from "@/lib/tests"
import { cn } from "@/lib/utils"
import { testName, type TestOrder } from "./diagnostics"

const LAB_GROUPS = ["blood", "urine", "infection"] as const
const IMAGING_GROUPS = ["xray", "ultrasound", "ct"] as const

/** The doctor asks for lab tests and imaging from a visit or a stay. */
export function OrderDialog({
  patientId,
  encounterId,
  admissionId,
  subtitle,
  priority = false,
  onClose,
}: {
  patientId: string
  encounterId?: string
  admissionId?: string
  /** Who and where: "Cpl Olivier Habineza · HMS-000006 · Medical ward, bed 12". */
  subtitle: string
  priority?: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [kind, setKind] = useState<"lab" | "imaging">("lab")
  const [search, setSearch] = useState("")
  const [picked, setPicked] = useState<string[]>([])
  const [urgent, setUrgent] = useState(priority)
  const [note, setNote] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  const toggle = (id: string) =>
    setPicked((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
    )
  const query = search.trim().toLowerCase()
  const matches = (id: string, name: string) =>
    !query ||
    name.toLowerCase().includes(query) ||
    testName(t, id, name).toLowerCase().includes(query)
  const groups =
    kind === "lab"
      ? LAB_GROUPS.map((g) => ({
          id: g,
          tests: LAB_TESTS.filter(
            (x) => x.group === g && matches(x.id, x.name)
          ),
        }))
      : IMAGING_GROUPS.map((g) => ({
          id: g,
          tests: IMAGING_EXAMS.filter(
            (x) => x.group === g && matches(x.id, x.name)
          ),
        }))
  const labCount = picked.filter((id) => labTest(id)).length
  const imagingCount = picked.length - labCount
  const sendLabel = [
    labCount && t("diag.order.toLab", { count: labCount }),
    imagingCount && t("diag.order.toRadiology", { count: imagingCount }),
  ]
    .filter(Boolean)
    .join(t("diag.order.and"))

  async function send() {
    if (!picked.length) return setError(t("diag.order.pickOne"))
    setPending(true)
    setError("")
    try {
      await api<TestOrder[]>("orders", {
        patientId,
        encounterId,
        admissionId,
        tests: picked,
        urgent,
        note,
      })
      for (const key of ["orders", "worklist", "visit", "queue", "dashboard"])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(t("diag.order.sent", { what: sendLabel }))
      onClose()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("diag.order.title")}</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>

        <div
          role="tablist"
          aria-label={t("diag.order.kind")}
          className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1"
        >
          {(["lab", "imaging"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => setKind(k)}
              className={cn(
                "h-9 rounded-full text-sm",
                kind === k
                  ? "bg-card font-semibold shadow-sm"
                  : "text-muted-foreground"
              )}
            >
              {t(`diag.order.kind.${k}`)}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label={t("diag.order.find")}
            className="pl-9"
            value={search}
            placeholder={t(`diag.order.search.${kind}`)}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-3">
          {groups
            .filter((g) => g.tests.length)
            .map((g) => (
              <div key={g.id} className="flex flex-col gap-2">
                <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  {t(`diag.group.${g.id}`)}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {g.tests.map((x) => {
                    const on = picked.includes(x.id)
                    return (
                      <Button
                        key={x.id}
                        type="button"
                        size="sm"
                        variant={on ? "default" : "outline"}
                        aria-pressed={on}
                        onClick={() => toggle(x.id)}
                      >
                        {on ? <Check /> : <Plus />}
                        {testName(t, x.id, x.name)}
                      </Button>
                    )
                  })}
                </div>
              </div>
            ))}
          {groups.every((g) => !g.tests.length) && (
            <p className="text-sm text-muted-foreground">
              {t("diag.order.noMatch")}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 rounded-2xl bg-muted/60 p-3.5">
          <span className="text-sm font-semibold">
            {t("diag.order.asking", { count: picked.length })}
          </span>
          {picked.map((id) => {
            const lab = labTest(id)
            const name = lab?.name ?? imagingExam(id)?.name ?? id
            return (
              <div
                key={id}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span>
                  <span className="font-medium">{testName(t, id, name)}</span>{" "}
                  <span className="text-muted-foreground">
                    · {t(lab ? "diag.order.kind.lab" : "diag.radiology")}
                  </span>
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  aria-label={t("diag.order.remove", {
                    name: testName(t, id, name),
                  })}
                  onClick={() => toggle(id)}
                >
                  {t("diag.order.removeShort")}
                </Button>
              </div>
            )
          })}
          {!picked.length && (
            <span className="text-sm text-muted-foreground">
              {t("diag.order.pickOne")}
            </span>
          )}
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-xs text-muted-foreground">
            {t("diag.order.howSoon")}
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {[false, true].map((u) => (
              <button
                key={String(u)}
                type="button"
                disabled={priority && !u}
                aria-pressed={urgent === u}
                onClick={() => setUrgent(u)}
                className={cn(
                  "flex flex-col gap-0.5 rounded-xl border p-3 text-left",
                  urgent === u
                    ? u
                      ? "border-destructive bg-destructive/5"
                      : "border-primary bg-brand-50 dark:bg-primary/15"
                    : "hover:bg-muted"
                )}
              >
                <span className="text-sm font-semibold">
                  {t(u ? "diag.urgent" : "diag.routine")}
                </span>
                <span className="text-xs text-muted-foreground">
                  {t(u ? "diag.order.urgentHint" : "diag.order.routineHint")}
                </span>
              </button>
            ))}
          </div>
        </fieldset>

        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          {t("diag.order.note")}
          <Textarea
            rows={2}
            maxLength={500}
            value={note}
            placeholder={t("diag.order.notePlaceholder")}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>

        {error && <ErrorNote>{error}</ErrorNote>}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={pending || !picked.length}
            onClick={() => void send()}
          >
            {picked.length
              ? t("diag.order.send", { what: sendLabel })
              : t("diag.order.sendEmpty")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
