import { useContext, useState, type FormEvent, type ReactNode } from "react"
import { useNavigate, useParams } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { BackButton } from "@/components/back-button"
import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { AuthContext } from "@/lib/auth"
import { doctorName } from "@/lib/doctors"
import type { Doctor } from "@/lib/schedule"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { useDepartmentsToday } from "./departments"
import { unitLabel } from "@/lib/departments"
import { EMERGENCY } from "@/pages/intake/departments"

/** /departments/:code: one department's services and who works in each. */
export function DepartmentPage() {
  const { t } = useTranslation()
  const { code } = useParams()
  const auth = useContext(AuthContext)
  const { list, isLoading, error } = useDepartmentsToday()
  const department = list.find((d) => d.code === code)
  usePageTitle(department ? unitLabel(department.name) : t("nav.departments"))
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  /** What is being renamed or deleted: the department, or one service. */
  const [renaming, setRenaming] = useState<{ service?: string }>()
  const [deleting, setDeleting] = useState<{ service?: string }>()
  const isAdmin = auth?.user.role === "admin"

  if (error) return <ErrorNote>{errorText(error)}</ErrorNote>
  if (!department)
    return isLoading ? null : <ErrorNote>{t("dept.notFound")}</ErrorNote>

  const onDuty = new Set(department.onDuty.map((d) => d.id))
  const practising = (service: string) =>
    department.doctors.filter((d) => d.schedule?.services?.includes(service))
  const withoutService = department.doctors.filter(
    (d) => !d.schedule?.services?.some((s) => department.services.includes(s))
  )
  // The emergency flow depends on its name, so it stays as it is.
  const editable = isAdmin && department.name !== EMERGENCY
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["departments"] })

  async function remove(service?: string) {
    try {
      if (service) {
        await api(
          `departments/${department!.code}/services`,
          { name: service },
          "DELETE"
        )
        toast.success(t("dept.serviceDeleted", { name: unitLabel(service) }))
      } else {
        await api(`departments/${department!.code}`, {}, "DELETE")
        toast.success(t("dept.deleted", { name: department!.name }))
        navigate("/departments")
      }
      void refresh()
    } catch (cause) {
      toast.error(errorText(cause))
    }
  }
  // Doctors who still work in what is about to be deleted.
  const blockers = deleting
    ? deleting.service
      ? practising(deleting.service).length
      : department.doctors.length
    : 0

  return (
    <div className="flex flex-col gap-5">
      <BackButton to="/departments">{t("dept.all")}</BackButton>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            {t(
              department.doctors.length
                ? "dept.summary"
                : "dept.summaryNoDoctors",
              {
                waiting: department.waiting,
                withDoctor: department.withDoctor,
                count: department.onDuty.length,
              }
            )}
          </p>
          <h2 className="text-2xl font-semibold">
            {unitLabel(department.name)}
          </h2>
        </div>
        {isAdmin && (
          <div className="flex items-center gap-2">
            <Button onClick={() => setAdding(true)}>
              <Plus />
              {t("dept.newService")}
            </Button>
            {editable && (
              <Actions
                label={t("dept.actions", { name: unitLabel(department.name) })}
                onRename={() => setRenaming({})}
                onDelete={() => setDeleting({})}
                outline
              />
            )}
          </div>
        )}
      </div>

      <section className="flex flex-col gap-1 rounded-[20px] border bg-card p-5">
        <h3 className="pb-2 font-semibold">
          {t("dept.servicesN", { count: department.services.length })}
        </h3>
        {department.services.length === 0 && (
          <p className="py-2 text-sm text-muted-foreground">
            {t("dept.noServices")}
          </p>
        )}
        {department.services.map((service) => (
          <Row
            key={service}
            title={unitLabel(service)}
            doctors={practising(service)}
            onDuty={onDuty}
            actions={
              isAdmin && (
                <Actions
                  label={t("dept.actions", { name: unitLabel(service) })}
                  onRename={() => setRenaming({ service })}
                  onDelete={() => setDeleting({ service })}
                />
              )
            }
          />
        ))}
        {withoutService.length > 0 && (
          <Row
            title={t("dept.wholeDepartment")}
            muted
            doctors={withoutService}
            onDuty={onDuty}
          />
        )}
      </section>

      {renaming && (
        <RenameDialog
          path={
            renaming.service
              ? `departments/${department.code}/services`
              : `departments/${department.code}`
          }
          current={renaming.service ?? department.name}
          service={!!renaming.service}
          onClose={() => setRenaming(undefined)}
          onDone={(name) => {
            void refresh()
            toast.success(t("dept.renamed", { name }))
          }}
        />
      )}
      <DeleteConfirmationDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(undefined)}
        onConfirm={() => void remove(deleting?.service)}
        blocked={blockers > 0}
        title={t(deleting?.service ? "dept.deleteService" : "dept.delete", {
          name: unitLabel(deleting?.service ?? department.name),
        })}
        description={
          blockers > 0
            ? t(
                deleting?.service
                  ? "dept.deleteBlockedService"
                  : "dept.deleteBlocked",
                { count: blockers }
              )
            : t(
                deleting?.service ? "dept.deleteServiceHint" : "dept.deleteHint"
              )
        }
      />
      {adding && (
        <NewServiceDialog
          code={department.code}
          department={department.name}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  )
}

function Row({
  title,
  doctors,
  onDuty,
  muted,
  actions,
}: {
  title: string
  doctors: Doctor[]
  onDuty: Set<number>
  muted?: boolean
  actions?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-1 border-t py-3">
      <span
        className={
          muted
            ? "w-56 shrink-0 text-sm text-muted-foreground italic"
            : "w-56 shrink-0 text-sm font-medium"
        }
      >
        {title}
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
        {doctors.length === 0 ? (
          <span className="text-sm text-muted-foreground">
            {t("dept.noDoctor")}
          </span>
        ) : (
          doctors.map((d) => (
            <span
              key={d.id}
              className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs"
            >
              {onDuty.has(d.id) && (
                <span
                  className="size-1.5 rounded-full bg-primary"
                  aria-label={t("dept.onDutyNow")}
                />
              )}
              {doctorName(d)}
            </span>
          ))
        )}
      </div>
      {actions}
    </div>
  )
}

/** "New service" inside a department. */
function NewServiceDialog({
  code,
  department,
  onClose,
}: {
  code: string
  department: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [name, setName] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function submit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError("")
    try {
      await api(`departments/${code}/services`, { name })
      void queryClient.invalidateQueries({ queryKey: ["departments"] })
      toast.success(t("dept.serviceAdded", { name: name.trim(), department }))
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
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("dept.newService")}</DialogTitle>
            <DialogDescription>
              {t("dept.newServiceHint", { department })}
            </DialogDescription>
          </DialogHeader>
          <Field label={t("dept.serviceName")} required>
            <Input
              className="border-input bg-card"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          {error && <ErrorNote>{error}</ErrorNote>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {t("dept.createService")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** The "⋯" menu: rename or delete. */
function Actions({
  label,
  onRename,
  onDelete,
  outline,
}: {
  label: string
  onRename: () => void
  onDelete: () => void
  outline?: boolean
}) {
  const { t } = useTranslation()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant={outline ? "outline" : "ghost"}
            size="icon"
            className={outline ? undefined : "-my-1 size-7 shrink-0"}
            aria-label={label}
          />
        }
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onRename}>
          <Pencil className="mr-2 h-4 w-4" />
          {t("dept.rename")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onDelete}>
          <Trash2 className="mr-2 h-4 w-4" />
          {t("common.delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Rename a department or one of its services. */
function RenameDialog({
  path,
  current,
  service,
  onClose,
  onDone,
}: {
  path: string
  current: string
  service: boolean
  onClose: () => void
  onDone: (name: string) => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(current)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function submit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError("")
    try {
      await api(path, service ? { from: current, to: name } : { name }, "PATCH")
      onDone(name.trim())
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
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {t(service ? "dept.renameService" : "dept.renameTitle", {
                name: unitLabel(current),
              })}
            </DialogTitle>
            <DialogDescription>
              {t(service ? "dept.renameServiceHint" : "dept.renameHint")}
            </DialogDescription>
          </DialogHeader>
          <Field label={t(service ? "dept.serviceName" : "dept.name")} required>
            <Input
              className="border-input bg-card"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          {error && <ErrorNote>{error}</ErrorNote>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending || !name.trim()}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
