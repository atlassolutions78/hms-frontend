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
import { useWards } from "@/pages/care/care"
import { useSupplies } from "./pharmacy"

/** "Ask the store": a ward asks the pharmacy for gloves, syringes and the
 *  like. Medicines are not asked for here; they come from the ward chart. */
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
  const supplies = useSupplies()
  const [ward, setWard] = useState(wardId ?? "")
  const [asked, setAsked] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function send() {
    setPending(true)
    setError("")
    try {
      await api("supply-requests", {
        ward,
        items: Object.entries(asked).map(([supplyId, n]) => ({
          supplyId,
          asked: n,
        })),
      })
      void queryClient.invalidateQueries({ queryKey: ["supply-requests"] })
      toast.success(
        t("pharm.ask.sent", {
          ward: wards.data?.find((w) => w.id === ward)?.name,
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
          <DialogDescription>{t("pharm.ask.hint")}</DialogDescription>
        </DialogHeader>
        <Field label={t("care.admit.ward")}>
          <OptionSelect
            className="border-input bg-card"
            value={ward}
            onChange={setWard}
            placeholder={t("pharm.receive.pick")}
            options={(wards.data ?? []).map((w) => ({
              value: w.id,
              label: w.name,
            }))}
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
