import { useContext } from "react"
import { Navigate } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { ErrorNote } from "@/components/field"
import { AuthContext } from "@/lib/auth"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import type { Dashboard } from "./dashboard"
import { DoctorView } from "./doctor-dashboard"
import { HospitalView } from "./hospital-dashboard"

/** Home. A doctor sees their own day; everyone else sees the whole
 *  hospital today. The numbers come back every minute. */
export function DashboardPage() {
  const auth = useContext(AuthContext)
  // A store manager's home is their store, not the hospital's day.
  if (auth?.user.role === "storekeeper")
    return (
      <Navigate
        to={auth.user.stores?.length ? "/stores" : "/equipment"}
        replace
      />
    )
  return <HospitalDay />
}

function HospitalDay() {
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
