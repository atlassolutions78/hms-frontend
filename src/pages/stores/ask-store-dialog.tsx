import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote, Field } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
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
import { api, errorText } from "@/lib/hms-api"
import {
  DEPARTMENTS,
  STORES,
  type RequestFrom,
  type StoreId,
} from "@/lib/stores"
import { cn } from "@/lib/utils"
import { useWards } from "@/pages/care/care"
import { useSupplies } from "@/pages/pharmacy/pharmacy"
import { useMyRequestFrom } from "@/pages/stores/stores"
import { unitLabel } from "@/lib/departments"

/** "Request supplies": a ward or any department asks one of the stores for
 *  gloves, bleach, paper and the like. The request goes to that store's
 *  manager. Medicines are not asked for here; they come from the pharmacy. */
export function AskStoreDialog({
  wardId,
  onClose,
}: {
  wardId?: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const wards = useWards()
  const [store, setStore] = useState<StoreId>("consumables")
  const supplies = useSupplies(store)
  const usual = useMyRequestFrom()
  const [from, setFrom] = useState<RequestFrom | "">(
    wardId ? `ward:${wardId}` : usual
  )
  const fromOptions = [
    ...(wards.data ?? []).map((w) => ({
      value: `ward:${w.id}`,
      label: unitLabel(w.name),
    })),
    ...DEPARTMENTS.map((d) => ({
      value: `dept:${d}`,
      label: t(`stores.dept.${d}`),
    })),
  ]
  const [asked, setAsked] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function send() {
    setPending(true)
    setError("")
    try {
      await api("supply-requests", {
        store,
        ward: from.startsWith("ward:") ? from.slice(5) : undefined,
        department: from.startsWith("dept:") ? from.slice(5) : undefined,
        items: Object.entries(asked).map(([supplyId, n]) => ({
          supplyId,
          asked: n,
        })),
      })
      void queryClient.invalidateQueries({ queryKey: ["supply-requests"] })
      toast.success(
        t("stores.ask.sent", {
          store: t(`stores.name.${store}`),
          from: fromOptions.find((o) => o.value === from)?.label,
        })
      )
      onClose()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("pharm.ask.title")}</DialogTitle>
          <DialogDescription>{t("stores.ask.hint")}</DialogDescription>
        </DialogHeader>
        <div
          role="group"
          aria-label={t("stores.ask.which")}
          className="grid grid-cols-3 gap-0.5 rounded-full bg-muted p-1 ring-1 ring-border"
        >
          {STORES.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={store === option}
              onClick={() => {
                setStore(option)
                setAsked({})
                setError("")
              }}
              className={cn(
                "h-8 rounded-full px-2 text-[13px] font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none",
                store === option
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-background/60"
              )}
            >
              {t(`stores.short.${option}`)}
            </button>
          ))}
        </div>
        <Field label={t("stores.ask.from")}>
          <OptionSelect
            className="border-input bg-card"
            value={from}
            onChange={(v) => setFrom(v as RequestFrom)}
            placeholder={t("pharm.receive.pick")}
            options={fromOptions}
          />
        </Field>
        <div className="flex flex-col">
          {(supplies.data ?? []).map((s) => (
            <label
              key={s.id}
              className="flex items-center gap-3 border-t py-2 text-sm"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{s.name}</span>
                <span className="text-xs text-muted-foreground">
                  {t(`pharm.supplyUnit.${s.unit}`)}
                </span>
              </span>
              <Input
                type="number"
                min={0}
                placeholder="0"
                aria-label={t("pharm.ask.howMany", { name: s.name })}
                value={asked[s.id] ?? ""}
                onChange={(e) =>
                  setAsked((a) => ({ ...a, [s.id]: e.target.value }))
                }
                className="w-24 border-input bg-card text-right"
              />
            </label>
          ))}
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button disabled={pending} onClick={() => void send()}>
            {t("pharm.ask.send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
