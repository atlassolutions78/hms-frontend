import { useEffect, type ReactNode } from "react"
import { toast } from "sonner"
import { useLocation, useNavigate } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { AlertCircle, RefreshCw } from "lucide-react"
import { useTranslation } from "react-i18next"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { AuthContext, fromBackendRole, type AuthContextProps } from "@/lib/auth"
import { api, errorText } from "@/lib/hms-api"
import {
  SESSION_KEY,
  actAs,
  signOut,
  stopActing,
  useSession,
  type Staff,
} from "@/lib/session"
import { useSettings } from "@/lib/settings"

/** Renders its children once someone is signed in. Everyone else goes to
 *  the sign-in page, and comes back where they were going after. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const session = useSession()

  useEffect(() => {
    if (session.data === null) {
      const redirect = location.pathname + location.search
      navigate(`/login?redirect=${encodeURIComponent(redirect)}`, {
        replace: true,
      })
    }
  }, [session.data, navigate, location])

  // Shared computers: sign out after the idle time set in the rules. The
  // waiting-room TV stays on.
  const settings = useSettings(!!session.data)
  const tv = location.pathname === "/queue/display"
  const idle = session.data && !tv ? (settings.data?.idleMinutes ?? 0) : 0
  useEffect(() => {
    if (!idle) return
    let timer = 0
    const expire = async () => {
      await signOut().catch(() => undefined)
      queryClient.clear()
      queryClient.setQueryData(SESSION_KEY, null)
      toast(t("auth.idleSignedOut", { count: idle }))
    }
    const reset = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(expire, idle * 60_000)
    }
    const events = ["pointerdown", "keydown", "wheel", "touchstart"]
    for (const e of events) window.addEventListener(e, reset, { passive: true })
    reset()
    return () => {
      window.clearTimeout(timer)
      for (const e of events) window.removeEventListener(e, reset)
    }
  }, [idle, queryClient, t])

  if (session.isPending) return <ProgressBar />
  if (session.error)
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
        <AlertCircle className="size-10 text-destructive" />
        <div className="flex max-w-sm flex-col gap-1">
          <p className="font-semibold">{t("app.apiDown.title")}</p>
          <p className="text-sm text-muted-foreground">
            {errorText(session.error)}
          </p>
        </div>
        <Button variant="outline" onClick={() => void session.refetch()}>
          <RefreshCw className="mr-2 size-4" />
          {t("common.retry")}
        </Button>
      </div>
    )
  if (!session.data) return null

  const staff = session.data
  async function logout() {
    await signOut()
    // Nothing fetched for this account carries over to the next one.
    queryClient.clear()
    queryClient.setQueryData(SESSION_KEY, null)
    navigate("/login")
  }

  // Becoming someone else, or yourself again: nothing loaded for the
  // previous person is kept, and their page may not be allowed, so the
  // dashboard opens.
  async function switchTo(change: () => Promise<unknown>) {
    await change()
    queryClient.clear()
    await queryClient.fetchQuery({
      queryKey: SESSION_KEY,
      queryFn: () => api<Staff>("session"),
    })
    navigate("/dashboard")
  }

  const auth: AuthContextProps = {
    user: {
      id: staff.id,
      name: staff.name,
      email: staff.email,
      role: fromBackendRole(staff.role),
      doctorId: staff.doctorId,
      stores: staff.stores,
      equipment: staff.equipment,
      worksIn: staff.worksIn,
      label: staff.label,
    },
    logout,
    actingAs: {
      realUser: staff.realUser,
      allowed: !!staff.canActAs,
      start: (userId) => switchTo(() => actAs(userId)),
      stop: () => switchTo(stopActing),
    },
  }
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
}
