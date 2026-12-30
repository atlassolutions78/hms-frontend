import { useContext, useState, type FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Plus } from "lucide-react"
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
import { Input } from "@/components/ui/input"
import { AuthContext } from "@/lib/auth"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { canOpen } from "@/pages/dashboard/dashboard"
import { departmentCode } from "@/pages/intake/departments"
import { DepartmentCards } from "./department-cards"
import { useDepartmentsToday } from "./departments"

/** /departments: the hospital's departments, and a new one for the admin. */
export function DepartmentsPage() {
  const { t } = useTranslation()
  usePageTitle(t("nav.departments"))
  const auth = useContext(AuthContext)
  const { list, error } = useDepartmentsToday()
  const [adding, setAdding] = useState(false)
  const isAdmin = auth?.user.role === "admin"

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">{t("nav.departments")}</h2>
          <p className="text-sm text-muted-foreground">{t("dept.intro")}</p>
        </div>
        {isAdmin && (
          <Button onClick={() => setAdding(true)}>
            <Plus />
            {t("dept.new")}
          </Button>
        )}
      </div>
      {error && <ErrorNote>{errorText(error)}</ErrorNote>}
      <DepartmentCards
        list={list}
        canOpenWards={!!auth && canOpen(auth, "/ipd/wards")}
      />
      {adding && <NewDepartmentDialog onClose={() => setAdding(false)} />}
    </div>
  )
}

/** "New department": its name and the letters on its tickets. */
function NewDepartmentDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [name, setName] = useState("")
  const [code, setCode] = useState("")
  const [touched, setTouched] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const letters = touched ? code : name.trim() ? departmentCode(name) : ""

  async function submit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError("")
    try {
      await api("departments", { name, code: letters })
      void queryClient.invalidateQueries({ queryKey: ["departments"] })
      toast.success(t("dept.added", { name: name.trim() }))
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
            <DialogTitle>{t("dept.new")}</DialogTitle>
            <DialogDescription>{t("dept.newHint")}</DialogDescription>
          </DialogHeader>
          <Field label={t("dept.name")} required>
            <Input
              className="border-input bg-card"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label={t("dept.code")} required>
            <Input
              className="w-24 border-input bg-card font-mono uppercase"
              maxLength={2}
              value={letters}
              onChange={(e) => {
                setTouched(true)
                setCode(e.target.value.replace(/[^a-z]/gi, "").toUpperCase())
              }}
            />
          </Field>
          <p className="-mt-2 text-xs text-muted-foreground">
            {t("dept.codeHint", { code: letters || "IM" })}
          </p>
          {error && <ErrorNote>{error}</ErrorNote>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {t("dept.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
