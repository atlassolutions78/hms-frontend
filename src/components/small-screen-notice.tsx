import { useContext } from "react"
import { useTranslation } from "react-i18next"
import { LogOut, MonitorSmartphone } from "lucide-react"
import { LanguageSwitcher } from "@/components/language-switcher"
import { Button } from "@/components/ui/button"
import { AuthContext } from "@/lib/auth"

/** What a phone shows once signed in: HMS is made for a computer or a
 *  tablet — its tables, forms and reports need the room. Signing in, and
 *  setting or resetting a password from an emailed link, still work on a
 *  phone (those pages are outside the app shell). */
export function SmallScreenNotice() {
  const { t } = useTranslation()
  const auth = useContext(AuthContext)
  return (
    <div className="relative flex min-h-svh flex-col items-center justify-center gap-6 bg-background px-6 py-10 text-center">
      <div className="absolute top-4 right-4">
        <LanguageSwitcher />
      </div>
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
        <MonitorSmartphone className="h-8 w-8" />
      </span>
      <div className="flex max-w-sm flex-col gap-2">
        <h1 className="text-xl font-semibold">{t("app.smallScreen.title")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("app.smallScreen.body")}
        </p>
      </div>
      {auth && (
        <Button variant="outline" onClick={auth.logout}>
          <LogOut className="mr-2 h-4 w-4" />
          {t("app.logOut")}
        </Button>
      )}
    </div>
  )
}
