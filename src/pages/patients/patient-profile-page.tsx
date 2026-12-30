import { useState } from "react"
import { useLocation, useNavigate, useParams } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { CalendarPlus } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { BackButton } from "@/components/back-button"
import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog"
import { ErrorNote } from "@/components/field"
import { Button } from "@/components/ui/button"
import { type Patient, api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { fullName, usePatient } from "@/lib/patients"
import { useRoster } from "@/lib/roster"
import type { IntakeMode } from "@/pages/intake/intake"
import { IntakeFormDialog } from "@/pages/intake/intake-form-dialog"
import { isActive } from "@/pages/queue/queue"
import { DeletePatientDialog, useDeletePatient } from "./delete-patient"
import { EditPatientDialog } from "./edit-patient-dialog"
import { HealthCard } from "./health-card"
import { IdCard, ReachCard, RecordCard } from "./patient-card"
import {
  type HistoryAppointment,
  type HistoryVisit,
  buildTimeline,
  isToday,
  usePatientHistory,
  useQueuePosition,
} from "./patient-history"
import {
  type AppointmentActions,
  CareTimeline,
  NowCard,
} from "./patient-timeline"

/** The booking or check-in dialog: new, or rescheduling one booking. */
type DialogState = { mode: IntakeMode; editing?: HistoryAppointment }

/**
 * A patient's record, in two halves: on the left who they are (the ID card,
 * how to reach them, their record so far); on the right what's happening
 * (today, then a timeline of bookings ahead and visits behind). Booking,
 * check-in, rescheduling and editing open here as popups.
 */
export function PatientProfilePage() {
  const { t } = useTranslation()
  usePageTitle(t("patients.title"))
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  // Opened as /patients/:id/edit (an old link): the edit popup opens.
  const [editing, setEditing] = useState(location.state?.edit === true)
  const deletion = useDeletePatient(() =>
    navigate("/patients", { replace: true })
  )
  const { data, error, isPending } = usePatient(id)

  return (
    <div className="flex flex-col gap-5">
      {error && <ErrorNote>{errorText(error)}</ErrorNote>}
      {isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("patients.loadingProfile")}
        </p>
      )}
      {deletion.error && <ErrorNote>{deletion.error}</ErrorNote>}
      {data ? (
        <PatientDetail
          patient={data}
          onEdit={() => setEditing(true)}
          onDelete={() => deletion.ask(data)}
          deleting={!!deletion.deleting}
        />
      ) : (
        <BackButton to="/patients">{t("patients.all")}</BackButton>
      )}
      {data && editing && (
        <EditPatientDialog
          patient={data}
          onClose={() => {
            setEditing(false)
            if (location.state?.edit)
              navigate(".", { replace: true, state: null })
          }}
        />
      )}
      <DeletePatientDialog deletion={deletion} />
    </div>
  )
}

function PatientDetail({
  patient,
  onEdit,
  onDelete,
  deleting,
}: {
  patient: Patient
  onEdit: () => void
  onDelete: () => void
  deleting: boolean
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const roster = useRoster()
  const soldier = roster.data?.find((p) => p.id === patient.militaryId)

  const history = usePatientHistory(patient.id)
  const appointments = history.data?.appointments ?? []
  const visits = history.data?.visits ?? []
  const { upcoming, past } = buildTimeline(appointments, visits)
  const waiting = visits.find((v) => isActive(v.status))
  const position = useQueuePosition(waiting)
  const expected = waiting
    ? undefined
    : upcoming.find((item) => isToday(item.at))?.appointment

  const [dialog, setDialog] = useState<DialogState>()
  const [cancelling, setCancelling] = useState<HistoryAppointment>()
  const [takingOff, setTakingOff] = useState<HistoryVisit>()
  const [busy, setBusy] = useState(false)
  const name = fullName(patient)

  async function act(path: string, success: string) {
    setBusy(true)
    try {
      await api(path, {})
      for (const key of ["appointments", "queue", "intake-history"])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(success)
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  const actions: AppointmentActions = {
    busy,
    onCheckIn: (a) =>
      void act(
        `appointments/${a.id}/check-in`,
        t("intake.toast.checkedIn", { name })
      ),
    onNoShow: (a) =>
      void act(
        `appointments/${a.id}/no-show`,
        t("intake.toast.noShow", { name })
      ),
    onReschedule: (a) => setDialog({ mode: "appointments", editing: a }),
    onCancel: setCancelling,
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackButton to="/patients">{t("patients.all")}</BackButton>
        {!patient.diedAt && (
          <Button
            size="lg"
            variant="outline"
            onClick={() => setDialog({ mode: "appointments" })}
          >
            <CalendarPlus />
            {t("patients.profile.bookAppointment")}
          </Button>
        )}
      </div>

      {patient.diedAt && (
        <div className="flex flex-col gap-0.5 rounded-2xl border p-4">
          <span className="font-semibold">{t("patients.died.title")}</span>
          <span className="text-sm text-muted-foreground">
            {t("patients.died.hint", {
              date: new Intl.DateTimeFormat(undefined, {
                timeZone: "Africa/Kigali",
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(patient.diedAt)),
            })}
          </span>
        </div>
      )}
      {patient.unidentified && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-gold/50 bg-brand-gold/10 p-4">
          <div className="flex flex-col gap-0.5">
            <span className="font-semibold">
              {t("patients.identify.notice")}
            </span>
            <span className="text-sm text-muted-foreground">
              {t("patients.identify.noticeHint")}
            </span>
          </div>
          <Button onClick={onEdit}>{t("patients.identify.complete")}</Button>
        </div>
      )}

      <div className="flex flex-wrap items-start gap-6">
        <aside className="flex max-w-96 min-w-0 flex-[1_1_340px] flex-col gap-4">
          <IdCard
            patient={patient}
            soldier={soldier}
            deleting={deleting}
            onDelete={onDelete}
          />
          <ReachCard patient={patient} onEdit={onEdit} />
          <HealthCard patientId={patient.id} name={name} />
          {history.data && (
            <RecordCard
              patient={patient}
              appointments={appointments.length}
              visits={visits.length}
              missed={appointments.filter((a) => a.status === "no-show").length}
            />
          )}
        </aside>

        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-5">
          {history.error && <ErrorNote>{errorText(history.error)}</ErrorNote>}
          {history.isPending ? (
            <p role="status" className="text-sm text-muted-foreground">
              {t("patients.history.loading")}
            </p>
          ) : (
            history.data && (
              <>
                {!patient.diedAt && (
                  <NowCard
                    waiting={waiting}
                    expected={expected}
                    position={position}
                    actions={actions}
                    onTakeOff={setTakingOff}
                    onWalkIn={() => setDialog({ mode: "queue" })}
                  />
                )}
                <CareTimeline
                  upcoming={upcoming}
                  past={past}
                  actions={actions}
                />
              </>
            )
          )}
        </div>
      </div>

      {dialog && (
        <IntakeFormDialog
          mode={dialog.mode}
          open
          onOpenChange={(open) => !open && setDialog(undefined)}
          patient={{ id: patient.id, name, number: patient.number }}
          editing={dialog.editing}
        />
      )}
      <DeleteConfirmationDialog
        open={!!cancelling}
        onOpenChange={(open) => !open && setCancelling(undefined)}
        onConfirm={() =>
          cancelling &&
          void act(
            `appointments/${cancelling.id}/cancel`,
            t("intake.toast.cancelled", { name })
          )
        }
        title={t("intake.cancelAppointment")}
        description={t("intake.cancelBody", { name })}
        confirmLabel={t("intake.confirmCancel")}
        dismissLabel={t("intake.keep")}
      />
      <DeleteConfirmationDialog
        open={!!takingOff}
        onOpenChange={(open) => !open && setTakingOff(undefined)}
        onConfirm={() =>
          takingOff &&
          void act(
            `queue/${takingOff.id}/cancel`,
            t("intake.toast.cancelled", { name })
          )
        }
        title={t("intake.cancelQueue")}
        description={t("intake.cancelBody", { name })}
        confirmLabel={t("intake.confirmCancel")}
        dismissLabel={t("intake.keep")}
      />
    </>
  )
}
