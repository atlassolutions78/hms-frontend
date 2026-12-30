import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import { ErrorNote } from "@/components/field"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { useTodayQueue, type QueueEntry } from "@/pages/queue/queue"
import { useWait } from "@/pages/queue/queue-lane"
import { minutesSince } from "@/pages/queue/queue"
import { TRIAGE } from "@/pages/intake/departments"
import { needsTriage } from "./triage"
import { VitalsDialog } from "./vitals-dialog"

export function TriagePage() {
  const { t } = useTranslation()
  usePageTitle(t("nav.triage"))
  const queue = useTodayQueue(5000)
  const client = useQueryClient()
  const wait = useWait()
  const [current, setCurrent] = useState<QueueEntry>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const rows = queue.data?.filter(needsTriage) ?? []
  async function begin(entry: QueueEntry) {
    setBusy(true)
    setError("")
    try {
      setCurrent(await api<QueueEntry>(`queue/${entry.id}/begin-triage`, {}))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
      void client.invalidateQueries({ queryKey: ["queue"] })
    }
  }
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">
          {t("nav.triage")} · {rows.length}
        </h1>
        <p className="text-sm text-muted-foreground">{t("triage.hint")}</p>
      </header>
      {(error || queue.error) && (
        <ErrorNote>{error || errorText(queue.error)}</ErrorNote>
      )}
      <section className="divide-y rounded-2xl border bg-card shadow-sm">
        {rows.map((entry) => (
          <article
            key={entry.id}
            className="flex flex-wrap items-center gap-4 p-4"
          >
            <span className="rounded-lg bg-muted px-3 py-2 font-mono font-semibold">
              {entry.ticket}
            </span>
            <div className="min-w-40 flex-1">
              <h2 className="font-semibold">{entry.patientName}</h2>
              <p className="text-sm text-muted-foreground">
                {entry.department === TRIAGE
                  ? t("triage.walkIn")
                  : t("triage.booked", { department: entry.department })}{" "}
                · {wait(minutesSince(entry.arrivedAt))}
              </p>
              {entry.priority === "urgent" && (
                <p className="text-sm font-medium text-destructive">
                  {t("queue.urgent")} · {entry.urgentReason}
                </p>
              )}
            </div>
            <span className="text-sm text-muted-foreground">
              {t(entry.triageStarted ? "triage.active" : "triage.wait")}
            </span>
            <Button disabled={busy} onClick={() => void begin(entry)}>
              {t(entry.triageStarted ? "triage.resume" : "triage.start")}
            </Button>
          </article>
        ))}
        {!rows.length && !queue.error && (
          <p className="p-8 text-center text-muted-foreground">
            {t(queue.isPending ? "queue.loading" : "triage.empty")}
          </p>
        )}
      </section>
      {current && (
        <VitalsDialog
          triage
          entry={current}
          onClose={() => {
            // Completing triage first makes this a no-op on the server.
            void api(`queue/${current.id}/cancel-triage`, {})
              .catch(() => undefined)
              .finally(() => client.invalidateQueries({ queryKey: ["queue"] }))
            setCurrent(undefined)
          }}
        />
      )}
    </div>
  )
}
