import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog"
import { api, errorText, type Patient } from "@/lib/hms-api"
import { fullName, patientNumber } from "@/lib/patients"

/** Deleting a patient: ask first (a dialog, not the browser's confirm),
 *  then delete and refresh everything that listed them. */
export function useDeletePatient(onDeleted?: () => void) {
  const queryClient = useQueryClient()
  const [asking, setAsking] = useState<Patient>()
  const [deleting, setDeleting] = useState<string | null>(null)
  const [error, setError] = useState("")

  async function remove(patient: Patient) {
    setError("")
    setDeleting(patient.id)
    try {
      await api(`patients/${patient.id}`, {}, "DELETE")
      void queryClient.invalidateQueries({ queryKey: ["patients"] })
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      queryClient.removeQueries({ queryKey: ["patient", patient.id] })
      onDeleted?.()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setDeleting(null)
    }
  }

  return {
    asking,
    deleting,
    error,
    ask: setAsking,
    cancel: () => setAsking(undefined),
    confirm: () => asking && void remove(asking),
  }
}

export function DeletePatientDialog({
  deletion,
}: {
  deletion: ReturnType<typeof useDeletePatient>
}) {
  const { t } = useTranslation()
  const patient = deletion.asking
  return (
    <DeleteConfirmationDialog
      open={!!patient}
      onOpenChange={(open) => !open && deletion.cancel()}
      onConfirm={deletion.confirm}
      title={t("patients.deleteTitle")}
      description={
        patient
          ? t("patients.deleteBody", {
              name: fullName(patient),
              number: patientNumber(patient.number),
            })
          : undefined
      }
    />
  )
}
