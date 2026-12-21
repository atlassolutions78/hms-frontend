import { useState } from "react"
import { Link, useSearchParams } from "react-router"
import { Info, Plus, Search } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { cn } from "@/lib/utils"
import { longDay } from "@/pages/billing/bill-text"
import { LinkDialog, UnlockDialog } from "./account-dialogs"
import { AddUserDialog } from "./user-form"
import {
  BACKEND_ROLES,
  extrasText,
  initials,
  roleText,
  sendLink,
  shownName,
  timeOf,
  useUsers,
  whenText,
  type Link as PasswordLink,
  type UserRow,
} from "./admin"

const TABS = ["active", "invited", "off"] as const
type Tab = (typeof TABS)[number]

/** /admin/users: everyone who can sign in, and who could once. */
export function UsersPage() {
  const { t, i18n } = useTranslation()
  usePageTitle(t("nav.admin.users"))
  const users = useUsers()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>("active")
  const [search, setSearch] = useState("")
  const [adding, setAdding] = useState(false)
  const [unlocking, setUnlocking] = useState<UserRow>()
  const [linkFor, setLinkFor] = useState<{
    user: UserRow
    link: PasswordLink
  }>()
  const role = params.get("role") ?? ""

  const needle = search.trim().toLowerCase()
  const every = users.data?.users ?? []
  const matching = every.filter(
    (u) =>
      (!role || u.role === role) &&
      (!needle ||
        u.name.toLowerCase().includes(needle) ||
        u.email.includes(needle))
  )
  const inTab = (which: Tab) =>
    matching
      .filter((u) => u.status === which)
      .sort(
        (a, b) =>
          Number(!!b.lockedAt) - Number(!!a.lockedAt) ||
          BACKEND_ROLES.indexOf(a.role as never) -
            BACKEND_ROLES.indexOf(b.role as never) ||
          a.name.localeCompare(b.name)
      )
  const rows = inTab(tab)
  const f = users.data?.figures

  async function newLink(u: UserRow) {
    try {
      const r = await sendLink(u)
      void users.refetch()
      setLinkFor({ user: u, link: r.link })
    } catch (cause) {
      toast.error(errorText(cause))
    }
  }

  if (users.error) return <ErrorNote>{errorText(users.error)}</ErrorNote>

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {longDay(i18n.language)}
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">
            {t("admin.users.heading")}
          </h2>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2.5 sm:flex-nowrap">
          <label className="flex h-11 min-w-[min(300px,100%)] items-center gap-2 rounded-full border bg-card px-4">
            <Search className="size-4 text-muted-foreground" aria-hidden />
            <span className="sr-only">{t("admin.users.find")}</span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("admin.users.search")}
              className="flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          <Button
            className="h-11 rounded-full px-5"
            onClick={() => setAdding(true)}
          >
            <Plus aria-hidden />
            {t("admin.users.add")}
          </Button>
        </div>
      </div>

      <section
        aria-label={t("admin.users.accounts")}
        className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3"
      >
        <div className="flex flex-col gap-1 rounded-[18px] border-t-4 border-brand-gold bg-brand-700 p-4 text-brand-canvas">
          <span className="text-xs text-brand-canvas/75">
            {t("admin.users.fig.active")}
          </span>
          <span className="text-[22px] font-semibold tabular-nums">
            {f?.active ?? 0}
          </span>
          <span className="text-xs text-brand-gold">
            {t("admin.users.fig.acrossRoles", { count: f?.roles ?? 0 })}
          </span>
        </div>
        <Figure
          label={t("admin.users.fig.today")}
          value={String(f?.signedToday ?? 0)}
          sub={
            f?.last
              ? t("admin.users.fig.last", {
                  name: shortName(f.last.name),
                  time: timeOf(f.last.at, i18n.language),
                })
              : t("admin.users.fig.nobodyYet")
          }
        />
        <Figure
          label={t("admin.users.fig.locked")}
          value={String(f?.locked.length ?? 0)}
          urgent={!!f?.locked.length}
          sub={
            f?.locked.length
              ? f.locked
                  .map((l) =>
                    t("admin.users.fig.lockedWho", {
                      name: shortName(l.name),
                      count: l.tries,
                      time: whenText(t, i18n.language, l.at),
                    })
                  )
                  .join(" · ")
              : t("admin.users.fig.noneLocked")
          }
        />
        <Figure
          label={t("admin.users.fig.invited")}
          value={String(f?.invited.length ?? 0)}
          sub={
            f?.invited.length
              ? f.invited
                  .map((l) =>
                    l.until
                      ? t("admin.users.fig.linkEnds", {
                          name: shortName(l.name),
                          when: whenText(t, i18n.language, l.until),
                        })
                      : shortName(l.name)
                  )
                  .join(" · ")
              : t("admin.users.fig.noneWaiting")
          }
        />
      </section>

      <section className="flex flex-col gap-3 rounded-[20px] border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label={t("admin.users.accounts")}
            className="flex flex-wrap gap-1.5"
          >
            {TABS.map((id) => {
              const on = id === tab
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(id)}
                  className={cn(
                    "inline-flex h-10 items-center gap-2 rounded-full border pr-2 pl-4 text-[13px]",
                    on
                      ? "border-primary bg-primary font-medium text-primary-foreground"
                      : "bg-card"
                  )}
                >
                  {t(`admin.users.tab.${id}`)}
                  <span
                    className={cn(
                      "inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold",
                      on
                        ? "bg-brand-gold text-brand-800"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {inTab(id).length}
                  </span>
                </button>
              )
            })}
          </div>
          <div
            aria-label={t("admin.users.byRole")}
            className="flex flex-wrap gap-1"
          >
            {["", ...BACKEND_ROLES].map((r) => {
              const on = r === role
              return (
                <button
                  key={r || "all"}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setParams(r ? { role: r } : {}, { replace: true })
                  }
                  className={cn(
                    "h-8 rounded-full border px-3 text-xs",
                    on
                      ? "border-primary bg-muted font-semibold text-brand-800 dark:text-brand-canvas"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  )}
                >
                  {r ? t(`admin.roleShort.${r}`) : t("admin.users.allRoles")}
                </button>
              )
            })}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {t(`admin.users.hint.${tab}`)}
        </p>

        {users.isPending && <ProgressBar />}
        {!users.isPending && !rows.length && (
          <p className="border-t px-1 py-4 text-sm text-muted-foreground">
            {t(
              needle || role
                ? "admin.users.noMatch"
                : `admin.users.empty.${tab}`
            )}
          </p>
        )}
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-[13px]">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="p-2 font-medium">{t("admin.col.name")}</th>
                  <th className="p-2 font-medium">{t("admin.col.role")}</th>
                  <th className="p-2 font-medium">{t("admin.col.worksIn")}</th>
                  <th className="p-2 font-medium">{t("admin.col.last")}</th>
                  <th className="p-2 font-medium">{t("admin.col.account")}</th>
                  <th className="p-2">
                    <span className="sr-only">{t("admin.col.action")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <UserLine
                    key={u.id}
                    user={u}
                    onUnlock={() => setUnlocking(u)}
                    onLink={() => void newLink(u)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="flex items-start gap-2.5 px-1 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{t("admin.users.footnote")}</span>
      </div>

      {adding && (
        <AddUserDialog
          users={every}
          doctors={users.data?.doctors ?? []}
          onClose={() => setAdding(false)}
        />
      )}
      {unlocking && (
        <UnlockDialog
          user={unlocking}
          onClose={() => setUnlocking(undefined)}
        />
      )}
      {linkFor && (
        <LinkDialog
          user={linkFor.user}
          link={linkFor.link}
          onClose={() => setLinkFor(undefined)}
        />
      )}
    </div>
  )
}

/** "Samuel N." */
const shortName = (name: string) => {
  const [first, ...rest] = name.split(" ")
  return rest.length ? `${first} ${rest.at(-1)![0]}.` : first
}

function UserLine({
  user: u,
  onUnlock,
  onLink,
}: {
  user: UserRow
  onUnlock: () => void
  onLink: () => void
}) {
  const { t, i18n } = useTranslation()
  const locked = !!u.lockedAt
  const extra = extrasText(t, u)
  return (
    <tr className="border-t border-border/60">
      <td className="px-2 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-brand-800 dark:text-brand-canvas">
            {initials(u.name)}
          </span>
          <span>
            <Link
              to={`/admin/users/${u.id}`}
              className="block font-medium hover:underline"
            >
              {shownName(t, u)}
            </Link>
            <span className="block text-xs text-muted-foreground">
              {u.email}
            </span>
          </span>
        </div>
      </td>
      <td className="px-2 py-3">
        <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-brand-800 dark:text-brand-canvas">
          {roleText(t, u.role)}
        </span>
        {extra && (
          <div className="mt-1 text-xs text-muted-foreground">{extra}</div>
        )}
      </td>
      <td className="px-2 py-3">{t(`admin.place.${u.worksIn}`)}</td>
      <td className="px-2 py-3 whitespace-nowrap">
        {u.lastSignIn ? (
          <>
            <div>{whenText(t, i18n.language, u.lastSignIn.at)}</div>
            <div className="text-xs text-muted-foreground">
              {u.lastSignIn.device}
            </div>
          </>
        ) : (
          <>
            <div>{t("admin.never")}</div>
            <div className="text-xs text-muted-foreground">
              {t("admin.addedBy", {
                when: whenText(t, i18n.language, u.createdAt),
                name: u.createdBy ?? "—",
              })}
            </div>
          </>
        )}
      </td>
      <td className="px-2 py-3">
        <StatusChip user={u} />
        {locked && (
          <div className="mt-1 text-xs text-red-700 dark:text-red-300">
            {t("admin.lockedNote", {
              count: u.wrongTries,
              when: whenText(t, i18n.language, u.lockedAt!),
            })}
          </div>
        )}
        {u.status === "invited" && u.linkUntil && (
          <div className="mt-1 text-xs text-muted-foreground">
            {u.linkUntil < new Date().toISOString()
              ? t("admin.linkEnded")
              : t("admin.linkEnds", {
                  when: whenText(t, i18n.language, u.linkUntil),
                })}
          </div>
        )}
        {u.status === "off" && u.off && (
          <div className="mt-1 text-xs text-muted-foreground">
            {t(`admin.off.reason.${u.off.reason}`)} ·{" "}
            {whenText(t, i18n.language, u.off.at)}
          </div>
        )}
      </td>
      <td className="px-2 py-3 text-right whitespace-nowrap">
        {locked ? (
          <Button size="sm" className="rounded-full" onClick={onUnlock}>
            {t("admin.unlock.action")}
          </Button>
        ) : u.status === "invited" ? (
          <span className="inline-flex gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full"
              nativeButton={false}
              render={<Link to={`/admin/users/${u.id}`} />}
            >
              {t("admin.open")}
            </Button>
            <Button size="sm" className="rounded-full" onClick={onLink}>
              {t("admin.sendNewLink")}
            </Button>
          </span>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="rounded-full"
            nativeButton={false}
            render={<Link to={`/admin/users/${u.id}`} />}
          >
            {t("admin.open")}
          </Button>
        )}
      </td>
    </tr>
  )
}

export function StatusChip({ user: u }: { user: UserRow }) {
  const { t } = useTranslation()
  const status = u.lockedAt && u.status === "active" ? "locked" : u.status
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap",
        status === "locked"
          ? "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
          : status === "active"
            ? "bg-muted text-brand-800 dark:text-brand-canvas"
            : status === "invited"
              ? "bg-brand-gold/25 text-brand-800 dark:text-brand-gold"
              : "border bg-card text-muted-foreground"
      )}
    >
      {t(`admin.status.${status}`)}
    </span>
  )
}

function Figure({
  label,
  value,
  sub,
  urgent,
}: {
  label: string
  value: string
  sub: string
  urgent?: boolean
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-[18px] border bg-card p-4",
        urgent && "border-red-200 dark:border-red-900"
      )}
    >
      <span className="text-xs text-muted-foreground">{label}</span>
      <span
        className={cn(
          "text-[22px] font-semibold tabular-nums",
          urgent && "text-red-700 dark:text-red-300"
        )}
      >
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{sub}</span>
    </div>
  )
}
