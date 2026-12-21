import { useState } from "react"
import { useNavigate, useSearchParams } from "react-router"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Eye, EyeOff, Lock, Mail, RefreshCw } from "lucide-react"
import { useTranslation } from "react-i18next"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { ApiError, errorText, USE_MOCK_API } from "@/lib/hms-api"
import { fromBackendRole } from "@/lib/auth"
import { MOCK_STAFF } from "@/lib/mock-api"
import { SESSION_KEY, signIn } from "@/lib/session"

// Messages are i18n keys; FormMessage translates them.
const loginFormSchema = z.object({
  email: z.string().trim().min(1, "auth.emailRequired"),
  password: z.string().min(8, "auth.passwordTooShort"),
})

export function LoginForm({
  className,
  ...props
}: React.ComponentProps<"form">) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const [errorMessage, setErrorMessage] = useState<string>()
  const [showPassword, setShowPassword] = useState(false)

  const form = useForm({
    resolver: zodResolver(loginFormSchema),
    defaultValues: { email: "", password: "" },
  })

  const loginMutation = useMutation({
    mutationFn: (values: z.infer<typeof loginFormSchema>) =>
      signIn(values.email, values.password),
    onSuccess: (staff) => {
      // Nothing fetched for another account carries over to this one.
      queryClient.clear()
      queryClient.setQueryData(SESSION_KEY, staff)
      navigate(searchParams.get("redirect") ?? "/dashboard", { replace: true })
    },
    onError: (error) => {
      setErrorMessage(
        error instanceof ApiError && error.status === 401
          ? t(refusalKey(error.message))
          : errorText(error)
      )
    },
  })

  function onSubmit(values: z.infer<typeof loginFormSchema>) {
    setErrorMessage(undefined)
    loginMutation.mutate(values)
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className={cn("flex flex-col gap-6", className)}
        {...props}
      >
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-bold text-primary">
            {t("auth.welcome")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("auth.intro")}</p>
        </div>
        <div className="grid gap-5">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("auth.email")}</FormLabel>
                <FormControl>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      type="email"
                      autoComplete="username"
                      placeholder={t("auth.emailPlaceholder")}
                      className="h-11 pl-9"
                      {...field}
                      required
                    />
                  </div>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("auth.password")}</FormLabel>
                <FormControl>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder={t("auth.passwordPlaceholder")}
                      className="h-11 px-9"
                      {...field}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label={
                        showPassword
                          ? t("auth.hidePassword")
                          : t("auth.showPassword")
                      }
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <Button
            type="submit"
            disabled={loginMutation.isPending}
            className="h-11 w-full cursor-pointer bg-primary text-primary-foreground hover:bg-brand-700"
          >
            {loginMutation.isPending ? (
              <RefreshCw className="mr-2 size-4 animate-spin" />
            ) : (
              <Lock className="mr-2 size-4" />
            )}
            {t("auth.signIn")}
          </Button>
          {errorMessage && (
            <p className="text-xs text-destructive">{errorMessage}</p>
          )}
        </div>
        {USE_MOCK_API && (
          <div className="flex flex-col gap-3 border-t pt-5">
            <div>
              <p className="text-sm font-medium">{t("auth.demo.title")}</p>
              <p className="text-xs text-muted-foreground">
                {t("auth.demo.hint")}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {MOCK_STAFF.map((staff) => (
                <Button
                  key={staff.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loginMutation.isPending}
                  onClick={() => {
                    setErrorMessage(undefined)
                    // The fake backend takes any password of 8+ characters.
                    loginMutation.mutate({
                      email: staff.email,
                      password: "demo-password",
                    })
                  }}
                >
                  {t(
                    staff.label ??
                      `role.${fromBackendRole(staff.role) ?? "none"}`
                  )}
                </Button>
              ))}
            </div>
          </div>
        )}
      </form>
    </Form>
  )
}

/** Why the fake backend refused a sign-in, as a text key: the account's
 *  state when it says so, else the usual wrong email or password. */
function refusalKey(message: string) {
  if (message.startsWith("This account is switched off"))
    return "auth.accountOff"
  if (message.startsWith("Choose your password first"))
    return "auth.accountInvited"
  if (message.startsWith("This account is now locked"))
    return "auth.accountLockedNow"
  if (message.startsWith("This account is locked")) return "auth.accountLocked"
  return "auth.invalidCredentials"
}
