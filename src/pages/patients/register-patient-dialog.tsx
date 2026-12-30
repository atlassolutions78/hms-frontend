import { useMemo, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { Copy } from "lucide-react"
import { DatePicker } from "@/components/date-picker"
import { ErrorNote, Field } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { TelephoneFields, type Telephone } from "@/components/telephone-fields"
import { ApiError, api, errorText, type Patient } from "@/lib/hms-api"
import { fullName, joinTelephone, patientNumber } from "@/lib/patients"
import { BLOOD_GROUPS, nameWithRank, useRoster } from "@/lib/roster"
import { RosterPreview } from "./roster-preview"

/**
 * Register Patient, for one of two kinds of patient:
 * - a soldier, found on the military roster (mms) and registered from it.
 *   Who they are, their rank, unit and blood group all come from the
 *   roster; nothing about them is typed in here.
 * - a civilian (family, staff, others), not on the roster: their details
 *   are typed in by hand.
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
        <RegisterBody onOpenChange={onOpenChange} />
      </DialogContent>
    </Dialog>
  )
}

type Kind = "military" | "civilian"

function RegisterBody({
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const [kind, setKind] = useState<Kind>("military")
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("patients.register")}</DialogTitle>
        <DialogDescription>
          {kind === "military"
            ? t("roster.registerIntro")
            : t("patients.civilianIntro")}
        </DialogDescription>
      </DialogHeader>
      <div
        role="group"
        aria-label={t("patients.kind.label")}
        className="grid h-10 grid-cols-2 items-center gap-0.5 rounded-full bg-muted p-1 ring-1 ring-border"
      >
        {(["military", "civilian"] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={kind === option}
            onClick={() => setKind(option)}
            className={`h-8 rounded-full px-3 text-sm font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none ${
              kind === option
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:bg-background/60"
            }`}
          >
            {t(`patients.kind.${option}`)}
          </button>
        ))}
      </div>
      {kind === "military" ? (
        <MilitaryForm onOpenChange={onOpenChange} />
      ) : (
        <CivilianForm onOpenChange={onOpenChange} />
      )}
    </>
  )
}

function MilitaryForm({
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

/** A civilian, typed in by hand: no roster to read them from. */
function CivilianForm({
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [firstName, setFirstName] = useState("")
  const [middleName, setMiddleName] = useState("")
  const [lastName, setLastName] = useState("")
  const [sex, setSex] = useState("")
  const [dateOfBirth, setDateOfBirth] = useState("")
  const [bloodGroup, setBloodGroup] = useState("")
  const [phone, setPhone] = useState<Telephone>({ region: "CD", digits: "" })
  const [address, setAddress] = useState("")
  const [contactPhone, setContactPhone] = useState<Telephone>({
    region: "CD",
    digits: "",
  })
  const [relationship, setRelationship] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [duplicate, setDuplicate] = useState<{
    matches: Patient[]
    details: object
  }>()

  async function save(details: object, confirmDuplicate = false) {
    setPending(true)
    setError("")
    try {
      const patient = await api<Patient>("patients", {
        ...details,
        confirmDuplicate,
      })
      queryClient.setQueryData(["patient", patient.id], patient)
      for (const key of ["patients", "dashboard"])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(
        t("roster.registered", {
          name: fullName(patient),
          number: patientNumber(patient.number),
        })
      )
      onOpenChange(false)
      navigate(`/patients/${patient.id}`)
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
    if (!firstName.trim() || !lastName.trim() || !sex) {
      setError(t("patients.civilian.required"))
      return
    }
    const fullPhone = joinTelephone(phone.region, phone.digits)
    const contact = joinTelephone(contactPhone.region, contactPhone.digits)
    if (
      (fullPhone && fullPhone.length > 16) ||
      (contact && contact.length > 16) ||
      !!contact !== !!relationship.trim()
    ) {
      setError(t("patients.phoneError"))
      return
    }
    void save({
      firstName: firstName.trim(),
      middleName: middleName.trim() || undefined,
      lastName: lastName.trim(),
      gender: sex,
      dateOfBirth: dateOfBirth || undefined,
      bloodGroup: bloodGroup || undefined,
      phone: fullPhone,
      address: address.trim() || undefined,
      emergencyContacts: contact
        ? [{ phone: contact, relationship: relationship.trim() }]
        : [],
    })
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={submit}
      onChange={() => setDuplicate(undefined)}
    >
      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">
          {t("patients.civilian.identity")}
        </h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t("patients.field.firstName")} required>
            <Input
              required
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
              required
              maxLength={100}
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
            />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t("patients.field.gender")} required>
            <OptionSelect
              value={sex}
              onChange={(value) => {
                setSex(value)
                setDuplicate(undefined)
              }}
              placeholder={t("patients.gender.select")}
              options={["Male", "Female"].map((value) => ({
                value,
                label: t(`patients.gender.${value}`),
              }))}
            />
          </Field>
          <Field label={t("patients.field.dateOfBirth")}>
            <DatePicker
              range="birth"
              clearable
              value={dateOfBirth}
              onChange={(value) => {
                setDateOfBirth(value)
                setDuplicate(undefined)
              }}
            />
          </Field>
          <Field label={t("roster.bloodGroup")}>
            <OptionSelect
              value={bloodGroup}
              onChange={setBloodGroup}
              placeholder={t("patients.civilian.unknown")}
              options={BLOOD_GROUPS.map(({ label, value }) => ({
                value,
                label,
              }))}
            />
          </Field>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">
          {t("patients.contactDetails")}
        </h3>
        <TelephoneFields value={phone} onChange={setPhone} />
        <Field label={t("patients.field.address")}>
          <Input
            maxLength={200}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
        </Field>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">
          {t("patients.contacts.title")}
        </h3>
        <TelephoneFields value={contactPhone} onChange={setContactPhone} />
        <Field label={t("patients.contacts.relationship")}>
          <Input
            maxLength={100}
            value={relationship}
            onChange={(event) => setRelationship(event.target.value)}
          />
        </Field>
      </section>

      {error && <ErrorNote>{error}</ErrorNote>}
      {duplicate && (
        <div className="flex flex-col gap-3 rounded-2xl border border-brand-gold/50 bg-brand-gold/10 p-4">
          <div className="flex items-center gap-2 font-semibold">
            <Copy className="size-4" />
            {t("patients.duplicate.title")}
          </div>
          <p className="text-sm text-muted-foreground">
            {t("patients.civilian.duplicateBody")}
          </p>
          <ul className="flex flex-col gap-1 text-sm">
            {duplicate.matches.map((match) => (
              <li key={match.id}>
                <Link
                  to={`/patients/${match.id}`}
                  onClick={() => onOpenChange(false)}
                  className="text-primary hover:underline dark:text-foreground"
                >
                  <span className="font-mono text-xs">
                    {patientNumber(match.number)}
                  </span>{" "}
                  · {fullName(match)}
                </Link>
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
            {t("patients.duplicate.create")}
          </Button>
        </div>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
        >
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={pending || !!duplicate}>
          {pending ? t("common.saving") : t("patients.register")}
        </Button>
      </DialogFooter>
    </form>
  )
}
