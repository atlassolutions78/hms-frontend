import { useState, type FormEvent } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Minus, Plus } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { BackButton } from "@/components/back-button"
import { ErrorNote, Field, PageHeader } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { cn } from "@/lib/utils"
import { WARD_KINDS, useWards, type Ward } from "./care"
import { unitLabel } from "@/lib/departments"

const NEW = "new"

/** CDF with thousands commas: 18000 → "18,000". */
function cdf(n: number) {
  return n.toLocaleString("en-US")
}

/** /ipd/wards/setup: the administrator adds wards and changes their beds,
 *  price and nurse in charge. */
export function WardSetupPage() {
  const { t } = useTranslation()
  usePageTitle(t("wards.setUp"))
  const wards = useWards()
  const [selected, setSelected] = useState<string>()

  if (wards.error) return <ErrorNote>{errorText(wards.error)}</ErrorNote>
  if (!wards.data) return <ProgressBar />
  const list = wards.data
  const current =
    selected === NEW
      ? undefined
      : (list.find((w) => w.id === selected) ?? list[0])
  const totalBeds = list.reduce((sum, w) => sum + w.beds, 0)

  return (
    <div className="flex flex-col gap-6">
      <BackButton to="/ipd/wards">{t("wards.title")}</BackButton>
      <PageHeader
        title={t("wards.setUp")}
        description={t("wards.setUpHint")}
        actions={
          <Button onClick={() => setSelected(NEW)}>
            <Plus />
            {t("wards.add")}
          </Button>
        }
      />

      <div className="flex flex-wrap items-start gap-5">
        <Card className="min-w-0 flex-[999_1_30rem] gap-3 p-5">
          <h3 className="font-semibold">
            {t("wards.allWards", { count: list.length, beds: totalBeds })}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-2 py-2 font-medium">
                    {t("wards.col.ward")}
                  </th>
                  <th className="px-2 py-2 font-medium">
                    {t("wards.col.for")}
                  </th>
                  <th className="px-2 py-2 font-medium">
                    {t("wards.col.beds")}
                  </th>
                  <th className="px-2 py-2 font-medium">
                    {t("wards.col.price")}
                  </th>
                  <th className="px-2 py-2 font-medium">
                    {t("wards.col.nurse")}
                  </th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((w) => (
                  <tr
                    key={w.id}
                    className={cn(
                      "border-t",
                      current?.id === w.id && "bg-muted/50"
                    )}
                  >
                    <td className="px-2 py-3">
                      <div className="font-medium">{unitLabel(w.name)}</div>
                      <div className="text-xs text-muted-foreground">
                        {w.open ? unitLabel(w.where) : t("wards.notTaking")}
                      </div>
                    </td>
                    <td className="px-2 py-3">{t(`wards.kind.${w.kind}`)}</td>
                    <td className="px-2 py-3">
                      <div className="tabular-nums">{w.beds}</div>
                      <div className="text-xs text-muted-foreground">
                        {t("wards.inUse", { count: w.taken.length })}
                      </div>
                    </td>
                    <td className="px-2 py-3 tabular-nums">
                      CDF {cdf(w.price)}
                    </td>
                    <td className="px-2 py-3">{w.nurse}</td>
                    <td className="px-2 py-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        aria-pressed={current?.id === w.id}
                        onClick={() => setSelected(w.id)}
                      >
                        {t("wards.edit")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("wards.priceHint")}
          </p>
        </Card>

        <WardForm
          key={current?.id ?? NEW}
          ward={current}
          onSaved={(w) => setSelected(w.id)}
          onCancel={() => setSelected(undefined)}
        />
      </div>
    </div>
  )
}

function WardForm({
  ward,
  onSaved,
  onCancel,
}: {
  ward?: Ward
  onSaved: (ward: Ward) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const nurses = useQuery({
    queryKey: ["nurses"],
    queryFn: () => api<string[]>("nurses"),
  })
  const [name, setName] = useState(ward?.name ?? "")
  const [where, setWhere] = useState(ward?.where ?? "")
  const [kind, setKind] = useState(ward?.kind ?? "adults")
  const [beds, setBeds] = useState(ward?.beds ?? 10)
  const [price, setPrice] = useState(ward ? String(ward.price) : "")
  const [nurse, setNurse] = useState(ward?.nurse ?? "")
  const [open, setOpen] = useState(ward?.open ?? true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const highest = Math.max(0, ...(ward?.taken ?? []))
  const lowest = Math.max(1, highest)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return setError(t("wards.error.name"))
    if (!/^\d+$/.test(price.replace(/,/g, "")))
      return setError(t("wards.error.price"))
    if (!nurse) return setError(t("wards.error.nurse"))
    setPending(true)
    setError("")
    try {
      const saved = await api<Ward>(ward ? `wards/${ward.id}` : "wards", {
        name,
        where,
        kind,
        beds,
        price: Number(price.replace(/,/g, "")),
        nurse,
        open,
      })
      void queryClient.invalidateQueries({ queryKey: ["wards"] })
      toast.success(
        t(ward ? "wards.toast.saved" : "wards.toast.added", {
          name: saved.name,
        })
      )
      onSaved(saved)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Card className="flex-[1_1_20rem] gap-0 p-5 lg:max-w-md">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <h3 className="text-lg font-semibold">
          {ward
            ? t("wards.editTitle", { name: ward.name })
            : t("wards.newTitle")}
        </h3>
        <Field label={t("wards.name")} required>
          <Input
            value={name}
            maxLength={60}
            placeholder={t("wards.namePlaceholder")}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label={t("wards.where")}>
          <Input
            value={where}
            maxLength={80}
            placeholder={t("wards.wherePlaceholder")}
            onChange={(e) => setWhere(e.target.value)}
          />
        </Field>
        <Field label={t("wards.forWho")}>
          <div
            className="flex flex-wrap gap-1.5"
            role="radiogroup"
            aria-label={t("wards.forWho")}
          >
            {WARD_KINDS.map((k) => (
              <Button
                key={k}
                type="button"
                size="sm"
                role="radio"
                aria-checked={kind === k}
                variant={kind === k ? "default" : "outline"}
                onClick={() => setKind(k)}
              >
                {t(`wards.kind.${k}`)}
              </Button>
            ))}
          </div>
        </Field>
        <Field label={t("wards.bedCount")}>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t("wards.fewer")}
              disabled={beds <= lowest}
              onClick={() => setBeds((n) => Math.max(lowest, n - 1))}
            >
              <Minus />
            </Button>
            <span className="min-w-10 text-center text-xl font-semibold tabular-nums">
              {beds}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t("wards.more")}
              disabled={beds >= 200}
              onClick={() => setBeds((n) => Math.min(200, n + 1))}
            >
              <Plus />
            </Button>
            <span className="text-xs text-muted-foreground">
              {t("wards.numbered", { count: beds })}
            </span>
          </div>
          {highest > 0 && beds <= highest && (
            <p className="text-xs font-semibold text-destructive">
              {t("wards.bedInUse", { n: highest })}
            </p>
          )}
        </Field>
        <Field label={t("wards.price")} required>
          <Input
            inputMode="numeric"
            value={price}
            maxLength={9}
            onChange={(e) => setPrice(e.target.value.replace(/[^\d,]/g, ""))}
          />
        </Field>
        <Field label={t("wards.nurse")} required>
          <OptionSelect
            value={nurse}
            onChange={setNurse}
            placeholder={t("wards.pickNurse")}
            options={(nurses.data ?? []).map((n) => ({ value: n, label: n }))}
          />
        </Field>
        <label className="flex items-center gap-2.5 text-sm">
          <Checkbox
            checked={open}
            onCheckedChange={(v) => setOpen(Boolean(v))}
          />
          {t("wards.taking")}
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex gap-2">
          <Button type="submit" className="flex-1" disabled={pending}>
            {ward ? t("wards.save") : t("wards.add")}
          </Button>
          <Button type="button" variant="outline" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
        </div>
      </form>
    </Card>
  )
}
