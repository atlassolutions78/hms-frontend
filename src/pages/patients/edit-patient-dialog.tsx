import { useRef, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { CirclePlus, Copy, X } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ErrorNote, Field } from "@/components/field"
import { TelephoneFields, type Telephone } from "@/components/telephone-fields"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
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
import { DatePicker } from "@/components/date-picker"
import { OptionSelect } from "@/components/option-select"
import { ApiError, api, errorText, type Patient } from "@/lib/hms-api"
import {
  ageOnDate,
  fullName,
  joinTelephone,
  kigaliDate,
  patientNumber,
  splitTelephone,
} from "@/lib/patients"
import { bloodGroupLabel, rankLabel } from "@/lib/roster"
import { getInitials } from "@/lib/utils"

type Contact = { key: number; phone: Telephone; relationship: string }

/**
 * Editing a patient, as a popup like registering. Who the patient is comes
 * from the military roster (mms) and is only shown here: it is changed in
 * mms. The hospital keeps, and edits here, how to reach them: their phone,
 * address and emergency contacts.
 */
export function EditPatientDialog({
  patient,
  onClose,
}: {
  patient: Patient
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const originalPhone = splitTelephone(patient.phone ?? undefined)
  const [phone, setPhone] = useState<Telephone>(originalPhone)
  const [address, setAddress] = useState(patient.address ?? "")
  const initialContacts = patient.emergencyContacts ?? []
  // Keys for contacts added later start after the ones loaded here.
  const nextKey = useRef(initialContacts.length)
  const [contacts, setContacts] = useState<Contact[]>(() =>
    initialContacts.map((contact, index) => ({
      key: index,
      phone: splitTelephone(contact.phone),
      relationship: contact.relationship,
    }))
  )
  // A patient brought in before anyone knew who they were: their identity
  // is entered here once known (the name was a placeholder, the date of
  // birth a guess, so both start empty).
  const identifying = !!patient.unidentified
  const [firstName, setFirstName] = useState("")
  const [middleName, setMiddleName] = useState("")
  const [lastName, setLastName] = useState("")
  const [sex, setSex] = useState(patient.sex ?? "")
  const [dateOfBirth, setDateOfBirth] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [duplicate, setDuplicate] = useState<{
    matches: Patient[]
    details: object
  }>()
  const name = [rankLabel(patient.rank), fullName(patient)]
    .filter(Boolean)
    .join(" ")

  async function save(details: object, confirmDuplicate = false) {
    setPending(true)
    setError("")
    try {
      const saved = await api<Patient>(
        `patients/${patient.id}`,
        { ...details, confirmDuplicate },
        "PATCH"
      )
      queryClient.setQueryData(["patient", saved.id], saved)
      for (const key of ["patients", "appointments", "queue"])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(t("patients.toast.saved", { name }))
      onClose()
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409 && cause.matches)
        setDuplicate({ matches: cause.matches, details })
      else setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setDuplicate(undefined)
    const fullPhone = joinTelephone(phone.region, phone.digits)
    const phoneEdited =
      phone.region !== originalPhone.region ||
      phone.digits !== originalPhone.digits
    const emergencyContacts = contacts.map((contact) => ({
      phone: joinTelephone(contact.phone.region, contact.phone.digits),
      relationship: contact.relationship.trim(),
    }))
    if (
      (fullPhone && fullPhone.length > 16) ||
      emergencyContacts.some(
        (contact) =>
          !contact.phone || contact.phone.length > 16 || !contact.relationship
      )
    ) {
      setError(t("patients.phoneError"))
      return
    }
    if (identifying && (!firstName.trim() || !lastName.trim() || !sex)) {
      setError(t("patients.civilian.required"))
      return
    }
    const identity = identifying
      ? {
          identified: true,
          firstName: firstName.trim(),
          middleName: middleName.trim() || null,
          lastName: lastName.trim(),
          gender: sex,
          dateOfBirth: dateOfBirth || null,
        }
      : {}
    // Only the hospital's fields: anything from mms is never sent.
    void save({
      ...identity,
      phone: phoneEdited ? (fullPhone ?? null) : patient.phone,
      address: address.trim() || null,
      emergencyContacts,
    })
  }

  // The patient turned out to be already registered: their temporary
  // record joins the existing one.
  async function merge(into: Patient) {
    setPending(true)
    setError("")
    try {
      await api(`patients/${patient.id}/merge`, { intoId: into.id })
      queryClient.clear()
      toast.success(t("patients.merge.done", { name: fullName(into) }))
      onClose()
      navigate(`/patients/${into.id}`, { replace: true })
    } catch (cause) {
      setError(errorText(cause))
      setPending(false)
    }
  }

  const setContact = (key: number, changes: Partial<Contact>) =>
    setContacts((current) =>
      current.map((c) => (c.key === key ? { ...c, ...changes } : c))
    )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {identifying ? t("patients.identify.title") : t("patients.edit")}
          </DialogTitle>
          <DialogDescription>
            {identifying
              ? t("patients.identify.intro")
              : patient.militaryId !== undefined
                ? t("patients.editIntro")
                : t("patients.editIntroCivilian")}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-5"
          onSubmit={submit}
          onChange={() => setDuplicate(undefined)}
        >
          {identifying ? (
            <section className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">
                {t("patients.civilian.identity")}
              </h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label={t("patients.field.firstName")} required>
                  <Input
                    maxLength={100}
                    value={firstName}
                    onChange={(event) => setFirstName(event.target.value)}
                  />
                </Field>
                <Field label={t("patients.field.middleName")}>
                  <Input
                    maxLength={100}
                    value={middleName}
                    onChange={(event) => setMiddleName(event.target.value)}
                  />
                </Field>
                <Field label={t("patients.field.lastName")} required>
                  <Input
                    maxLength={100}
                    value={lastName}
                    onChange={(event) => setLastName(event.target.value)}
                  />
                </Field>
                <Field label={t("patients.field.gender")} required>
                  <OptionSelect
                    value={sex}
                    placeholder={t("patients.gender.select")}
                    options={["Male", "Female"].map((value) => ({
                      value,
                      label: t(`patients.gender.${value}`),
                    }))}
                    onChange={setSex}
                  />
                </Field>
                <Field label={t("patients.field.dateOfBirth")}>
                  <DatePicker
                    range="birth"
                    clearable
                    value={dateOfBirth}
                    onChange={setDateOfBirth}
                  />
                </Field>
              </div>
            </section>
          ) : (
            <MilitarySummary patient={patient} name={name} />
          )}

          <section className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">
              {t("patients.contactDetails")}
            </h3>
            <TelephoneFields value={phone} onChange={setPhone} />
            <Field label={t("patients.field.address")}>
              <Input
                value={address}
                onChange={(event) => setAddress(event.target.value)}
              />
            </Field>
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">
                {t("patients.contacts.title")}
              </h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setDuplicate(undefined)
                  setContacts([
                    ...contacts,
                    {
                      key: nextKey.current++,
                      phone: { region: "CD", digits: "" },
                      relationship: "",
                    },
                  ])
                }}
              >
                <CirclePlus />
                {t("patients.contacts.add")}
              </Button>
            </div>
            {contacts.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {t("patients.contacts.none")}
              </p>
            )}
            {contacts.map((contact, index) => (
              <fieldset
                key={contact.key}
                className="flex flex-col gap-3 rounded-2xl border p-4"
              >
                <div className="flex items-center justify-between">
                  <legend className="text-sm font-medium">
                    {t("patients.contacts.item", { n: index + 1 })}
                  </legend>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setDuplicate(undefined)
                      setContacts(contacts.filter((c) => c.key !== contact.key))
                    }}
                  >
                    <X />
                    {t("patients.contacts.remove")}
                  </Button>
                </div>
                <TelephoneFields
                  required
                  value={contact.phone}
                  onChange={(value) =>
                    setContact(contact.key, { phone: value })
                  }
                />
                <Field label={t("patients.contacts.relationship")} required>
                  <Input
                    required
                    maxLength={100}
                    value={contact.relationship}
                    onChange={(event) =>
                      setContact(contact.key, {
                        relationship: event.target.value,
                      })
                    }
                  />
                </Field>
              </fieldset>
            ))}
          </section>

          {error && <ErrorNote>{error}</ErrorNote>}
          {duplicate && (
            <div className="flex flex-col gap-3 rounded-2xl border border-brand-gold/50 bg-brand-gold/10 p-4">
              <div className="flex items-center gap-2 font-semibold">
                <Copy className="size-4" />
                {t("patients.duplicate.title")}
              </div>
              <p className="text-sm text-muted-foreground">
                {t(
                  identifying
                    ? "patients.merge.body"
                    : "patients.duplicate.body"
                )}
              </p>
              <ul className="flex flex-col gap-1 text-sm">
                {duplicate.matches.map((match) => (
                  <li
                    key={match.id}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <Link
                      to={`/patients/${match.id}`}
                      onClick={onClose}
                      className="text-primary hover:underline dark:text-foreground"
                    >
                      <span className="font-mono text-xs">
                        {patientNumber(match.number)}
                      </span>{" "}
                      · {fullName(match)}
                    </Link>
                    {identifying && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={pending}
                        onClick={() => void merge(match)}
                      >
                        {t("patients.merge.action")}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                variant="outline"
                className="w-fit"
                disabled={pending}
                onClick={() => void save(duplicate.details, true)}
              >
                {t("patients.duplicate.saveAnyway")}
              </Button>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending || !!duplicate}>
              {pending ? t("common.saving") : t("patients.savePatient")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Who the patient is, from mms: read-only here. */
function MilitarySummary({
  patient,
  name,
}: {
  patient: Patient
  name: string
}) {
  const { t } = useTranslation()
  const age = patient.dateOfBirth
    ? ageOnDate(patient.dateOfBirth, kigaliDate())
    : undefined
  const ageAndGender = [
    age !== undefined && t("roster.age", { count: age }),
    patient.sex &&
      t(`patients.gender.${patient.sex}`, { defaultValue: patient.sex }),
  ]
    .filter(Boolean)
    .join(" · ")
  const details: [string, string | undefined][] = [
    [t("roster.serviceNumber"), patient.serviceNumber],
    [t("roster.rank"), rankLabel(patient.rank)],
    [t("roster.unit"), patient.unit],
    [t("roster.bloodGroup"), bloodGroupLabel(patient.bloodGroup)],
    [t("patients.field.dateOfBirth"), patient.dateOfBirth],
    [t("roster.ageGender"), ageAndGender],
  ]
  return (
    <div className="rounded-2xl border bg-muted/40 p-4">
      <div className="flex items-center gap-3">
        <Avatar shape="square" className="h-10 w-10">
          <AvatarFallback>{getInitials(fullName(patient))}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{name}</p>
          <p className="font-mono text-xs text-muted-foreground">
            {patientNumber(patient.number)}
          </p>
        </div>
        {patient.militaryId !== undefined && (
          <span className="max-w-40 text-right text-xs text-muted-foreground">
            {t("roster.lockedHint")}
          </span>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-medium">{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
