import { useContext, useState, type FormEvent } from "react"
import { Plus, X } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog"
import { ErrorNote, Field } from "@/components/field"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { AuthContext, hasRole } from "@/lib/auth"
import {
  HEALTH_EDITORS,
  HEALTH_KINDS,
  type HealthItem,
  type HealthKind,
  useHealth,
  useHealthChange,
} from "@/lib/health"
import { errorText } from "@/lib/hms-api"
import { cn } from "@/lib/utils"

/**
 * The patient's health history: allergies, long-term conditions and past
 * operations. Doctors and nurses add and remove lines; reception sees the
 * allergies only (the backend sends nothing else).
 */
export function HealthCard({
  patientId,
  name,
}: {
  patientId: string
  name: string
}) {
  const { t } = useTranslation()
  const auth = useContext(AuthContext)
  const canEdit = hasRole(auth, HEALTH_EDITORS)
  const health = useHealth(patientId)
  const { remove } = useHealthChange(patientId)
  const [adding, setAdding] = useState<HealthKind>()
  const [removing, setRemoving] = useState<HealthItem>()
  const items = health.data ?? []
  // Reception only gets allergies: the other lists would look empty.
  const fullView = hasRole(auth, ["admin", "doctor", "nurse", "pharmacist"])
  const kinds = fullView ? HEALTH_KINDS : (["allergy"] as const)

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <h2 className="text-[15px] font-semibold">{t("health.title")}</h2>
        {health.error && <ErrorNote>{errorText(health.error)}</ErrorNote>}
        {kinds.map((kind) => {
          const lines = items.filter((h) => h.kind === kind)
          return (
            <section key={kind} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-medium text-muted-foreground uppercase">
                  {t(`health.kind.${kind}`)}
                </h3>
                {canEdit && (
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => setAdding(kind)}
                  >
                    <Plus />
                    {t("health.add")}
                  </Button>
                )}
              </div>
              {lines.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {health.isPending ? "…" : t(`health.none.${kind}`)}
                </p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {lines.map((h) => (
                    <li
                      key={h.id}
                      title={t("health.addedBy", { name: h.by })}
                      className={cn(
                        "flex items-start justify-between gap-2 rounded-xl border px-3 py-2",
                        kind === "allergy" && "border-destructive/60"
                      )}
                    >
                      <div className="flex min-w-0 flex-col">
                        <span
                          className={cn(
                            "text-sm font-medium",
                            kind === "allergy" && "text-destructive"
                          )}
                        >
                          {h.name}
                        </span>
                        {h.note && (
                          <span className="text-xs text-muted-foreground">
                            {h.note}
                          </span>
                        )}
                      </div>
                      {canEdit && (
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          aria-label={t("health.remove", { name: h.name })}
                          onClick={() => setRemoving(h)}
                        >
                          <X />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )
        })}
      </CardContent>
      {adding && (
        <AddHealthDialog
          patientId={patientId}
          name={name}
          kind={adding}
          onClose={() => setAdding(undefined)}
        />
      )}
      <DeleteConfirmationDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(undefined)}
        title={t("health.removeTitle")}
        description={t("health.removeBody", { name: removing?.name })}
        confirmLabel={t("health.removeConfirm")}
        onConfirm={() =>
          removing &&
          remove.mutate(removing.id, {
            onSuccess: () => {
              toast.success(t("health.removed", { name: removing.name }))
              setRemoving(undefined)
            },
            onError: (cause) => toast.error(errorText(cause)),
          })
        }
      />
    </Card>
  )
}

function AddHealthDialog({
  patientId,
  name: patientName,
  kind,
  onClose,
}: {
  patientId: string
  name: string
  kind: HealthKind
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { add } = useHealthChange(patientId)
  const [name, setName] = useState("")
  const [note, setNote] = useState("")

  function submit(event: FormEvent) {
    event.preventDefault()
    add.mutate(
      { kind, name, note },
      {
        onSuccess: () => {
          toast.success(t("health.added", { name: name.trim() }))
          onClose()
        },
      }
    )
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t(`health.addTitle.${kind}`)}</DialogTitle>
            <DialogDescription>
              {t("health.addHint", { name: patientName })}
            </DialogDescription>
          </DialogHeader>
          <Field label={t(`health.name.${kind}`)} required>
            <Input
              className="border-input bg-card"
              autoFocus
              value={name}
              placeholder={t(`health.namePlaceholder.${kind}`)}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label={t(`health.note.${kind}`)}>
            <Input
              className="border-input bg-card"
              value={note}
              placeholder={t(`health.notePlaceholder.${kind}`)}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          {add.error && <ErrorNote>{errorText(add.error)}</ErrorNote>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={add.isPending}>
              {t("health.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * A red outline strip naming the patient's allergies, for screens where a
 * medicine is chosen or handed over. Nothing when none are recorded.
 */
export function AllergyNotice({
  patientId,
  className,
}: {
  patientId: string
  className?: string
}) {
  const { t } = useTranslation()
  const allergies = (useHealth(patientId).data ?? []).filter(
    (h) => h.kind === "allergy"
  )
  if (!allergies.length) return null
  return (
    <div
      role="alert"
      className={cn(
        "rounded-2xl border border-destructive/60 px-4 py-2.5 text-sm",
        className
      )}
    >
      <span className="font-semibold text-destructive">
        {t("health.allergiesLabel")}
      </span>{" "}
      {allergies
        .map((a) => (a.note ? `${a.name} (${a.note})` : a.name))
        .join(" · ")}
    </div>
  )
}
