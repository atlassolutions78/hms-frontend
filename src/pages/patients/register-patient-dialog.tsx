import { useMemo, useState } from "react"
import { useNavigate } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote } from "@/components/field"
import { RosterCombobox } from "@/components/roster-combobox"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { api, errorText, type Patient } from "@/lib/hms-api"
import { patientNumber } from "@/lib/patients"
import { nameWithRank, useRoster } from "@/lib/roster"
import { RosterPreview } from "./roster-preview"

/**
 * Register Patient: a soldier is found on the military roster (mms) and
 * registered from it, the way DSS's New Patient admits one. Who they are,
 * their rank, unit and blood group all come from the roster; nothing about
 * them is typed in here.
 */
export function RegisterPatientDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  // The content unmounts when the dialog closes, so each opening starts
  // with nobody chosen.
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[620px]">
        <RegisterForm onOpenChange={onOpenChange} />
      </DialogContent>
    </Dialog>
  )
}

function RegisterForm({
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const roster = useRoster()
  const [militaryId, setMilitaryId] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  const people = useMemo(() => roster.data ?? [], [roster.data])
  const person = people.find((p) => String(p.id) === militaryId)
  // Already a patient: listed, so nobody wonders where they went, but not
  // offered again.
  const unavailable = useMemo(
    () =>
      new Map(
        people
          .filter((p) => p.patientId)
          .map((p) => [p.id, t("roster.alreadyRegistered")])
      ),
    [people, t]
  )

  async function register() {
    if (!person) {
      setError(t("roster.chooseSoldier"))
      return
    }
    setPending(true)
    setError("")
    try {
      const patient = await api<Patient>("patients", { militaryId: person.id })
      queryClient.setQueryData(["patient", patient.id], patient)
      for (const key of ["patients", "roster", "dashboard"])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(
        t("roster.registered", {
          name: nameWithRank(person),
          number: patientNumber(patient.number),
        })
      )
      onOpenChange(false)
      navigate(`/patients/${patient.id}`)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("patients.register")}</DialogTitle>
        <DialogDescription>{t("roster.registerIntro")}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label>{t("roster.soldier")}</Label>
          <RosterCombobox
            value={militaryId}
            onChange={(id) => {
              setMilitaryId(id)
              setError("")
            }}
            people={people}
            unavailable={unavailable}
            emptyText={
              roster.isPending ? t("roster.loading") : t("roster.none")
            }
          />
        </div>
        {roster.error && <ErrorNote>{errorText(roster.error)}</ErrorNote>}
        {person && <RosterPreview person={person} />}
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
        >
          {t("common.cancel")}
        </Button>
        <Button
          type="button"
          disabled={pending || !person}
          onClick={() => void register()}
        >
          {pending ? t("common.saving") : t("patients.register")}
        </Button>
      </DialogFooter>
    </>
  )
}
