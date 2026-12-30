import { useContext, useState } from "react"
import { useNavigate, useParams } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { BackButton } from "@/components/back-button"
import { ErrorNote } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
import { ProgressBar } from "@/components/progress-bar"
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
import { AuthContext } from "@/lib/auth"
import { api, errorText, patientNumber } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { rankLabel } from "@/lib/roster"
import {
  fieldShown,
  flagOf,
  isCritical,
  labTest,
  missingFields,
  rangeOf,
  type LabTest,
  type ResultField,
  type Results,
} from "@/lib/tests"
import { cn } from "@/lib/utils"
import {
  choiceName,
  clock,
  fieldName,
  rangeText,
  shortName,
  testName,
  useLabOrder,
  type TestOrder,
} from "./diagnostics"
import { unitLabel } from "@/lib/departments"

/** /laboratory/:id: enter one order's results, check them, or read them. */
export function ResultsPage() {
  const { id = "" } = useParams()
  const { t } = useTranslation()
  usePageTitle(t("diag.lab.title"))
  const order = useLabOrder(id)
  if (order.error) return <ErrorNote>{errorText(order.error)}</ErrorNote>
  if (!order.data) return <ProgressBar />
  return (
    <ResultsForm
      key={`${order.data.id}:${order.data.status}`}
      order={order.data}
    />
  )
}

type Values = Results

const isBad = (
  field: ResultField,
  value: string | undefined,
  woman: boolean
) => {
  const flag = flagOf(field, value, woman)
  return flag === "low" || flag === "high" || flag === "abnormal"
}

/** A test with several numbers goes in a table; one answer gets a card. */
const isTable = (test: LabTest) =>
  test.fields.filter((f) => !f.choices && !f.text && !f.when).length > 1

function ResultsForm({ order: o }: { order: TestOrder }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const auth = useContext(AuthContext)
  const me = auth?.user?.name
  const mode =
    o.status === "collected"
      ? "enter"
      : o.status === "entered"
        ? "check"
        : "view"
  const readOnly = mode !== "enter"
  const [values, setValues] = useState<Values>(() => {
    const start: Values = {}
    for (const id of o.tests) start[id] = { ...(o.results?.[id] ?? {}) }
    return start
  })
  const [comment, setComment] = useState(o.comment ?? "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [sendingBack, setSendingBack] = useState(false)

  const tests = o.tests.map(labTest).filter((x): x is LabTest => Boolean(x))
  const tables = tests.filter(isTable)
  const cards = tests.filter((x) => !isTable(x))

  const set = (test: string, field: string, value: string) =>
    setValues((v) => ({ ...v, [test]: { ...v[test], [field]: value } }))

  // What will be flagged to the doctor.
  const out: string[] = []
  const urgent: string[] = []
  for (const test of tests) {
    const v = values[test.id] ?? {}
    for (const f of test.fields) {
      if (!fieldShown(f, v)) continue
      const label =
        test.fields.length === 1 || f.id === "result"
          ? testName(t, test.id)
          : fieldName(t, test.id, f.id, f.label)
      if (!f.when && isBad(f, v[f.id], o.woman)) out.push(label)
      if (isCritical(f, v[f.id])) urgent.push(label)
    }
  }

  async function save(send: boolean) {
    setError("")
    if (send) {
      const missing = missingFields(o.tests, values)
      if (missing.length) {
        setError(t("diag.results.missing", { count: missing.length }))
        return
      }
    }
    setBusy(true)
    try {
      await api(`lab/orders/${o.id}/results`, {
        results: values,
        comment,
        send,
      })
      void queryClient.invalidateQueries({ queryKey: ["worklist"] })
      void queryClient.invalidateQueries({ queryKey: ["orders"] })
      if (send) {
        toast.success(t("diag.results.toast.sent", { name: o.patientName }))
        navigate("/laboratory")
      } else toast.success(t("diag.results.toast.saved"))
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  async function check(action: "confirm" | "back", reason?: string) {
    setError("")
    setBusy(true)
    try {
      await api(`lab/orders/${o.id}/check`, { action, reason })
      void queryClient.invalidateQueries({ queryKey: ["worklist"] })
      void queryClient.invalidateQueries({ queryKey: ["orders"] })
      void queryClient.invalidateQueries({ queryKey: ["alerts"] })
      void queryClient.invalidateQueries({ queryKey: ["notifications"] })
      toast.success(
        action === "confirm"
          ? t("diag.results.toast.checked", { doctor: o.orderedByName })
          : t("diag.results.toast.back", { name: o.enteredBy })
      )
      navigate("/laboratory")
    } catch (cause) {
      setError(errorText(cause))
      setSendingBack(false)
    } finally {
      setBusy(false)
    }
  }

  const sameChecker = mode === "check" && o.enteredBy === me

  return (
    <div className="flex flex-col gap-5">
      <BackButton to="/laboratory">{t("diag.lab.heading")}</BackButton>

      <section className="flex flex-wrap items-center gap-6 rounded-[20px] bg-brand-700 px-6 py-5 text-brand-canvas">
        <div className="flex flex-[1_1_260px] flex-col gap-0.5">
          <span className="text-xl font-semibold">
            {[rankLabel(o.rank), o.patientName].filter(Boolean).join(" ")}
          </span>
          <span className="text-[13px] text-brand-canvas/80">
            {[
              patientNumber(o.patientNumber),
              [
                o.sex && t(o.woman ? "diag.sex.woman" : "diag.sex.man"),
                o.age !== undefined && t("diag.years", { count: o.age }),
              ]
                .filter(Boolean)
                .join(", "),
              o.wardName
                ? t("diag.wardBed", { ward: unitLabel(o.wardName), bed: o.bed })
                : [t("diag.opd"), o.ticket].filter(Boolean).join(" "),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        <dl className="grid grid-cols-[repeat(3,minmax(0,auto))] gap-x-7 gap-y-1 text-[13px]">
          <dt className="text-brand-canvas/70">{t("diag.results.sample")}</dt>
          <dt className="text-brand-canvas/70">{t("diag.results.taken")}</dt>
          <dt className="text-brand-canvas/70">{t("diag.results.askedBy")}</dt>
          <dd className="font-semibold text-brand-gold">{o.sampleNo}</dd>
          <dd>
            {t("diag.results.takenBy", {
              time: clock(o.collectedAt),
              name: shortName(o.collectedBy),
            })}
          </dd>
          <dd>{o.orderedByName}</dd>
        </dl>
      </section>

      {o.note && (
        <div className="rounded-2xl border bg-card px-4.5 py-3.5 text-[13px]">
          <span className="text-muted-foreground">
            {t("diag.results.note")}{" "}
          </span>
          {o.note}
        </div>
      )}

      {mode === "enter" && o.sentBack && (
        <Banner
          strong={t("diag.results.sentBack", {
            name: o.sentBack.by,
            time: clock(o.sentBack.at),
          })}
        >
          {o.sentBack.reason}
        </Banner>
      )}
      {mode === "check" && (
        <Banner
          strong={t("diag.results.enteredBy", {
            name: o.enteredBy,
            time: clock(o.enteredAt),
          })}
        >
          {t("diag.results.checkHint")}
        </Banner>
      )}
      {mode === "view" && (
        <Banner
          strong={t("diag.results.checkedBy", {
            name: o.checkedBy,
            time: clock(o.checkedAt),
          })}
        >
          {t("diag.results.sentTo", {
            doctor: o.orderedByName,
            entered: o.enteredBy,
          })}
        </Banner>
      )}

      {tables.map((test) => (
        <TableCard
          key={test.id}
          test={test}
          values={values[test.id] ?? {}}
          woman={o.woman}
          readOnly={readOnly}
          onChange={(field, value) => set(test.id, field, value)}
        />
      ))}

      {cards.length > 0 && (
        <div className="flex flex-wrap gap-5">
          {cards.map((test) => (
            <AnswerCard
              key={test.id}
              test={test}
              values={values[test.id] ?? {}}
              woman={o.woman}
              readOnly={readOnly}
              onChange={(field, value) => set(test.id, field, value)}
            />
          ))}
        </div>
      )}

      <section className="flex flex-col gap-2.5 rounded-[20px] border bg-card p-5">
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          {t("diag.results.comment")}
          <Textarea
            rows={2}
            value={comment}
            readOnly={readOnly}
            onChange={(e) => setComment(e.target.value)}
            className={cn(
              "text-sm text-foreground",
              readOnly ? "bg-muted/50" : "border-input bg-card"
            )}
          />
        </label>
        <div
          className={cn(
            "rounded-xl px-3.5 py-2.5 text-[13px]",
            out.length
              ? "bg-destructive/10 text-[#7f1d1d]"
              : "bg-muted text-brand-800"
          )}
        >
          {out.length ? (
            <>
              <span className="font-semibold">
                {t("diag.results.outCount", { count: out.length })}
              </span>{" "}
              {t("diag.results.redForDoctor")}{" "}
              {urgent.length > 0 &&
                t("diag.results.urgentList", {
                  list: urgent.join(", "),
                  count: urgent.length,
                })}
            </>
          ) : (
            t("diag.results.nothingFlagged")
          )}
        </div>
      </section>

      {error && <ErrorNote>{error}</ErrorNote>}
      {sameChecker && (
        <p className="text-right text-xs text-muted-foreground">
          {t("diag.results.secondPerson")}
        </p>
      )}

      {mode !== "view" && (
        <div className="flex flex-wrap justify-end gap-2.5">
          {mode === "enter" ? (
            <>
              <Button
                size="lg"
                variant="outline"
                className="rounded-full"
                disabled={busy}
                onClick={() => void save(false)}
              >
                {t("diag.results.save")}
              </Button>
              <Button
                size="lg"
                className="rounded-full"
                disabled={busy}
                onClick={() => void save(true)}
              >
                {t("diag.results.send")}
              </Button>
            </>
          ) : (
            <>
              <Button
                size="lg"
                variant="outline"
                className="rounded-full"
                disabled={busy}
                onClick={() => setSendingBack(true)}
              >
                {t("diag.results.back")}
              </Button>
              <Button
                size="lg"
                className="rounded-full"
                disabled={busy || sameChecker}
                onClick={() => void check("confirm")}
              >
                {t("diag.results.confirm", { doctor: o.orderedByName })}
              </Button>
            </>
          )}
        </div>
      )}

      {sendingBack && (
        <SendBackDialog
          name={o.enteredBy ?? ""}
          busy={busy}
          onSend={(reason) => void check("back", reason)}
          onClose={() => setSendingBack(false)}
        />
      )}
    </div>
  )
}

function Banner({
  strong,
  children,
}: {
  strong: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#e6dcb8] bg-[#fbf8ee] px-4.5 py-3.5 text-[13px]">
      <span className="font-semibold">{strong}</span>
      <span className="text-muted-foreground">{children}</span>
    </div>
  )
}

function FlagChip({
  field,
  value,
  woman,
}: {
  field: ResultField
  value?: string
  woman: boolean
}) {
  const { t } = useTranslation()
  const flag = flagOf(field, value, woman)
  if (!flag) return null
  const bad = flag !== "normal"
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        bad ? "bg-destructive/10 text-destructive" : "bg-muted text-brand-800"
      )}
    >
      {t(`diag.flag.${flag === "normal" ? "inRange" : flag}`)}
    </span>
  )
}

const inputLook = (readOnly: boolean, bad: boolean) =>
  cn(
    "h-10 rounded-[10px] text-sm",
    readOnly ? "bg-muted/50" : "border-input bg-card",
    bad && "font-semibold text-destructive"
  )

type CardProps = {
  test: LabTest
  values: Record<string, string>
  woman: boolean
  readOnly: boolean
  onChange: (field: string, value: string) => void
}

function TableCard({ test, values, woman, readOnly, onChange }: CardProps) {
  const { t } = useTranslation()
  const hasWomen = test.fields.some((f) => f.loWoman !== undefined)
  return (
    <section className="flex flex-col gap-2.5 rounded-[20px] border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="font-semibold">{testName(t, test.id)}</h3>
        <span className="text-xs text-muted-foreground">
          {t(
            hasWomen
              ? woman
                ? "diag.results.rangesWomen"
                : "diag.results.rangesMen"
              : "diag.results.rangesAdults"
          )}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-[13px]">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="p-2 font-medium">{t("diag.results.col.test")}</th>
              <th className="w-40 p-2 font-medium">
                {t("diag.results.col.result")}
              </th>
              <th className="p-2 font-medium">{t("diag.results.col.unit")}</th>
              <th className="p-2 font-medium">
                {t("diag.results.col.normal")}
              </th>
              <th className="p-2 font-medium">
                <span className="sr-only">{t("diag.results.col.flag")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {test.fields
              .filter((f) => fieldShown(f, values))
              .map((f) => {
                const id = `v-${test.id}-${f.id}`
                const name = fieldName(t, test.id, f.id, f.label)
                return (
                  <tr key={f.id} className="border-t border-border/60">
                    <td className="px-2 py-2.5 font-medium">
                      <label htmlFor={id}>{name}</label>
                    </td>
                    <td className="px-2 py-1.5">
                      <FieldInput
                        id={id}
                        field={f}
                        value={values[f.id] ?? ""}
                        woman={woman}
                        readOnly={readOnly}
                        onChange={(v) => onChange(f.id, v)}
                        className="w-[130px]"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-muted-foreground">
                      {f.unit}
                    </td>
                    <td className="px-2 py-2.5 text-muted-foreground">
                      {rangeText(t, f, woman)}
                    </td>
                    <td className="px-2 py-2.5">
                      <FlagChip field={f} value={values[f.id]} woman={woman} />
                    </td>
                  </tr>
                )
              })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** A number, a pick from a list, or text. */
function FieldInput({
  id,
  field,
  value,
  woman,
  readOnly,
  onChange,
  className,
}: {
  id: string
  field: ResultField
  value: string
  woman: boolean
  readOnly: boolean
  onChange: (value: string) => void
  className?: string
}) {
  const { t } = useTranslation()
  if (field.choices)
    return (
      <OptionSelect
        value={value}
        onChange={onChange}
        disabled={readOnly}
        aria-label={field.label}
        placeholder={t("diag.results.pick")}
        options={field.choices.map((c) => ({
          value: c,
          label: choiceName(t, c),
        }))}
        className={cn(
          "h-10 w-full",
          !readOnly && "border-input bg-card",
          isBad(field, value, woman) && "font-semibold text-destructive",
          className
        )}
      />
    )
  return (
    <Input
      id={id}
      value={value}
      readOnly={readOnly}
      inputMode={field.text ? "text" : "decimal"}
      onChange={(e) => onChange(e.target.value)}
      className={cn(inputLook(readOnly, isBad(field, value, woman)), className)}
    />
  )
}

/** One test with one answer: positive or negative with what follows, or
 *  one number with its range. */
function AnswerCard({ test, values, woman, readOnly, onChange }: CardProps) {
  const { t } = useTranslation()
  const [head, ...rest] = test.fields
  const segmented = head.choices && head.choices.length <= 3
  return (
    <section className="flex flex-[1_1_340px] flex-col gap-3 rounded-[20px] border bg-card p-5">
      <h3 className="font-semibold">{testName(t, test.id)}</h3>

      {segmented ? (
        <div
          role="radiogroup"
          aria-label={testName(t, test.id)}
          className="grid gap-2"
          style={{
            gridTemplateColumns: `repeat(${head.choices!.length}, minmax(0, 1fr))`,
          }}
        >
          {head.choices!.map((c) => {
            const on = values[head.id] === c
            const bad = head.abnormal?.includes(c)
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={readOnly && !on}
                onClick={() => !readOnly && onChange(head.id, c)}
                className={cn(
                  "h-11 rounded-xl border text-sm",
                  on &&
                    bad &&
                    "border-destructive bg-destructive/10 font-semibold text-destructive",
                  on &&
                    !bad &&
                    "border-primary bg-primary font-semibold text-primary-foreground",
                  !on && "bg-card disabled:opacity-50"
                )}
              >
                {choiceName(t, c)}
              </button>
            )
          })}
        </div>
      ) : head.choices || test.fields.length > 1 ? (
        <div className="grid grid-cols-2 gap-2.5">
          {test.fields
            .filter((f) => !f.when && fieldShown(f, values))
            .map((f) => (
              <FieldBox
                key={f.id}
                test={test}
                field={f}
                values={values}
                woman={woman}
                readOnly={readOnly}
                onChange={onChange}
              />
            ))}
        </div>
      ) : (
        <SingleNumber
          test={test}
          field={head}
          value={values[head.id] ?? ""}
          woman={woman}
          readOnly={readOnly}
          onChange={(v) => onChange(head.id, v)}
        />
      )}

      {rest.some((f) => f.when && fieldShown(f, values)) && (
        <div className="grid grid-cols-2 gap-2.5">
          {rest
            .filter((f) => f.when && fieldShown(f, values))
            .map((f) => (
              <FieldBox
                key={f.id}
                test={test}
                field={f}
                values={values}
                woman={woman}
                readOnly={readOnly}
                onChange={onChange}
              />
            ))}
        </div>
      )}
    </section>
  )
}

function FieldBox({
  test,
  field,
  values,
  woman,
  readOnly,
  onChange,
}: {
  test: LabTest
  field: ResultField
  values: Record<string, string>
  woman: boolean
  readOnly: boolean
  onChange: (field: string, value: string) => void
}) {
  const { t } = useTranslation()
  const id = `v-${test.id}-${field.id}`
  return (
    <label
      htmlFor={id}
      className="flex flex-col gap-1.5 text-xs text-muted-foreground"
    >
      {fieldName(t, test.id, field.id, field.label)}
      <FieldInput
        id={id}
        field={field}
        value={values[field.id] ?? ""}
        woman={woman}
        readOnly={readOnly}
        onChange={(v) => onChange(field.id, v)}
        className="h-[42px] rounded-xl"
      />
    </label>
  )
}

function SingleNumber({
  test,
  field,
  value,
  woman,
  readOnly,
  onChange,
}: {
  test: LabTest
  field: ResultField
  value: string
  woman: boolean
  readOnly: boolean
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const id = `v-${test.id}-${field.id}`
  const { lo, hi } = rangeOf(field, woman)
  const flag = flagOf(field, value, woman)
  const bad = flag === "low" || flag === "high" || flag === "abnormal"
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label
        htmlFor={id}
        className="flex flex-col gap-1.5 text-xs text-muted-foreground"
      >
        {t("diag.results.resultIn", { unit: field.unit })}
        <Input
          id={id}
          value={value}
          readOnly={readOnly}
          inputMode="decimal"
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            inputLook(readOnly, bad),
            "h-[42px] w-[140px] rounded-xl"
          )}
        />
      </label>
      <div className="flex flex-col gap-0.5 pt-[18px]">
        {lo !== undefined && hi !== undefined && (
          <span className="text-xs text-muted-foreground">
            {t("diag.results.normal", { range: `${lo} – ${hi}` })}
          </span>
        )}
        {flag && (
          <span
            className={cn(
              "text-xs font-semibold",
              bad ? "text-destructive" : "text-brand-800"
            )}
          >
            {t(`diag.flag.${flag === "normal" ? "inRange" : flag}`)}
          </span>
        )}
      </div>
    </div>
  )
}

function SendBackDialog({
  name,
  busy,
  onSend,
  onClose,
}: {
  name: string
  busy: boolean
  onSend: (reason: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [reason, setReason] = useState("")
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (reason.trim()) onSend(reason.trim())
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("diag.results.backTitle")}</DialogTitle>
            <DialogDescription>
              {t("diag.results.backHint", { name })}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            autoFocus
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("diag.results.backPlaceholder")}
            aria-label={t("diag.results.backTitle")}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("diag.cancel")}
            </Button>
            <Button type="submit" disabled={busy || !reason.trim()}>
              {t("diag.results.backSend")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
