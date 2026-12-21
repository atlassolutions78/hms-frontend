import { useState, type FormEvent } from "react"
import { Link, useParams } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { CheckCircle2, Eye, EyeOff } from "lucide-react"
import { useTranslation } from "react-i18next"
import { AuthShell } from "@/components/auth-shell"
import { ErrorNote, Field } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api, errorText } from "@/lib/hms-api"

type LinkInfo = {
  valid: boolean
  name?: string
  email?: string
  minPassword: number
}

/** /set-password/:token: a new user, or one who forgot, chooses their own
 *  password with the one-time link an administrator gave them. */
export default function SetPasswordPage() {
  const { token = "" } = useParams()
  const { t } = useTranslation()
  const info = useQuery({
    queryKey: ["password-link", token],
    queryFn: () => api<LinkInfo>(`password-links/${encodeURIComponent(token)}`),
    retry: false,
  })
  const [password, setPassword] = useState("")
  const [again, setAgain] = useState("")
  const [show, setShow] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState(false)

  const min = info.data?.minPassword ?? 12
  const short = password.length > 0 && password.length < min
  const differ = again.length > 0 && again !== password

  async function save(e: FormEvent) {
    e.preventDefault()
    setPending(true)
    setError("")
    try {
      await api(`password-links/${encodeURIComponent(token)}`, { password })
      setDone(true)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthShell>
      <div className="flex w-full max-w-sm flex-col gap-6">
        {info.isPending && <ProgressBar />}
        {info.error && <ErrorNote>{errorText(info.error)}</ErrorNote>}
        {info.data && !info.data.valid && (
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold">
              {t("setPassword.expiredTitle")}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t("setPassword.expired")}
            </p>
            <Button
              variant="outline"
              className="mt-2 self-start rounded-full"
              nativeButton={false}
              render={<Link to="/login" />}
            >
              {t("setPassword.toSignIn")}
            </Button>
          </div>
        )}
        {info.data?.valid && done && (
          <div className="flex flex-col gap-3">
            <CheckCircle2 className="size-10 text-primary" aria-hidden />
            <h1 className="text-2xl font-semibold">
              {t("setPassword.doneTitle")}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t("setPassword.done", { email: info.data.email })}
            </p>
            <Button
              className="mt-2 self-start rounded-full"
              nativeButton={false}
              render={<Link to="/login" />}
            >
              {t("setPassword.toSignIn")}
            </Button>
          </div>
        )}
        {info.data?.valid && !done && (
          <form onSubmit={save} className="flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h1 className="text-2xl font-semibold">
                {t("setPassword.hello", {
                  name: info.data.name?.split(" ")[0],
                })}
              </h1>
              <p className="text-sm text-muted-foreground">
                {t("setPassword.intro", { email: info.data.email })}
              </p>
            </div>
            <Field label={t("setPassword.new")}>
              <div className="relative">
                <Input
                  type={show ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-10"
                />
                <button
                  type="button"
                  aria-label={t(show ? "setPassword.hide" : "setPassword.show")}
                  onClick={() => setShow(!show)}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground"
                >
                  {show ? (
                    <EyeOff className="size-4" />
                  ) : (
                    <Eye className="size-4" />
                  )}
                </button>
              </div>
              <span
                className={
                  short
                    ? "text-xs font-normal text-destructive"
                    : "text-xs font-normal text-muted-foreground"
                }
              >
                {t("setPassword.atLeast", { count: min })}
              </span>
            </Field>
            <Field label={t("setPassword.again")}>
              <Input
                type={show ? "text" : "password"}
                autoComplete="new-password"
                value={again}
                onChange={(e) => setAgain(e.target.value)}
              />
              {differ && (
                <span className="text-xs font-normal text-destructive">
                  {t("setPassword.differ")}
                </span>
              )}
            </Field>
            <p className="text-xs text-muted-foreground">
              {t("setPassword.yours")}
            </p>
            {error && <ErrorNote>{error}</ErrorNote>}
            <Button
              type="submit"
              className="rounded-full"
              disabled={pending || password.length < min || password !== again}
            >
              {t("setPassword.save")}
            </Button>
          </form>
        )}
      </div>
    </AuthShell>
  )
}
