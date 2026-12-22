import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"

import type { QueueEntry } from "./queue"

export function InvestigationQueues({
  entries,
  busy,
  confirm,
  resume,
}: {
  entries: QueueEntry[]
  busy: boolean
  confirm?: (entry: QueueEntry) => void
  resume?: (entry: QueueEntry) => void
}) {
  const { t } = useTranslation()
  const paused = entries.filter((e) => e.status === "investigations")
  const groups = [
    {
      key: "ready",
      rows: paused.filter((e) => e.investigationStage === "ready"),
    },
    {
      key: "waiting",
      rows: paused.filter((e) => e.investigationStage !== "ready"),
    },
    { key: "after", rows: resume ? [] : entries.filter((e) => e.checkout) },
  ]
  return (
    <>
      {groups.map(
        ({ key, rows }) =>
          rows.length > 0 && (
            <details
              key={key}
              open={key !== "after"}
              className="rounded-2xl border bg-card p-4 shadow-sm"
            >
              <summary className="cursor-pointer font-semibold">
                {t("flow." + key)} · {rows.length}
              </summary>
              {rows.map((e) => (
                <div
                  key={e.id}
                  className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3 text-sm"
                >
                  <span className="rounded-lg bg-muted px-2 py-1 font-mono font-semibold">
                    {e.ticket}
                  </span>
                  <div className="min-w-32 flex-1">
                    <p className="font-medium">
                      {e.patientName}{" "}
                      {e.priority === "urgent" && (
                        <span className="text-destructive">
                          {t("queue.urgent")}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[
                        e.department,
                        e.doctorName,
                        ...(e.pendingServices ?? []).map((k) =>
                          t(
                            k === "lab"
                              ? "diag.order.kind.lab"
                              : "diag.radiology"
                          )
                        ),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <span className="text-sm font-medium text-primary">
                    {t(
                      "flow." +
                        (e.checkout ??
                          (e.returnedAt
                            ? "returned"
                            : key === "ready"
                              ? "returnPending"
                              : e.investigationStage))
                    )}
                  </span>
                  {key === "ready" && confirm && !e.returnedAt && (
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => confirm(e)}
                    >
                      {t("flow.confirm")}
                    </Button>
                  )}
                  {key === "ready" && resume && (
                    <Button
                      size="sm"
                      disabled={busy || !e.returnedAt}
                      onClick={() => resume(e)}
                    >
                      {t("flow.resume")}
                    </Button>
                  )}
                </div>
              ))}
            </details>
          )
      )}
    </>
  )
}
