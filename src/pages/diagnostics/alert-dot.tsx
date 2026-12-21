import { useContext } from "react"
import { useTranslation } from "react-i18next"
import { AuthContext } from "@/lib/auth"
import { useAlerts } from "./diagnostics"

/** A red dot by a patient's name while an urgent or very abnormal result
 *  waits for their doctor to open it. */
export function AlertDot({ patientId }: { patientId: string }) {
  const { t } = useTranslation()
  const auth = useContext(AuthContext)
  const role = auth?.user?.role
  const alerts = useAlerts(
    role === "doctor" || role === "nurse" || role === "admin"
  )
  if (!alerts.data?.includes(patientId)) return null
  return (
    <span
      role="img"
      aria-label={t("diag.alertDot")}
      title={t("diag.alertDot")}
      className="ml-1.5 inline-block size-2 shrink-0 rounded-full bg-destructive align-middle"
    />
  )
}
