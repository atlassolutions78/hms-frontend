import { useContext, useState, type ReactNode } from "react"
import { Link, useParams } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronLeft } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AuthContext } from "@/lib/auth"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { cn } from "@/lib/utils"
import { LinkDialog, SwitchOffDialog, UnlockDialog } from "./account-dialogs"
import { RoleExtras, type Draft } from "./user-form"
import {
  BACKEND_ROLES,
  DEFAULT_WORKS_IN,
  WORKS_IN,
  actionText,
  extrasText,
  freeTill,
  initials,
  refreshAdmin,
  roleText,
  sendLink,
  shortDay,
  shownName,
  useUser,
  useUsers,
  whenText,
  type Link as PasswordLink,
  type UserDetail,
} from "./admin"

/** /admin/users/:id: one person's account, how they sign in, what they did. */
export function UserPage() {
  const { id = "" } = useParams()
  const { t, i18n } = useTranslation()
  const user = useUser(id)
  usePageTitle(t("nav.admin.users"))
  const u = user.data

  if (user.error) return <ErrorNote>{errorText(user.error)}</ErrorNote>
  if (!u) return <ProgressBar />

  return (
    <div className="flex flex-col gap-5">
      <Link
        to="/admin/users"
        className="inline-flex items-center gap-1.5 self-start text-[13px] text-brand-700 hover:underline dark:text-brand-gold"
      >
        <ChevronLeft className="size-3.5" aria-hidden />
        {t("admin.allUsers")}
      </Link>

      <section className="flex flex-wrap items-center gap-4 rounded-[22px] bg-brand-700 px-6 py-5 text-brand-canvas">
        <span className="flex size-14 items-center justify-center rounded-full bg-brand-gold text-xl font-semibold text-brand-900">
          {initials(u.name)}
        </span>
        <div className="flex flex-[1_1_260px] flex-col gap-0.5">
          <span className="text-[22px] font-semibold">{shownName(t, u)}</span>
          <span className="text-[13px] text-brand-canvas/85">
            {[u.email, u.phone].filter(Boolean).join(" · ")}
          </span>
        </div>
        <div className="flex flex-wrap gap-6 text-[13px]">
          <Strip label={t("admin.field.role")} value={roleText(t, u.role)} />
          <Strip
            label={t("admin.field.worksIn")}
            value={t(`admin.place.${u.worksIn}`)}
          />
          <Strip
            label={t("admin.col.account")}
            value={
              u.lockedAt && u.status === "active"
                ? t("admin.status.locked")
                : u.status === "active"
                  ? t("admin.activeSince", {
                      day: shortDay(u.createdAt, i18n.language),
                    })
                  : t(`admin.status.${u.status}`)
            }
            gold
          />
        </div>
      </section>

      {u.status === "off" && u.off && (
        <div className="rounded-2xl border bg-card px-4 py-3 text-[13px]">
          {t("admin.offBanner", {
            reason: t(`admin.off.reason.${u.off.reason}`),
            by: u.off.by,
            when: whenText(t, i18n.language, u.off.at),
          })}
          {u.off.note && (
            <span className="text-muted-foreground"> · {u.off.note}</span>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-5">
          <Details user={u} />
          <SigningIn user={u} />
          <AccountActions user={u} />
        </div>
        <section className="flex min-w-0 flex-[1_1_380px] flex-col gap-1 rounded-[20px] border bg-card p-5">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="font-semibold">{t("admin.activity")}</h3>
            <Link
              to={`/admin/audit?user=${u.id}&period=month`}
              className="text-[13px] text-brand-700 hover:underline dark:text-brand-gold"
            >
              {t("admin.allInAudit")}
            </Link>
          </div>
          {!u.activity.length && (
            <p className="text-sm text-muted-foreground">
              {t("admin.noActivity")}
            </p>
          )}
          {u.activity.map((l) => (
            <div
              key={l.id}
              className="grid grid-cols-[100px_1fr] gap-2.5 border-t py-2.5 text-[13px]"
            >
              <span className="whitespace-nowrap text-muted-foreground tabular-nums">
                {whenText(t, i18n.language, l.at)}
              </span>
              <span>
                {l.refused && (
                  <span className="mr-2 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
                    {t("audit.refused")}
                  </span>
                )}
                <span>{actionText(t, l)}</span>
                <span className="block text-xs text-muted-foreground">
                  {[l.record, l.from].filter(Boolean).join(" · ")}
                </span>
              </span>
            </div>
          ))}
        </section>
      </div>
    </div>
  )
}

function Strip({
  label,
  value,
  gold,
}: {
  label: string
  value: string
  gold?: boolean
}) {
  return (
    <div>
      <div className="text-xs text-brand-canvas/70">{label}</div>
      <div className={cn("font-medium", gold && "text-brand-gold")}>
        {value}
      </div>
    </div>
  )
}

function Details({ user: u }: { user: UserDetail }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const auth = useContext(AuthContext)
  const users = useUsers()
  const me = auth?.user.id === u.id
  const start = (): Draft => ({
    name: u.name,
    email: u.email,
    phone: u.phone ?? "",
    role: u.role,
    worksIn: u.worksIn,
    extras: u.extras,
    doctorId: u.doctorId ? String(u.doctorId) : "",
  })
  const [draft, setDraft] = useState<Draft>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const set = (patch: Partial<Draft>) =>
    setDraft((d) => (d ? { ...d, ...patch } : d))

  async function save() {
    if (!draft) return
    setPending(true)
    setError("")
    try {
      await api(
        `admin/users/${u.id}`,
        { ...draft, doctorId: draft.doctorId || null },
        "PATCH"
      )
      refreshAdmin(queryClient)
      toast.success(t("admin.saved"))
      setDraft(undefined)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  // The roster doctors still free, plus this person's own.
  const doctors = [
    ...(u.doctorId && u.doctorName
      ? [
          {
            id: u.doctorId,
            name: u.doctorName.replace(/^.*Dr\. /, ""),
            rank: "",
          },
        ]
      : []),
    ...(users.data?.doctors ?? []),
  ]
  const extra = extrasText(t, u)
  const rows: { label: string; value: string; sub?: string }[] = [
    {
      label: t("admin.field.name"),
      value: u.name,
      sub:
        u.role === "doctor"
          ? t("admin.shownAs", { name: shownName(t, u) })
          : undefined,
    },
    {
      label: t("admin.field.email"),
      value: u.email,
      sub: t("admin.signsInWith"),
    },
    { label: t("admin.field.phone"), value: u.phone ?? "—" },
    {
      label: t("admin.field.role"),
      value: roleText(t, u.role),
      sub: t(`admin.roleSub.${u.role}`),
    },
    { label: t("admin.field.worksIn"), value: t(`admin.place.${u.worksIn}`) },
  ]
  if (u.role === "doctor")
    rows.push({
      label: t("admin.field.roster"),
      value: u.doctorName ?? t("admin.form.notOnRoster"),
      sub: u.doctorName ? t("admin.rosterSub") : undefined,
    })
  if (extra && u.role !== "doctor")
    rows.push({ label: t("admin.field.extras"), value: extra })

  return (
    <section className="flex flex-col gap-3.5 rounded-[20px] border bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold">{t("admin.details")}</h3>
        {draft ? (
          <span className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => setDraft(undefined)}
            >
              {t("admin.cancel")}
            </Button>
            <Button
              size="sm"
              className="rounded-full"
              disabled={pending}
              onClick={save}
            >
              {t("admin.saveChanges")}
            </Button>
          </span>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="rounded-full"
            onClick={() => setDraft(start())}
          >
            {t("admin.edit")}
          </Button>
        )}
      </div>

      {!draft &&
        rows.map((r) => (
          <div
            key={r.label}
            className="grid grid-cols-[150px_1fr] items-center gap-3 border-t pt-2.5 text-sm"
          >
            <span className="text-[13px] text-muted-foreground">{r.label}</span>
            <span>
              {r.value}
              {r.sub && (
                <span className="block text-xs text-muted-foreground">
                  {r.sub}
                </span>
              )}
            </span>
          </div>
        ))}

      {draft && (
        <div className="flex flex-col gap-3">
          <EditRow label={t("admin.field.name")}>
            <Input
              value={draft.name}
              onChange={(e) => set({ name: e.target.value })}
            />
          </EditRow>
          <EditRow label={t("admin.field.email")}>
            <Input
              type="email"
              value={draft.email}
              onChange={(e) => set({ email: e.target.value })}
            />
          </EditRow>
          <EditRow label={t("admin.field.phone")}>
            <Input
              type="tel"
              value={draft.phone}
              onChange={(e) => set({ phone: e.target.value })}
            />
          </EditRow>
          <EditRow label={t("admin.field.role")}>
            <OptionSelect
              aria-label={t("admin.field.role")}
              value={draft.role}
              disabled={me}
              onChange={(role) =>
                set({
                  role,
                  worksIn: DEFAULT_WORKS_IN[role],
                  extras: [],
                  doctorId: "",
                })
              }
              options={BACKEND_ROLES.map((r) => ({
                value: r,
                label: roleText(t, r),
              }))}
            />
          </EditRow>
          <EditRow label={t("admin.field.worksIn")}>
            <OptionSelect
              aria-label={t("admin.field.worksIn")}
              value={draft.worksIn}
              onChange={(worksIn) => set({ worksIn })}
              options={WORKS_IN.map((w) => ({
                value: w,
                label: t(`admin.place.${w}`),
              }))}
            />
          </EditRow>
          <RoleExtras
            draft={draft}
            set={set}
            doctors={doctors}
            nextTill={u.till ?? freeTill(users.data?.users ?? [])}
          />
          <p className="text-xs text-muted-foreground">
            {t(me ? "admin.ownRole" : "admin.roleNote")}
          </p>
          {error && <ErrorNote>{error}</ErrorNote>}
        </div>
      )}
    </section>
  )
}

function EditRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid items-center gap-1.5 text-sm sm:grid-cols-[150px_1fr] sm:gap-3">
      <span className="text-[13px] text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

function SigningIn({ user: u }: { user: UserDetail }) {
  const { t, i18n } = useTranslation()
  return (
    <section className="flex flex-col gap-3 rounded-[20px] border bg-card p-5">
      <h3 className="font-semibold">{t("admin.signingIn")}</h3>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
        <Tile
          label={t("admin.lastSignedIn")}
          value={
            u.lastSignIn
              ? whenText(t, i18n.language, u.lastSignIn.at)
              : t("admin.never")
          }
        />
        <Tile
          label={t("admin.passwordChosen")}
          value={
            u.passwordSetAt
              ? shortDay(u.passwordSetAt, i18n.language)
              : u.linkUntil
                ? t("admin.notYet")
                : "—"
          }
        />
        <Tile
          label={t("admin.wrongPasswords")}
          value={t("admin.inARow", { count: u.wrongTries })}
          urgent={!!u.lockedAt}
        />
      </div>
      {u.status === "invited" && u.linkUntil && (
        <p className="text-[13px] text-muted-foreground">
          {u.linkUntil < new Date().toISOString()
            ? t("admin.linkEnded")
            : t("admin.linkEnds", {
                when: whenText(t, i18n.language, u.linkUntil),
              })}
        </p>
      )}
      <span className="text-[13px] text-muted-foreground">
        {u.sessions.length
          ? t("admin.signedInNowOn")
          : t("admin.notSignedInNow")}
      </span>
      {u.sessions.map((s) => (
        <div
          key={s.id}
          className="flex items-center justify-between gap-2.5 rounded-2xl border px-3 py-2.5 text-[13px]"
        >
          <span className="font-medium">{s.device}</span>
          <span className="text-xs whitespace-nowrap text-muted-foreground">
            {t("admin.since", { when: whenText(t, i18n.language, s.since) })}
          </span>
        </div>
      ))}
    </section>
  )
}

function Tile({
  label,
  value,
  urgent,
}: {
  label: string
  value: string
  urgent?: boolean
}) {
  return (
    <div className="rounded-2xl bg-muted/60 p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div
        className={cn(
          "font-semibold",
          urgent && "text-red-700 dark:text-red-300"
        )}
      >
        {value}
      </div>
    </div>
  )
}

function AccountActions({ user: u }: { user: UserDetail }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const auth = useContext(AuthContext)
  const me = auth?.user.id === u.id
  const [dialog, setDialog] = useState<"unlock" | "off">()
  const [link, setLink] = useState<PasswordLink>()
  const [pending, setPending] = useState(false)
  const pronoun = (key: string) => t(key, { name: u.name.split(" ")[0] })

  async function run(path: string, done: string) {
    setPending(true)
    try {
      await api(`admin/users/${u.id}/${path}`, {})
      refreshAdmin(queryClient)
      toast.success(t(done, { name: u.name }))
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setPending(false)
    }
  }
  async function newLink() {
    setPending(true)
    try {
      const r = await sendLink(u)
      refreshAdmin(queryClient)
      setLink(r.link)
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  const actions: {
    title: string
    sub: string
    button: string
    onClick: () => void
    primary?: boolean
  }[] = []
  if (u.lockedAt && u.status === "active")
    actions.push({
      title: t("admin.act.unlock"),
      sub: t("admin.act.unlockSub", { count: u.wrongTries }),
      button: t("admin.unlock.action"),
      onClick: () => setDialog("unlock"),
      primary: true,
    })
  if (u.status !== "off")
    actions.push({
      title: t("admin.act.link"),
      sub: pronoun(
        u.status === "invited"
          ? "admin.act.linkSubInvited"
          : "admin.act.linkSub"
      ),
      button: t("admin.act.linkButton"),
      onClick: () => void newLink(),
      primary: u.status === "invited",
    })
  if (u.status === "active")
    actions.push({
      title: t("admin.act.signOut"),
      sub: u.sessions.length
        ? t(me ? "admin.act.signOutSubMe" : "admin.act.signOutSub", {
            count: u.sessions.length,
          })
        : t("admin.act.signOutNone"),
      button: t("admin.act.signOutButton"),
      onClick: () => void run("sign-out", "admin.act.signedOut"),
    })
  if (u.status === "off")
    actions.push({
      title: t("admin.act.on"),
      sub: t("admin.act.onSub"),
      button: t("admin.act.onButton"),
      onClick: () => void run("on", "admin.act.onDone"),
      primary: true,
    })
  else if (!me)
    actions.push({
      title: t("admin.act.off"),
      sub: pronoun("admin.act.offSub"),
      button: t("admin.act.offButton"),
      onClick: () => setDialog("off"),
    })

  return (
    <section className="flex flex-col gap-2.5 rounded-[20px] border bg-card p-5">
      <h3 className="font-semibold">{t("admin.col.account")}</h3>
      {actions.map((a) => (
        <div
          key={a.title}
          className="flex flex-wrap items-center justify-between gap-3 border-t pt-2.5"
        >
          <span className="flex-[1_1_240px]">
            <span className="block text-sm font-medium">{a.title}</span>
            <span className="block text-xs text-muted-foreground">{a.sub}</span>
          </span>
          <Button
            variant={a.primary ? "default" : "outline"}
            size="sm"
            className="rounded-full"
            disabled={
              pending ||
              (a.button === t("admin.act.signOutButton") && !u.sessions.length)
            }
            onClick={a.onClick}
          >
            {a.button}
          </Button>
        </div>
      ))}
      {dialog === "unlock" && (
        <UnlockDialog user={u} onClose={() => setDialog(undefined)} />
      )}
      {dialog === "off" && (
        <SwitchOffDialog user={u} onClose={() => setDialog(undefined)} />
      )}
      {link && (
        <LinkDialog user={u} link={link} onClose={() => setLink(undefined)} />
      )}
    </section>
  )
}
