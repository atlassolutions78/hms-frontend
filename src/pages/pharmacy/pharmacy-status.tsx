import { useState } from "react"
import { Plus, X } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { api, errorText } from "@/lib/hms-api"
import { cn } from "@/lib/utils"
import { clock, shortName } from "@/pages/diagnostics/diagnostics"
import { MedicineEntry, type PickedMedicine } from "./medicine-picker"
import { howText, unitCount, type Rx, type RxLine } from "./pharmacy"

/** The status chip: waiting, ready, given or sent, not collected. */
export function rxStatusText(
  t: ReturnType<typeof useTranslation>["t"],
  rx: Rx
) {
  switch (rx.status) {
    case "waiting":
      return t("pharm.status.waiting")
    case "ready":
      return t(
        rx.source === "ward" ? "pharm.status.readyWard" : "pharm.status.ready"
      )
    case "given":
      return rx.source === "ward"
        ? t("pharm.status.sent", { time: clock(rx.givenAt) })
        : t("pharm.status.given", {
            time: clock(rx.givenAt),
            name: shortName(rx.givenBy),
          })
    default:
      return t("pharm.status.returned")
  }
}

/** What happened to one line, for the doctor. */
function lineResult(
  t: ReturnType<typeof useTranslation>["t"],
  rx: Rx,
  l: RxLine
) {
  if (rx.status === "waiting") {
    if (!l.medicineId || l.onHand === 0)
      return { text: t("pharm.result.notInStock"), red: true }
    return { text: unitCount(t, l.form, l.qty), red: false }
  }
  switch (l.outcome) {
    case "give":
      return {
        text: t("pharm.result.given", { count: l.given ?? 0 }),
        red: false,
      }
    case "part":
      return {
        text: t("pharm.result.part", { count: l.given ?? 0, of: l.qty }),
        red: true,
      }
    case "swap":
      return {
        text: t("pharm.result.swap", { name: l.swapName, count: l.given ?? 0 }),
        red: false,
      }
    default:
      return { text: t("pharm.result.notInStock"), red: true }
  }
}

/**
 * What the pharmacy did with a prescription, on the doctor's page. While it
 * is still waiting, the doctor can take a line off or add one.
 */
export function PharmacyStatus({
  rx,
  canChange,
  title,
}: {
  rx: Rx
  canChange: boolean
  title?: string
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const editable = canChange && rx.status === "waiting"
  const ward = rx.source === "ward"

  async function change(body: { remove?: string; add?: PickedMedicine }) {
    try {
      await api(`prescriptions/${rx.id}`, body, "PATCH")
      for (const key of ["visit", "stay", "prescriptions"])
        void queryClient.invalidateQueries({ queryKey: [key] })
      setAdding(false)
    } catch (cause) {
      toast.error(errorText(cause))
      throw cause
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm font-semibold">
          {title ?? t("pharm.status.title")}
        </span>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-semibold",
            rx.status === "ready"
              ? "bg-brand-gold/20 text-brand-800"
              : rx.status === "returned"
                ? "bg-destructive/10 text-destructive"
                : "bg-muted text-brand-800"
          )}
        >
          {rxStatusText(t, rx)}
        </span>
      </div>
      <div className="flex flex-col">
        {rx.lines.map((l) => {
          const result = lineResult(t, rx, l)
          return (
            <div
              key={l.id}
              className="flex flex-wrap items-center gap-3 border-t py-2.5 text-[13px]"
            >
              <span className="min-w-0 flex-[1_1_12rem] font-medium">
                {l.medicine}
              </span>
              <span className="text-muted-foreground">
                {howText(t, l, ward)}
              </span>
              <span
                className={cn(
                  "w-36 text-right",
                  result.red && "font-semibold text-destructive"
                )}
              >
                {result.text}
              </span>
              {editable && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("pharm.pick.remove", { name: l.medicine })}
                  onClick={() => void change({ remove: l.id }).catch(() => {})}
                >
                  <X />
                </Button>
              )}
            </div>
          )
        })}
      </div>
      {editable &&
        (adding ? (
          <MedicineEntry
            ward={ward}
            onCancel={() => setAdding(false)}
            onAdd={(row) => change({ add: row })}
          />
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => setAdding(true)}
          >
            <Plus />
            {t("care.visit.addMedicine")}
          </Button>
        ))}
      <span className="text-xs text-muted-foreground">
        {t(editable ? "pharm.status.canChange" : "pharm.status.locked")}
      </span>
    </div>
  )
}
