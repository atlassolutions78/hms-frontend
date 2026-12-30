import { useContext, useMemo, useState } from "react"
import { LogOut, UserCog } from "lucide-react"
import { Trans, useTranslation } from "react-i18next"
import { toast } from "sonner"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { AuthContext, fromBackendRole } from "@/lib/auth"
import { errorText } from "@/lib/hms-api"
import { usePeople, type Staff } from "@/lib/session"
import { getInitials } from "@/lib/utils"

/** "Reception", "Senior lab (checks)": how a person's role is named. */
function useRoleName() {
  const { t } = useTranslation()
  return (person: Pick<Staff, "role" | "label">) =>
    t(person.label ?? `role.${fromBackendRole(person.role) ?? "none"}`)
}

/**
 * The header button an administrator uses to act as someone else: pick a
 * person and the app is theirs, with their menu and their rights, until
 * they return to their own account. It stays there while acting, to switch
 * straight to another person.
 */
export function ActAsPicker() {
  const { t } = useTranslation()
  const auth = useContext(AuthContext)
  const roleName = useRoleName()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [switching, setSwitching] = useState(false)
  const people = usePeople(open && !!auth?.actingAs.allowed)

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (people.data ?? []).filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        roleName(p).toLowerCase().includes(q)
    )
  }, [people.data, search, roleName])

  if (!auth?.actingAs.allowed) return null

  async function become(person: Staff) {
    setSwitching(true)
    try {
      await auth!.actingAs.start(person.id)
      setOpen(false)
      toast.success(t("actAs.started", { name: person.name }))
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setSwitching(false)
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSearch("")
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full"
            aria-label={t("actAs.title")}
          />
        }
      >
        <UserCog className="size-5" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex flex-col gap-2 border-b p-3">
          <p className="text-sm font-semibold">{t("actAs.title")}</p>
          <p className="text-xs text-muted-foreground">{t("actAs.intro")}</p>
          <Input
            autoFocus
            placeholder={t("actAs.search")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="max-h-80 overflow-y-auto p-1">
          {people.isPending && (
            <p className="p-3 text-sm text-muted-foreground">
              {t("common.loading")}
            </p>
          )}
          {people.error && (
            <p className="p-3 text-sm text-destructive">
              {errorText(people.error)}
            </p>
          )}
          {people.data && rows.length === 0 && (
            <p className="p-3 text-sm text-muted-foreground">
              {t("actAs.none")}
            </p>
          )}
          {rows.map((person) => {
            const current = person.id === auth.user.id
            return (
              <button
                key={person.id}
                type="button"
                disabled={switching || current}
                onClick={() => void become(person)}
                className="flex w-full items-center gap-3 rounded-md p-2 text-left hover:bg-muted disabled:opacity-60"
              >
                <Avatar className="size-9">
                  <AvatarFallback>{getInitials(person.name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{person.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {roleName(person)}
                  </p>
                </div>
                {current && (
                  <span className="text-xs font-medium text-primary">
                    {t("actAs.current")}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** Shown on every page while acting as someone: who, and the way back. */
export function ActAsBanner() {
  const { t } = useTranslation()
  const auth = useContext(AuthContext)
  const [leaving, setLeaving] = useState(false)
  const real = auth?.actingAs.realUser
  if (!auth || !real) return null

  async function leave() {
    setLeaving(true)
    try {
      await auth!.actingAs.stop()
      toast.success(t("actAs.ended", { name: real!.name }))
    } catch (cause) {
      toast.error(errorText(cause))
      setLeaving(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-gold/50 bg-brand-gold/15 px-4 py-2 text-sm">
      <span>
        <Trans
          i18nKey="actAs.banner"
          values={{
            name: auth.user.name,
            role: t(auth.user.label ?? `role.${auth.user.role ?? "none"}`),
            real: real.name,
          }}
          components={{ strong: <strong /> }}
        />
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={leaving}
        onClick={() => void leave()}
      >
        <LogOut />
        {t("actAs.return")}
      </Button>
    </div>
  )
}
