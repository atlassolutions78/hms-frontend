import { useTranslation } from "react-i18next"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { ageOnDate, kigaliDate } from "@/lib/patients"
import {
  bloodGroupLabel,
  emergencyContactLine,
  rankLabel,
  type RosterPerson,
} from "@/lib/roster"
import { getInitials } from "@/lib/utils"

// A soldier at a glance, before they're registered: who they are, what's
// medically useful, and who to call. Only what the roster sends.
// mms-frontend's DSS PatientPreview, for HMS.

function Detail({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-medium">{value || "—"}</p>
    </div>
  )
}

export function RosterPreview({ person }: { person: RosterPerson }) {
  const { t } = useTranslation()
  const age = person.dateOfBirth
    ? ageOnDate(person.dateOfBirth, kigaliDate())
    : undefined
  const ageAndGender = [
    age !== undefined && t("roster.age", { count: age }),
    person.gender && t(`roster.gender.${person.gender}`),
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <div className="rounded-md border bg-muted/40 p-3">
      <div className="flex items-center gap-3">
        <Avatar shape="square" className="h-10 w-10">
          <AvatarFallback>{getInitials(person.name)}</AvatarFallback>
        </Avatar>
        <div>
          <p className="text-sm font-medium">{person.name}</p>
          <p className="text-xs text-muted-foreground">
            {rankLabel(person.rank)} · {person.unit || "—"}
          </p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
        <Detail
          label={t("roster.serviceNumber")}
          value={person.serviceNumber}
        />
        <Detail label={t("roster.rank")} value={rankLabel(person.rank)} />
        <Detail
          label={t("roster.bloodGroup")}
          value={bloodGroupLabel(person.bloodGroup)}
        />
        <Detail label={t("roster.ageGender")} value={ageAndGender} />
        <Detail
          label={t("roster.healthStatus")}
          value={
            person.healthStatus &&
            t(`roster.healthStatusValue.${person.healthStatus}`, {
              defaultValue: person.healthStatus,
            })
          }
        />
        <Detail label={t("roster.unit")} value={person.unit} />
        <Detail
          label={t("roster.serviceStatus")}
          value={t(`roster.serviceStatusValue.${person.serviceStatus}`, {
            defaultValue: person.serviceStatus,
          })}
        />
        <Detail label={t("patients.field.phone")} value={person.phone} />
        <div className="col-span-2 sm:col-span-3">
          <Detail
            label={t("roster.emergencyContact")}
            value={emergencyContactLine(person.nextOfKin)}
          />
        </div>
      </div>
    </div>
  )
}
