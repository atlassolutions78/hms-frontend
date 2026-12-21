import { useContext, useEffect, type ReactNode } from "react"
import { useLocation } from "react-router"
import { ShieldAlert } from "lucide-react"
import { useTranslation } from "react-i18next"
import { AuthContext, hasRole, type Role } from "@/lib/auth"
import { api } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"

/** Shows the page only to the roles that open it; a word on why to anyone
 *  else who reaches its URL. */
export function RequireRole({
  roles,
  children,
}: {
  roles?: readonly Role[]
  children: ReactNode
}) {
  const auth = useContext(AuthContext)
  if (hasRole(auth, roles)) return children
  return <NoAccess />
}

function NoAccess() {
  const { t } = useTranslation()
  // No page title: the previous page's mustn't linger in the top bar.
  usePageTitle("")
  // The audit trail notes who reached a page their role doesn't open.
  const { pathname } = useLocation()
  useEffect(() => {
    void api("audit/refused", { page: pathname }).catch(() => undefined)
  }, [pathname])
  return (
    <div className="container mx-auto flex flex-col items-center gap-2 px-4 py-24 text-center">
      <ShieldAlert className="h-10 w-10 text-muted-foreground/50" />
      <p className="font-semibold">{t("app.noAccess.title")}</p>
      <p className="max-w-md text-sm text-muted-foreground">
        {t("app.noAccess.body")}
      </p>
    </div>
  )
}
