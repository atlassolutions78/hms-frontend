import { Printer } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { patientNumber } from "@/lib/hms-api"
import { rankLabel } from "@/lib/roster"
import { code39, tubesFor } from "@/lib/tests"
import { clock, testName, type TestOrder } from "./diagnostics"

/** The bars as SVG rectangles, 1 unit a narrow element. */
function barcodeSvg(text: string, height: number) {
  const widths = code39(text)
  const total = widths.reduce((a, b) => a + b, 0)
  let x = 0
  const rects = widths
    .map((w, i) => {
      const rect =
        i % 2 === 0
          ? `<rect x="${x}" y="0" width="${w}" height="${height}"/>`
          : ""
      x += w
      return rect
    })
    .join("")
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${height}" preserveAspectRatio="none" width="100%" height="${height}" fill="#1e241c" role="img" aria-label="${text}">${rects}</svg>`
}

function useLabels(order: TestOrder) {
  const { t } = useTranslation()
  const who = [rankLabel(order.rank), order.patientName]
    .filter(Boolean)
    .join(" ")
  const taken = order.collectedAt ?? order.orderedAt
  const day = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Africa/Kigali",
  }).format(new Date(taken))
  return tubesFor(order.tests).map(({ tube, tests }) => ({
    tube,
    lines: [
      `${who} · ${patientNumber(order.patientNumber)}`,
      `${t(`diag.tube.${tube}`)} · ${day} ${clock(taken)}`,
      tests.map((id) => testName(t, id)).join(", "),
    ],
  }))
}

/** After "Sample taken": the labels to stick on the tubes. */
export function LabelDialog({
  order,
  onClose,
}: {
  order: TestOrder
  onClose: () => void
}) {
  const { t } = useTranslation()
  const labels = useLabels(order)
  const sample = order.sampleNo ?? ""

  function print() {
    const win = window.open("", "_blank", "width=420,height=600")
    if (!win) return
    const body = labels
      .map(
        (l) =>
          `<div class="label"><div class="no">${sample}</div>${l.lines
            .map((line) => `<div>${escapeHtml(line)}</div>`)
            .join("")}<div class="bars">${barcodeSvg(sample, 34)}</div></div>`
      )
      .join("")
    win.document
      .write(`<!doctype html><html><head><title>${sample}</title><style>
      @page { size: 60mm 30mm; margin: 2mm }
      body { margin: 0; font: 11px/1.4 ui-monospace, Menlo, monospace; color: #1e241c }
      .label { width: 56mm; padding: 1mm 0; page-break-after: always }
      .no { font-weight: 700; font-size: 14px }
      .bars { margin-top: 1mm }
    </style></head><body>${body}<script>window.onload=()=>{window.print()}</script></body></html>`)
    win.document.close()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("diag.label.title", { sample })}</DialogTitle>
          <DialogDescription>{t("diag.label.hint")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {labels.map((l) => (
            <div
              key={l.tube}
              className="w-[290px] max-w-full rounded-md border border-foreground bg-white px-3 py-2.5 font-mono text-xs leading-normal"
            >
              <div className="text-[15px] font-bold">{sample}</div>
              {l.lines.map((line) => (
                <div key={line}>{line}</div>
              ))}
              <div
                className="mt-1.5"
                dangerouslySetInnerHTML={{ __html: barcodeSvg(sample, 26) }}
              />
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {t("diag.label.count", { count: labels.length })}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("diag.label.done")}
          </Button>
          <Button onClick={print}>
            <Printer />
            {t("diag.label.print", { count: labels.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
}
