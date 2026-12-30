import { useState } from "react"
import { Link } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { Check, Info } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote } from "@/components/field"
import { NAV_SECTIONS } from "@/components/nav-items"
import { Button } from "@/components/ui/button"
import { fromBackendRole } from "@/lib/auth"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { cn } from "@/lib/utils"
import { money } from "@/pages/billing/billing"
import {
  BACKEND_ROLES,
  changeValue,
  refreshAdmin,
  roleText,
  useRoles,
  useRules,
  type Rules,
} from "./admin"

type Level = "works" | "look" | "none"

/** Pages a role opens to look, not to change. */
const LOOK: Record<string, string[]> = {
  receptionist: ["/billing/bills"],
  management: ["/billing/bills", "/billing/prices"],
}
/** A word on a role's access to a page, where the level alone isn't enough. */
const NOTES: Record<string, string> = {
  "receptionist|/billing/bills": "receptionBills",
  "management|/billing/bills": "managementBills",
  "management|/billing/prices": "readOnly",
  "administrator|/billing/payments": "adminPayments",
  "lab|/imaging": "labRadiology",
}
const RIGHTS: Record<string, string[]> = {
  administrator: ["anyDiscount", "users"],
  receptionist: ["openBills"],
  doctor: ["roster"],
  nurse: ["vitals"],
  lab: ["senior", "radiologist"],
  pharmacist: ["stock"],
  storekeeper: ["stores"],
  billing: ["discounts", "cancel"],
  management: ["approve", "readOnly"],
}
const RULES: (keyof Rules)[] = [
  "discountLimit",
  "idleMinutes",
  "lockAfter",
  "minPassword",
  "linkHours",
]
const UNIT: Record<keyof Rules, string> = {
  discountLimit: "CDF",
  idleMinutes: "minutes",
  lockAfter: "tries",
  minPassword: "characters",
  linkHours: "hours",
}

const AREAS = NAV_SECTIONS.filter((s) => s.label).map((s) => ({
  label: s.label!,
  items: s.items,
}))

function levelOf(role: string, url: string, roles?: readonly string[]): Level {
  const r = fromBackendRole(role)
  if (roles && (!r || !roles.includes(r))) return "none"
  return LOOK[role]?.includes(url) ? "look" : "works"
}

/** /admin/roles: what each role can see and do, and the rules for everyone. */
export function RolesPage() {
  const { t } = useTranslation()
  usePageTitle(t("nav.admin.roles"))
  const roles = useRoles()
  const [view, setView] = useState<"one" | "all">("one")
  const [role, setRole] = useState<string>("billing")
  const counts = roles.data?.counts ?? {}
  const active = Object.values(counts).reduce((a, b) => a + b, 0)

  if (roles.error) return <ErrorNote>{errorText(roles.error)}</ErrorNote>

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {t("admin.roles.counts", {
              roles: BACKEND_ROLES.length,
              count: active,
            })}
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">
            {t("admin.roles.heading")}
          </h2>
        </div>
        <div role="tablist" className="flex gap-1.5">
          {(["one", "all"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cn(
                "h-10 rounded-full border px-4 text-[13px]",
                view === v
                  ? "border-primary bg-primary font-medium text-primary-foreground"
                  : "bg-card"
              )}
            >
              {t(`admin.roles.view.${v}`)}
            </button>
          ))}
        </div>
      </div>

      {view === "one" ? (
        <div className="flex flex-wrap items-start gap-5">
          <nav
            aria-label={t("admin.roles.list")}
            className="flex flex-[0_1_280px] flex-col gap-0.5 rounded-[20px] border bg-card p-2.5"
          >
            {BACKEND_ROLES.map((r) => {
              const on = r === role
              return (
                <button
                  key={r}
                  type="button"
                  aria-current={on}
                  onClick={() => setRole(r)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left",
                    on ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                  )}
                >
                  <span className="flex-1">
                    <span className="block text-sm font-medium">
                      {roleText(t, r)}
                    </span>
                    <span
                      className={cn(
                        "block text-[11px]",
                        on
                          ? "text-primary-foreground/75"
                          : "text-muted-foreground"
                      )}
                    >
                      {t(`admin.roleSub.${r}`)}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full text-[11px] font-semibold",
                      on
                        ? "bg-brand-gold text-brand-800"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {counts[r] ?? 0}
                  </span>
                </button>
              )
            })}
          </nav>
          <OneRole
            role={role}
            count={counts[role] ?? 0}
            people={roles.data?.people ?? []}
          />
        </div>
      ) : (
        <AllRoles />
      )}

      <RulesCard />

      <div className="flex items-start gap-2.5 px-1 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{t("admin.roles.footnote")}</span>
      </div>
    </div>
  )
}

function Dot({ level }: { level: Level }) {
  return level === "none" ? (
    <span
      aria-hidden
      className="inline-block h-0.5 w-3 bg-muted-foreground/40 align-middle"
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        "inline-block size-3 rounded-full",
        level === "works" ? "bg-primary" : "border-2 border-brand-gold"
      )}
    />
  )
}

function Legend() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
      {(["works", "look", "none"] as const).map((l) => (
        <span key={l} className="inline-flex items-center gap-1.5">
          <Dot level={l} />
          {t(`admin.level.${l}Long`)}
        </span>
      ))}
    </div>
  )
}

function OneRole({
  role,
  count,
  people,
}: {
  role: string
  count: number
  people: { name: string; role: string; extras: string[] }[]
}) {
  const { t } = useTranslation()
  const rules = useRules()
  const limit = `CDF ${money(rules.data?.discountLimit ?? 10000)}`
  const holders = (x: string) =>
    people
      .filter((p) => p.role === role && p.extras.includes(x))
      .map((p) => p.name)
      .join(", ") || t("admin.nobodyYet")
  return (
    <div className="flex min-w-0 flex-[1_1_480px] flex-col gap-5">
      <section className="flex flex-col gap-3 rounded-[20px] border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">{roleText(t, role)}</h3>
            <p className="text-[13px] text-muted-foreground">
              {t(`admin.roleAbout.${role}`)}
            </p>
          </div>
          <Link
            to={`/admin/users?role=${role}`}
            className="text-[13px] whitespace-nowrap text-brand-700 hover:underline dark:text-brand-gold"
          >
            {count
              ? t("admin.roles.seePeople", { count })
              : t("admin.roles.nobody")}
          </Link>
        </div>
        <Legend />
        {AREAS.map((s) => (
          <div key={s.label} className="flex flex-col">
            <span className="pt-2.5 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              {t(s.label)}
            </span>
            {s.items.map((item) => {
              const level = levelOf(role, item.url, item.roles)
              const note = NOTES[`${role}|${item.url}`]
              return (
                <div
                  key={item.url}
                  className="grid grid-cols-[minmax(0,180px)_130px_1fr] items-center gap-3 border-t py-2 text-[13px]"
                >
                  <span className="font-medium">{t(item.title)}</span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-2",
                      level === "none" && "text-muted-foreground"
                    )}
                  >
                    <Dot level={level} />
                    {t(`admin.level.${level}`)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {note ? t(`admin.rnote.${note}`) : ""}
                  </span>
                </div>
              )
            })}
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-2 rounded-[20px] border bg-card p-5">
        <h3 className="font-semibold">{t("admin.roles.rights")}</h3>
        {RIGHTS[role].map((r) => (
          <div key={r} className="flex gap-2.5 border-t py-2 text-[13px]">
            <Check
              className="mt-0.5 size-4 shrink-0 text-primary"
              aria-hidden
            />
            <span>
              <span className="block font-medium">
                {t(`admin.right.${role}.${r}`, { limit })}
              </span>
              <span className="block text-xs text-muted-foreground">
                {r === "senior" || r === "radiologist"
                  ? holders(r === "senior" ? "labSenior" : "radiologist")
                  : t(`admin.right.${role}.${r}Sub`, { limit })}
              </span>
            </span>
          </div>
        ))}
      </section>
    </div>
  )
}

function AllRoles() {
  const { t } = useTranslation()
  return (
    <section className="flex flex-col gap-3 rounded-[20px] border bg-card p-5">
      <Legend />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse text-[13px]">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="p-2 text-left font-medium">
                {t("admin.roles.area")}
              </th>
              {BACKEND_ROLES.map((r) => (
                <th key={r} className="p-2 text-center font-medium">
                  {t(`admin.roleShort.${r}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {AREAS.flatMap((s) =>
              s.items.map((item) => (
                <tr key={item.url} className="border-t">
                  <td className="p-2">
                    <span className="font-medium">{t(item.title)}</span>
                    <span className="block text-[11px] text-muted-foreground">
                      {t(s.label)}
                    </span>
                  </td>
                  {BACKEND_ROLES.map((r) => {
                    const level = levelOf(r, item.url, item.roles)
                    return (
                      <td key={r} className="p-2 text-center">
                        <Dot level={level} />
                        <span className="sr-only">
                          {t(`admin.level.${level}`)}
                        </span>
                      </td>
                    )
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function RulesCard() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const rules = useRules()
  const [draft, setDraft] = useState<Partial<Record<keyof Rules, string>>>({})
  const [pending, setPending] = useState(false)
  const saved = rules.data
  const changed = RULES.filter(
    (k) => draft[k] !== undefined && saved && Number(draft[k]) !== saved[k]
  )

  async function save() {
    setPending(true)
    try {
      const body = Object.fromEntries(changed.map((k) => [k, Number(draft[k])]))
      await api("admin/rules", body, "PUT")
      refreshAdmin(queryClient)
      setDraft({})
      toast.success(t("admin.rules.saved"))
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-[20px] border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">{t("admin.rules.title")}</h3>
          <p className="text-[13px] text-muted-foreground">
            {t("admin.rules.sub")}
          </p>
        </div>
        {changed.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-[13px] text-muted-foreground">
              {t("admin.rules.changes", { count: changed.length })}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => setDraft({})}
            >
              {t("admin.undo")}
            </Button>
            <Button
              size="sm"
              className="rounded-full"
              disabled={pending}
              onClick={save}
            >
              {t("admin.save")}
            </Button>
          </div>
        )}
      </div>
      {RULES.map((k) => {
        const dirty = changed.includes(k)
        const value = draft[k] ?? (saved ? String(saved[k]) : "")
        return (
          <div
            key={k}
            className="flex flex-wrap items-center justify-between gap-4 border-t py-2.5"
          >
            <span className="flex-[1_1_320px]">
              <span className="block text-sm font-medium">
                {t(`admin.rules.${k}`)}
              </span>
              <span className="block text-xs text-muted-foreground">
                {t(`admin.rules.${k}Sub`)}
              </span>
            </span>
            <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <input
                aria-label={t(`admin.rules.${k}`)}
                inputMode="numeric"
                value={value}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    [k]: e.target.value.replace(/[^\d]/g, ""),
                  }))
                }
                className={cn(
                  "h-10 w-28 rounded-xl bg-card px-3 text-right text-sm text-foreground tabular-nums outline-none",
                  dirty ? "border-2 border-brand-gold" : "border"
                )}
              />
              <span className="min-w-20">{t(`admin.unitWord.${UNIT[k]}`)}</span>
              {dirty && saved && (
                <span className="text-xs whitespace-nowrap">
                  {t("admin.was", {
                    value: changeValue(t, k, String(saved[k])),
                  })}
                </span>
              )}
            </span>
          </div>
        )
      })}
    </section>
  )
}
