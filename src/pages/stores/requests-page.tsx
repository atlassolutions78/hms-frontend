import { useState } from "react"
import { useTranslation } from "react-i18next"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { usePageTitle } from "@/lib/page-title"
import { cn } from "@/lib/utils"
import { whenText, type SupplyRequest } from "@/pages/pharmacy/pharmacy"
import { AskStoreDialog } from "./ask-store-dialog"
import { requestFrom, useMyRequests } from "./stores"

/** "Request supplies": anyone, in any department, asks a store for what
 *  their department uses, then follows what happened to it. */
export function RequestsPage() {
  const { t, i18n } = useTranslation()
  usePageTitle(t("nav.requestSupplies"))
  const requests = useMyRequests()
  const [asking, setAsking] = useState(false)
  const list = requests.data ?? []

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {t("stores.req.intro")}
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">
            {t("stores.req.heading")}
          </h2>
        </div>
        <Button onClick={() => setAsking(true)}>{t("stores.req.new")}</Button>
      </div>
      <section className="flex flex-col gap-3.5 rounded-[20px] border bg-card p-5">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-[17px] font-semibold">
            {t("stores.req.sentTitle")}
          </h3>
          <span className="text-xs text-muted-foreground">
            {t("stores.req.sentHint")}
          </span>
        </div>
        {requests.isPending && <ProgressBar />}
        {!requests.isPending && !list.length && (
          <p className="py-2 text-sm text-muted-foreground">
            {t("stores.req.none")}
          </p>
        )}
        {list.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] border-separate border-spacing-0 overflow-clip text-[13px]">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  {[
                    ["date", "w-[14%]"],
                    ["store", "w-[18%]"],
                    ["from", "w-[16%]"],
                    ["items", "w-[36%]"],
                    ["status", "w-[16%]"],
                  ].map(([key, width]) => (
                    <th
                      key={key}
                      scope="col"
                      className={cn(
                        "border-b bg-muted/30 px-3 py-2.5 font-medium",
                        width
                      )}
                    >
                      {t(`stores.req.col.${key}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="border-b px-3 py-2.5 text-muted-foreground">
                      {whenText(t, r.at, i18n.language)}
                    </td>
                    <td className="border-b px-3 py-2.5 font-semibold">
                      {t(`stores.name.${r.store}`)}
                    </td>
                    <td className="border-b px-3 py-2.5">
                      {requestFrom(t, r)}
                    </td>
                    <td className="border-b px-3 py-2.5">
                      {r.items
                        .map(
                          (i) =>
                            `${i.name} × ${
                              r.status === "issued" ? (i.given ?? 0) : i.asked
                            }`
                        )
                        .join(", ")}
                    </td>
                    <td className="border-b px-3 py-2.5">
                      <StatusChip request={r} />
                      {r.status === "declined" && r.reason && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {r.reason}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {asking && <AskStoreDialog onClose={() => setAsking(false)} />}
    </div>
  )
}

/** Pending stays neutral, issued is olive, declined is red. */
function StatusChip({ request: r }: { request: SupplyRequest }) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
        r.status === "issued"
          ? "bg-primary text-primary-foreground"
          : r.status === "declined"
            ? "bg-destructive/10 text-destructive"
            : "bg-muted text-foreground"
      )}
    >
      {t(`stores.req.status.${r.status}`)}
    </span>
  )
}
