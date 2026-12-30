import { Copy, Lock, MapPin, MoreHorizontal, Phone, Trash2 } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { Patient } from "@/lib/hms-api"
import {
  ageOnDate,
  formatKigaliDate,
  fullName,
  kigaliDate,
  patientNumber,
} from "@/lib/patients"
import { type RosterPerson, bloodGroupLabel, rankLabel } from "@/lib/roster"

/** "EN" for Esther Nyirahabimana. */
function initials(patient: Patient) {
  return (patient.firstName[0] ?? "") + (patient.lastName[0] ?? "")
}

/** The dark card at the top of the record: who the patient is, at a glance,
 *  styled like a service ID. */
export function IdCard({
  patient,
  soldier,
  deleting,
  onDelete,
}: {
  patient: Patient
  /** Their roster entry in mms, when they're a soldier. */
  soldier?: RosterPerson
  deleting: boolean
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const number = patientNumber(patient.number)
  const age = ageOnDate(patient.dateOfBirth ?? "", kigaliDate())
  const sex = patient.sex
    ? t(`patients.sexShort.${patient.sex}`, { defaultValue: patient.sex })
    : undefined
  const rank = rankLabel(patient.rank)
  const service =
    soldier &&
    t(`roster.serviceStatusValue.${soldier.serviceStatus}`, {
      defaultValue: soldier.serviceStatus,
    })
  const facts = [
    {
      label: t("roster.bloodGroup"),
      value: bloodGroupLabel(patient.bloodGroup),
    },
    {
      label: t("patients.card.age"),
      // An unidentified patient's age was guessed at the door.
      value:
        patient.unidentified && age !== undefined
          ? t("patients.identify.aboutAge", { age })
          : age,
    },
    { label: t("patients.card.sex"), value: sex },
  ]

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(number)
      toast.success(t("patients.copied", { number }))
    } catch {
      toast.error(t("patients.copyFailed"))
    }
  }

  return (
    <section
      aria-label={t("patients.card.label")}
      className="overflow-hidden rounded-3xl bg-sidebar text-sidebar-foreground"
    >
      <div className="h-2 bg-brand-gold" />
      <div className="flex flex-col gap-4.5 p-5.5 pb-4.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-[0.12em] text-sidebar-foreground/75 uppercase">
            {t("patients.card.title", { number })}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="rounded-full border border-sidebar-foreground/20 text-sidebar-foreground hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground"
                  aria-label={t("patients.moreActions")}
                />
              }
            >
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => void copyNumber()}>
                <Copy className="mr-2 h-4 w-4" />
                {t("patients.copyNumber")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={deleting}
                onClick={onDelete}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                {deleting ? t("patients.deleting") : t("patients.delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="flex items-center gap-4">
          <div
            aria-hidden="true"
            className="flex size-17 shrink-0 items-center justify-center rounded-2xl bg-brand-gold text-2xl font-bold text-brand-ink"
          >
            {initials(patient)}
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            {(rank || service) && (
              <span className="text-xs font-semibold text-sidebar-foreground/75">
                {[rank, service].filter(Boolean).join(" · ")}
              </span>
            )}
            <h1 className="text-xl leading-tight font-semibold">
              {fullName(patient)}
            </h1>
            {(patient.serviceNumber || patient.unit) && (
              <span className="text-sm text-sidebar-foreground/75">
                {[patient.serviceNumber, patient.unit]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-2">
          {facts.map((fact) => (
            <div
              key={fact.label}
              className="flex flex-col gap-0.5 rounded-2xl bg-sidebar-foreground/8 px-3 py-2.5"
            >
              <dt className="text-[11px] text-sidebar-foreground/75">
                {fact.label}
              </dt>
              <dd className="text-xl font-bold">
                {fact.value ?? t("common.none")}
              </dd>
            </div>
          ))}
        </dl>

        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-sidebar-foreground/12 pt-3.5 text-xs text-sidebar-foreground/75">
          {patient.dateOfBirth && !patient.unidentified && (
            <span>
              {t("patients.card.born", {
                date: formatKigaliDate(patient.dateOfBirth),
              })}
            </span>
          )}
          {soldier?.healthStatus && (
            <span>
              {t("roster.healthStatus")}:{" "}
              <span className="font-semibold text-sidebar-foreground">
                {t(`roster.healthStatusValue.${soldier.healthStatus}`, {
                  defaultValue: soldier.healthStatus,
                })}
              </span>
            </span>
          )}
          {patient.militaryId !== undefined && (
            <span className="inline-flex items-center gap-1">
              <Lock className="size-3" aria-hidden="true" />
              mms
            </span>
          )}
        </div>
      </div>
    </section>
  )
}

function ContactLine({
  icon: Icon,
  value,
  label,
}: {
  icon: typeof Phone
  value?: string
  label: string
}) {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-primary">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-medium break-words">
          {value || t("common.none")}
        </span>
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
    </div>
  )
}

/** Phone, address and who to call in an emergency. */
export function ReachCard({
  patient,
  onEdit,
}: {
  patient: Patient
  onEdit: () => void
}) {
  const { t } = useTranslation()
  const contacts = patient.emergencyContacts ?? []
  return (
    <Card>
      <CardContent className="flex flex-col gap-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">{t("patients.reach")}</h2>
          <Button variant="link" className="h-auto px-0" onClick={onEdit}>
            {t("common.edit")}
          </Button>
        </div>
        <ContactLine
          icon={Phone}
          value={patient.phone}
          label={t("patients.field.phone")}
        />
        <ContactLine
          icon={MapPin}
          value={patient.address}
          label={t("patients.field.address")}
        />
        {patient.email && (
          <p className="text-sm">
            <span className="text-muted-foreground">
              {t("patients.field.email")}:
            </span>{" "}
            {patient.email}
          </p>
        )}
        <div className="flex flex-col gap-2 rounded-2xl border bg-background p-3.5">
          <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            {t("patients.emergency")}
          </span>
          {contacts.map((contact, index) => (
            <div key={index} className="flex items-center gap-3">
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-medium">
                  {contact.relationship}
                </span>
                <span className="text-sm text-muted-foreground">
                  {contact.phone}
                </span>
              </div>
              <Button
                size="icon-lg"
                className="size-11 rounded-full"
                nativeButton={false}
                render={<a href={`tel:${contact.phone}`} />}
                aria-label={t("patients.call", { who: contact.relationship })}
              >
                <Phone />
              </Button>
            </div>
          ))}
          {patient.emergencyContact && (
            <p className="text-sm">{patient.emergencyContact}</p>
          )}
          {!contacts.length && !patient.emergencyContact && (
            <p className="text-sm text-muted-foreground">
              {t("patients.contacts.none")}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

/** How many bookings, visits and misses so far, and where the record
 *  comes from. */
export function RecordCard({
  patient,
  appointments,
  visits,
  missed,
}: {
  patient: Patient
  appointments: number
  visits: number
  missed: number
}) {
  const { t } = useTranslation()
  const counts = [
    { label: t("patients.tabs.appointments"), value: appointments },
    { label: t("patients.tabs.visits"), value: visits },
    { label: t("patients.glance.missed"), value: missed },
  ]
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <h2 className="text-[15px] font-semibold">{t("patients.record")}</h2>
        <dl className="grid grid-cols-3 gap-2 text-center">
          {counts.map((count) => (
            <div key={count.label} className="flex flex-col-reverse gap-0.5">
              <dt className="text-xs text-muted-foreground">{count.label}</dt>
              <dd className="text-2xl font-bold">{count.value}</dd>
            </div>
          ))}
        </dl>
        <p className="border-t pt-3 text-xs text-muted-foreground">
          {t("patients.registeredOn", {
            date: formatKigaliDate(patient.createdAt),
          })}
          {patient.militaryId !== undefined && <> · {t("patients.mmsHint")}</>}
        </p>
      </CardContent>
    </Card>
  )
}
