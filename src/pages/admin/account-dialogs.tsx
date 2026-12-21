import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Check, Copy, Printer } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote, Field } from "@/components/field"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { api, errorText } from "@/lib/hms-api"
import { cn } from "@/lib/utils"
import {
  OFF_REASONS,
  linkUrl,
  longWhen,
  printLink,
  refreshAdmin,
  roleText,
  shownName,
  timeOf,
  useUser,
  type Link,
  type UserRow,
} from "./admin"

/** The one-time link, with Copy and Print. */
export function LinkPanel({ name, link }: { name: string; link: Link }) {
  const { t, i18n } = useTranslation()
  const [copied, setCopied] = useState(false)
  const url = linkUrl(link.token)
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      toast.success(t("admin.link.copied"))
    } catch {
      toast.error(t("admin.link.copyFailed"))
    }
  }
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl bg-muted p-4">
      <span className="text-[13px] text-brand-800 dark:text-brand-canvas">
        {t("admin.link.worksUntil", {
          when: longWhen(link.until, i18n.language),
        })}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-[1_1_240px] truncate rounded-xl border bg-card px-3 py-2.5 text-xs">
          {url}
        </code>
        <Button size="sm" className="rounded-full" onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {t("admin.link.copy")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="rounded-full"
          onClick={() => printLink(t, i18n.language, name, link)}
        >
          <Printer aria-hidden />
          {t("admin.link.print")}
        </Button>
      </div>
    </div>
  )
}

/** A new password link, made: show it to hand over. */
export function LinkDialog({
  user,
  link,
  onClose,
}: {
  user: UserRow
  link: Link
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("admin.link.title", { name: user.name })}
          </DialogTitle>
          <DialogDescription>
            {roleText(t, user.role)}
            {user.status === "invited" && user.linkUntil
              ? ` · ${t("admin.link.firstEnded", { when: longWhen(user.linkUntil, i18n.language) })}`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <LinkPanel name={user.name} link={link} />
        <p className="text-xs text-muted-foreground">
          {t("admin.link.oldStops")}
        </p>
        <p className="text-xs text-muted-foreground">
          {t("admin.link.handOver")}
        </p>
        <DialogFooter>
          <Button className="rounded-full" onClick={onClose}>
            {t("admin.done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Unlock after too many wrong passwords: the tries, then Unlock. */
export function UnlockDialog({
  user,
  onClose,
}: {
  user: UserRow
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const detail = useUser(user.id)
  const [alsoLink, setAlsoLink] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [link, setLink] = useState<Link>()

  const tries = (detail.data?.activity ?? [])
    .filter(
      (l) =>
        (l.action === "wrongPassword" || l.action === "locked") &&
        (!user.lockedAt ||
          new Date(l.at).getTime() <=
            new Date(user.lockedAt).getTime() + 60_000)
    )
    .slice(0, user.wrongTries || 5)
    .reverse()

  async function unlock() {
    setPending(true)
    setError("")
    try {
      const r = await api<{ link?: Link }>(`admin/users/${user.id}/unlock`, {
        sendLink: alsoLink,
      })
      refreshAdmin(queryClient)
      toast.success(t("admin.unlock.done", { name: user.name }))
      if (r.link) setLink(r.link)
      else onClose()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {link
              ? t("admin.link.title", { name: user.name })
              : t("admin.unlock.title", { name: shownName(t, user) })}
          </DialogTitle>
          <DialogDescription>
            {roleText(t, user.role)} · {t(`admin.place.${user.worksIn}`)}
          </DialogDescription>
        </DialogHeader>
        {link ? (
          <>
            <p className="text-[13px]">{t("admin.unlock.unlocked")}</p>
            <LinkPanel name={user.name} link={link} />
            <DialogFooter>
              <Button className="rounded-full" onClick={onClose}>
                {t("admin.done")}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            {user.lockedAt && (
              <div className="rounded-2xl bg-red-50 px-4 py-3 text-[13px] text-red-900 dark:bg-red-950/40 dark:text-red-200">
                {t("admin.unlock.lockedAt", {
                  when: longWhen(user.lockedAt, i18n.language),
                  count: user.wrongTries,
                })}
              </div>
            )}
            {tries.length > 0 && (
              <div className="flex flex-col text-[13px]">
                <span className="mb-1 text-xs text-muted-foreground">
                  {t("admin.unlock.tries")}
                </span>
                {tries.map((l) => (
                  <div
                    key={l.id}
                    className="flex justify-between gap-3 border-t py-1.5"
                  >
                    <span className="tabular-nums">
                      {timeOf(l.at, i18n.language)}
                    </span>
                    <span className="text-muted-foreground">{l.from}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              {t("admin.unlock.check")}
            </p>
            <CheckRow
              checked={alsoLink}
              onChange={setAlsoLink}
              label={t("admin.unlock.alsoLink")}
              sub={t("admin.unlock.alsoLinkSub")}
            />
            {error && <ErrorNote>{error}</ErrorNote>}
            <DialogFooter>
              <Button
                variant="outline"
                className="rounded-full"
                onClick={onClose}
              >
                {t("admin.unlock.keep")}
              </Button>
              <Button
                className="rounded-full"
                disabled={pending}
                onClick={unlock}
              >
                {t("admin.unlock.action")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** Switch an account off: why, a note, and what that means. */
export function SwitchOffDialog({
  user,
  onClose,
}: {
  user: UserRow
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [reason, setReason] = useState<string>("left")
  const [note, setNote] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const noteNeeded = reason !== "left"

  async function save() {
    setPending(true)
    setError("")
    try {
      await api(`admin/users/${user.id}/off`, { reason, note })
      refreshAdmin(queryClient)
      toast.success(t("admin.off.done", { name: user.name }))
      onClose()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("admin.off.title", { name: shownName(t, user) })}
          </DialogTitle>
          <DialogDescription>
            {roleText(t, user.role)}
            {user.sessionCount > 0
              ? ` · ${t("admin.off.signedInOn", { count: user.sessionCount })}`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <div
          role="radiogroup"
          aria-label={t("admin.off.why")}
          className="flex flex-col gap-1.5"
        >
          <span className="text-[13px] font-medium">{t("admin.off.why")}</span>
          {OFF_REASONS.map((r) => (
            <Radio
              key={r}
              on={reason === r}
              onClick={() => setReason(r)}
              label={t(`admin.off.reason.${r}`)}
            />
          ))}
        </div>
        <Field
          label={`${t("admin.off.note")} ${t(noteNeeded ? "admin.required" : "admin.optional")}`}
        >
          <Textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        <ul className="flex list-disc flex-col gap-1 rounded-2xl bg-muted/60 py-3 pr-4 pl-8 text-xs text-muted-foreground">
          <li>{t("admin.off.effect1")}</li>
          <li>{t("admin.off.effect2")}</li>
          <li>{t("admin.off.effect3")}</li>
        </ul>
        {error && <ErrorNote>{error}</ErrorNote>}
        <DialogFooter>
          <Button variant="outline" className="rounded-full" onClick={onClose}>
            {t("admin.cancel")}
          </Button>
          <Button
            className="rounded-full"
            disabled={pending || (noteNeeded && !note.trim())}
            onClick={save}
          >
            {t("admin.off.action")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function Radio({
  on,
  onClick,
  label,
  sub,
  className,
}: {
  on: boolean
  onClick: () => void
  label: string
  sub?: string
  className?: string
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        "flex min-h-10 items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[13px]",
        on ? "border-primary bg-muted" : "bg-card",
        className
      )}
    >
      <span
        aria-hidden
        className={cn(
          "mt-0.5 size-4 shrink-0 rounded-full",
          on
            ? "border-[5px] border-primary"
            : "border border-muted-foreground/50"
        )}
      />
      <span className="flex flex-col">
        <span className="font-medium">{label}</span>
        {sub && (
          <span className="text-[11px] text-muted-foreground">{sub}</span>
        )}
      </span>
    </button>
  )
}

export function CheckRow({
  checked,
  onChange,
  label,
  sub,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
  sub?: string
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex items-start gap-2.5 text-left text-[13px]"
    >
      <span
        aria-hidden
        className={cn(
          "mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border",
          checked
            ? "border-primary bg-primary text-primary-foreground"
            : "border-muted-foreground/50 bg-card"
        )}
      >
        {checked && <Check className="size-3" />}
      </span>
      <span className="flex flex-col">
        <span>{label}</span>
        {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      </span>
    </button>
  )
}
