import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote, Field } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { api, errorText } from "@/lib/hms-api"
import {
  EQUIPMENT_EXTRA,
  EQUIPMENT_GROUPS,
  STORE_EXTRA,
  STORES,
} from "@/lib/stores"
import { rankLabel } from "@/lib/roster"
import { CheckRow, LinkPanel, Radio } from "./account-dialogs"
import {
  BACKEND_ROLES,
  DEFAULT_WORKS_IN,
  WORKS_IN,
  freeTill,
  refreshAdmin,
  roleText,
  type Doctor,
  type Extra,
  type Link,
  type UserRow,
} from "./admin"

export type Draft = {
  name: string
  email: string
  phone: string
  role: string
  worksIn: string
  extras: Extra[]
  doctorId: string
}

/** The role's extra choices: which doctor on the roster, the lab's senior
 *  and radiologist, a cashier's till. */
export function RoleExtras({
  draft,
  set,
  doctors,
  nextTill,
}: {
  draft: Draft
  set: (patch: Partial<Draft>) => void
  doctors: Doctor[]
  nextTill: string
}) {
  const { t } = useTranslation()
  const toggle = (x: Extra, on: boolean) =>
    set({
      extras: on ? [...draft.extras, x] : draft.extras.filter((e) => e !== x),
    })
  if (draft.role === "doctor")
    return (
      <div className="flex flex-col gap-2.5 rounded-2xl border p-3.5">
        <span className="text-[13px] font-medium">
          {t("admin.form.doctorTitle")}
        </span>
        <OptionSelect
          aria-label={t("admin.form.whichDoctor")}
          value={draft.doctorId}
          onChange={(doctorId) => set({ doctorId })}
          placeholder={t("admin.form.notOnRoster")}
          options={[
            { value: "", label: t("admin.form.notOnRoster") },
            ...doctors.map((d) => ({
              value: String(d.id),
              label: `${rankLabel(d.rank)} Dr. ${d.name}`.trim(),
            })),
          ]}
        />
        <span className="text-xs text-muted-foreground">
          {t("admin.form.doctorHint")}
        </span>
      </div>
    )
  if (draft.role === "lab")
    return (
      <div className="flex flex-col gap-2.5 rounded-2xl border p-3.5">
        <span className="text-[13px] font-medium">{t("role.lab")}</span>
        <CheckRow
          checked={draft.extras.includes("labSenior")}
          onChange={(on) => toggle("labSenior", on)}
          label={t("admin.form.labSenior")}
          sub={t("admin.form.labSeniorSub")}
        />
        <CheckRow
          checked={draft.extras.includes("radiologist")}
          onChange={(on) => toggle("radiologist", on)}
          label={t("admin.form.radiologist")}
          sub={t("admin.form.radiologistSub")}
        />
      </div>
    )
  if (draft.role === "storekeeper")
    return (
      <div className="flex flex-col gap-2.5 rounded-2xl border p-3.5">
        <span className="text-[13px] font-medium">
          {t("admin.form.storesTitle")}
        </span>
        {STORES.map((store) => (
          <CheckRow
            key={store}
            checked={draft.extras.includes(STORE_EXTRA[store])}
            onChange={(on) => toggle(STORE_EXTRA[store], on)}
            label={t(`stores.name.${store}`)}
            sub={t(`stores.what.${store}`)}
          />
        ))}
        <span className="mt-2 text-[13px] font-medium">
          {t("admin.form.equipmentTitle")}
        </span>
        {EQUIPMENT_GROUPS.map((group) => (
          <CheckRow
            key={group}
            checked={draft.extras.includes(EQUIPMENT_EXTRA[group])}
            onChange={(on) => toggle(EQUIPMENT_EXTRA[group], on)}
            label={t(`equip.group.${group}`)}
            sub={t(`equip.what.${group}`)}
          />
        ))}
      </div>
    )
  if (draft.role === "billing")
    return (
      <div className="flex flex-col gap-2.5 rounded-2xl border p-3.5">
        <span className="text-[13px] font-medium">{t("role.billing")}</span>
        <CheckRow
          checked={draft.extras.includes("till")}
          onChange={(on) => toggle("till", on)}
          label={t("admin.form.till")}
          sub={t("admin.form.tillSub", { till: nextTill })}
        />
      </div>
    )
  return null
}

/** "Add a user": who they are and their role, then the one-time link. */
export function AddUserDialog({
  users,
  doctors,
  onClose,
}: {
  users: UserRow[]
  doctors: Doctor[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const blank: Draft = {
    name: "",
    email: "",
    phone: "",
    role: "receptionist",
    worksIn: "frontDesk",
    extras: [],
    doctorId: "",
  }
  const [draft, setDraft] = useState<Draft>(blank)
  const [made, setMade] = useState<{ user: UserRow; link: Link }>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))
  const pickRole = (role: string) =>
    set({ role, worksIn: DEFAULT_WORKS_IN[role], extras: [], doctorId: "" })

  async function create() {
    setPending(true)
    setError("")
    try {
      const r = await api<{ user: UserRow; link: Link }>("admin/users", {
        ...draft,
        doctorId: draft.doctorId || null,
      })
      refreshAdmin(queryClient)
      toast.success(t("admin.add.done", { name: r.user.name }))
      setMade(r)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {t(made ? "admin.add.readyTitle" : "admin.users.add")}
          </DialogTitle>
          <DialogDescription>
            {made
              ? t("admin.add.readySub", { name: made.user.name })
              : t("admin.add.sub")}
          </DialogDescription>
        </DialogHeader>

        {made ? (
          <div className="flex flex-col gap-3.5">
            <p className="text-[13px]">
              {t("admin.add.giveLink", { name: made.user.name })}
            </p>
            <LinkPanel name={made.user.name} link={made.link} />
            <div className="grid grid-cols-[110px_1fr] gap-2 text-[13px]">
              <span className="text-muted-foreground">
                {t("admin.field.name")}
              </span>
              <span>{made.user.name}</span>
              <span className="text-muted-foreground">
                {t("admin.field.email")}
              </span>
              <span>{made.user.email}</span>
              <span className="text-muted-foreground">
                {t("admin.field.role")}
              </span>
              <span>
                {roleText(t, made.user.role)} ·{" "}
                {t(`admin.place.${made.user.worksIn}`)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {t("admin.add.untilUsed")}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3.5">
            <Field label={t("admin.field.name")} required>
              <Input
                value={draft.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </Field>
            <div className="flex flex-wrap gap-3">
              <Field
                label={t("admin.field.email")}
                required
                className="flex-[1_1_220px]"
              >
                <Input
                  type="email"
                  value={draft.email}
                  onChange={(e) => set({ email: e.target.value })}
                />
                <span className="text-xs font-normal text-muted-foreground">
                  {t("admin.form.emailHint")}
                </span>
              </Field>
              <Field
                label={`${t("admin.field.phone")} ${t("admin.optional")}`}
                className="flex-[1_1_180px]"
              >
                <Input
                  type="tel"
                  value={draft.phone}
                  onChange={(e) => set({ phone: e.target.value })}
                />
              </Field>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">
                {t("admin.field.role")}
              </span>
              <div
                role="radiogroup"
                aria-label={t("admin.field.role")}
                className="grid gap-2 sm:grid-cols-2"
              >
                {BACKEND_ROLES.map((r) => (
                  <Radio
                    key={r}
                    on={draft.role === r}
                    onClick={() => pickRole(r)}
                    label={roleText(t, r)}
                    sub={t(`admin.roleSub.${r}`)}
                  />
                ))}
              </div>
            </div>
            <Field label={t("admin.field.worksIn")}>
              <OptionSelect
                aria-label={t("admin.field.worksIn")}
                value={draft.worksIn}
                onChange={(worksIn) => set({ worksIn })}
                options={WORKS_IN.map((w) => ({
                  value: w,
                  label: t(`admin.place.${w}`),
                }))}
              />
            </Field>
            <RoleExtras
              draft={draft}
              set={set}
              doctors={doctors}
              nextTill={freeTill(users)}
            />
            <p className="rounded-2xl bg-muted/60 px-3.5 py-3 text-xs text-muted-foreground">
              {t("admin.add.noPassword")}
            </p>
            {error && <ErrorNote>{error}</ErrorNote>}
          </div>
        )}

        <DialogFooter>
          {made ? (
            <>
              <Button
                variant="outline"
                className="rounded-full"
                onClick={() => {
                  setMade(undefined)
                  setDraft(blank)
                }}
              >
                {t("admin.add.another")}
              </Button>
              <Button className="rounded-full" onClick={onClose}>
                {t("admin.done")}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                className="rounded-full"
                onClick={onClose}
              >
                {t("admin.cancel")}
              </Button>
              <Button
                className="rounded-full"
                disabled={pending || !draft.name.trim() || !draft.email.trim()}
                onClick={create}
              >
                {t("admin.add.create")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
