import { useQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { ErrorNote } from "@/components/field"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import type { Dashboard } from "./dashboard"
import { DoctorView } from "./doctor-dashboard"
import { HospitalView } from "./hospital-dashboard"

/** Home. A doctor sees their own day; everyone else sees the whole
 *  hospital today. The numbers come back every minute. */
export function DashboardPage() {
  const { t } = useTranslation()
  usePageTitle(t("nav.dashboard"))
  const query = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api<Dashboard>("dashboard"),
    refetchInterval: 60_000,
  })

  if (query.error) return <ErrorNote>{errorText(query.error)}</ErrorNote>
  if (!query.data)
    return (
      <p className="py-10 text-sm text-muted-foreground">{t("dash.loading")}</p>
    )
  return query.data.kind === "doctor" ? (
    <DoctorView data={query.data} />
  ) : (
    <HospitalView data={query.data} />
  )
}
