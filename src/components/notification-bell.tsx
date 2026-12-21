import { Bell } from "lucide-react"
import { useContext } from "react"
import { useNavigate } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { AuthContext } from "@/lib/auth"
import { api } from "@/lib/hms-api"
import { clock, testName } from "@/pages/diagnostics/diagnostics"

type Notice = {
  id: string
  kind: "lab" | "imaging"
  tests: string[]
  names: string[]
  patientName: string
  urgent: boolean
  critical: boolean
  at?: string
  link: string
}

/** The bell in the top bar: a doctor's urgent and very abnormal results,
 *  until they open them. */
export function NotificationBell() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const auth = useContext(AuthContext)
  const notices = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api<Notice[]>("notifications"),
    refetchInterval: 30_000,
    enabled: auth?.user?.role === "doctor",
  })
  const list = notices.data ?? []
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="relative size-10 rounded-full"
            aria-label={
              list.length
                ? t("app.notifications.titleCount", { count: list.length })
                : t("app.notifications.title")
            }
          />
        }
      >
        <Bell className="size-5" />
        {list.length > 0 && (
          <span className="absolute top-1.5 right-1.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white">
            {list.length}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-80 rounded-lg"
        align="end"
        sideOffset={8}
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("app.notifications.title")}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {!list.length && (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            {t("app.notifications.empty")}
          </p>
        )}
        {list.map((n) => (
          <DropdownMenuItem
            key={n.id}
            onClick={() => navigate(n.link)}
            className="flex flex-col items-start gap-0.5 py-2"
          >
            <span className="flex w-full items-center gap-2">
              <span className="size-2 shrink-0 rounded-full bg-destructive" />
              <span className="text-sm font-semibold">
                {t(
                  n.critical
                    ? n.kind === "lab"
                      ? "diag.notice.critical"
                      : "diag.notice.finding"
                    : "diag.notice.urgent"
                )}
              </span>
              <span className="ml-auto text-xs text-muted-foreground">
                {clock(n.at)}
              </span>
            </span>
            <span className="pl-4 text-xs text-muted-foreground">
              {n.patientName} ·{" "}
              {n.tests.map((id, i) => testName(t, id, n.names[i])).join(", ")}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
