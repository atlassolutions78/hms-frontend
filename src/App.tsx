import { useEffect, useRef, useState, type FormEvent } from "react"
import {
  AlertCircle,
  ArrowRight,
  CirclePlus,
  ClipboardList,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  Pencil,
  Search,
  Trash2,
  UserRound,
  UsersRound,
} from "lucide-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useNavigate,
  useParams,
} from "react-router"

import {
  ApiError,
  api,
  errorText,
  patientNumber,
  type Patient,
} from "@/lib/hms-api"
import { callingCodes } from "@/lib/calling-codes"
import { Intake } from "./Intake"
import "./workspace.css"

type Staff = { name: string; role: string }
const groups = [
  [
    "Workspace",
    ["Dashboard", "Patient Management", "Appointments", "Patient Queue"],
  ],
  [
    "Clinical care",
    [
      "Outpatient Department (OPD)",
      "Inpatient Department (IPD)",
      "Nursing",
      "Wards and Beds",
      "Laboratory",
      "Radiology",
      "Pharmacy",
    ],
  ],
  [
    "Operations",
    [
      "Billing and Payments",
      "Insurance",
      "Inventory",
      "Procurement",
      "Staff Management",
      "Reports and Analytics",
    ],
  ],
  [
    "Administration",
    ["Users and Permissions", "Hospital Settings", "Audit Logs"],
  ],
] as const

const fields = [
  ["firstName", "First name", "text", true],
  ["middleName", "Middle name", "text", false],
  ["lastName", "Last name", "text", true],
  ["dateOfBirth", "Date of birth", "date", false],
  ["address", "Address", "text", false],
] as const

function modulePath(name: string) {
  if (name === "Dashboard") return "/"
  if (name === "Patient Management") return "/patients"
  if (name === "Appointments") return "/appointments"
  if (name === "Patient Queue") return "/queue"
  return `/modules/${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-$/, "")}`
}

function Brand() {
  return (
    <div className="hms-brand">
      <HeartPulse aria-hidden="true" />
      <span>
        Hospital Management
        <span className="hms-brand-sub">Staff workspace</span>
      </span>
    </div>
  )
}

function Message({ children }: { children: string }) {
  return (
    <p className="hms-error" role="alert">
      <AlertCircle size={16} /> {children}
    </p>
  )
}

function Login({ onLogin }: { onLogin: (staff: Staff) => void }) {
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError("")
    try {
      onLogin(
        await api<Staff>(
          "session",
          Object.fromEntries(new FormData(event.currentTarget))
        )
      )
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="hms-login">
      <section className="hms-login-brand">
        <Brand />
        <h1>Hospital Management System</h1>
      </section>
      <section className="hms-login-content">
        <form className="hms-login-form" onSubmit={login}>
          <h2>Staff sign in</h2>
          <p>Use your hospital staff account.</p>
          <label>
            Email
            <input name="email" type="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          {error && <Message>{error}</Message>}
          <button className="hms-primary" disabled={pending}>
            {pending ? "Signing in…" : "Sign in"} <ArrowRight size={16} />
          </button>
        </form>
      </section>
    </main>
  )
}

function Dashboard({ registry }: { registry: boolean }) {
  const { data, error, isPending } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () =>
      api<{ registeredPatients: number; registrationsToday: number }>(
        "dashboard"
      ),
  })
  return (
    <>
      <header className="hms-page-title">
        <div>
          <h1>Dashboard</h1>
          <p>Patient registration activity</p>
        </div>
        {registry && (
          <Link className="hms-primary" to="/patients/new">
            <CirclePlus size={17} /> Register patient
          </Link>
        )}
      </header>
      {error && <Message>{errorText(error)}</Message>}
      {isPending && <p role="status">Loading dashboard…</p>}
      {data && (
        <div className="hms-metrics">
          <article>
            <UsersRound size={21} />
            <p>Registered patients</p>
            <strong>{data.registeredPatients}</strong>
          </article>
          <article>
            <ClipboardList size={21} />
            <p>Registrations today</p>
            <strong>{data.registrationsToday}</strong>
          </article>
        </div>
      )}
    </>
  )
}

function useDeletePatient(onDeleted?: () => void) {
  const queryClient = useQueryClient()
  const [deleteError, setDeleteError] = useState("")
  const [deleting, setDeleting] = useState<string | null>(null)

  async function removePatient(patient: Patient) {
    if (
      !window.confirm(
        `Permanently delete ${patient.firstName} ${patient.lastName} (${patientNumber(patient.number)})?`
      )
    )
      return
    setDeleteError("")
    setDeleting(patient.id)
    try {
      await api(`patients/${patient.id}`, {}, "DELETE")
      void queryClient.invalidateQueries({ queryKey: ["patients"] })
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      queryClient.removeQueries({ queryKey: ["patient", patient.id] })
      onDeleted?.()
    } catch (cause) {
      setDeleteError(errorText(cause))
    } finally {
      setDeleting(null)
    }
  }

  return { deleteError, deleting, removePatient }
}

function PatientList() {
  const navigate = useNavigate()
  const { deleteError, deleting, removePatient } = useDeletePatient()
  const [draft, setDraft] = useState("")
  const [search, setSearch] = useState("")
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [suggestionSearch, setSuggestionSearch] = useState("")
  const typedSearch = draft.trim()

  useEffect(() => {
    if (!showSuggestions || !typedSearch) return
    const timer = window.setTimeout(() => setSuggestionSearch(typedSearch), 200)
    return () => window.clearTimeout(timer)
  }, [showSuggestions, typedSearch])

  const suggestionsEnabled =
    showSuggestions && !!typedSearch && typedSearch === suggestionSearch
  const suggestions = useQuery({
    queryKey: ["patients", suggestionSearch],
    queryFn: () =>
      api<Patient[]>(`patients?q=${encodeURIComponent(suggestionSearch)}`),
    enabled: suggestionsEnabled,
  })
  const { data, error, isPending } = useQuery({
    queryKey: ["patients", search],
    queryFn: () => api<Patient[]>(`patients?q=${encodeURIComponent(search)}`),
  })

  return (
    <>
      <header className="hms-page-title">
        <div>
          <h1>Patient management</h1>
          <p>Find a patient or register a new record.</p>
        </div>
        <Link className="hms-primary" to="/patients/new">
          <CirclePlus size={17} /> Register patient
        </Link>
      </header>
      <section className="hms-card">
        <form
          className="hms-search"
          onSubmit={(event) => {
            event.preventDefault()
            setSearch(typedSearch)
            setShowSuggestions(false)
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget))
              setShowSuggestions(false)
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.currentTarget.querySelector("input")?.focus()
              setShowSuggestions(false)
            }
          }}
        >
          <label>
            <Search size={18} />
            <input
              aria-label="Find patients"
              placeholder="Name, patient number, telephone, ID or date of birth"
              value={draft}
              onFocus={() => setShowSuggestions(true)}
              onChange={(event) => {
                setDraft(event.target.value)
                setShowSuggestions(true)
              }}
              autoComplete="off"
              maxLength={150}
            />
          </label>
          <button className="hms-secondary">Search</button>
          {(search || draft) && (
            <button
              className="hms-secondary"
              type="button"
              onClick={() => {
                setDraft("")
                setSearch("")
                setSuggestionSearch("")
                setShowSuggestions(false)
              }}
            >
              Clear
            </button>
          )}
          {suggestionsEnabled && (
            <div className="hms-patient-suggestions">
              {suggestions.isPending && <p role="status">Finding patients…</p>}
              {suggestions.isError && (
                <p role="status">{errorText(suggestions.error)}</p>
              )}
              {suggestions.data?.length === 0 && (
                <p role="status">No matching patients.</p>
              )}
              {!!suggestions.data?.length && (
                <ul aria-label="Matching patients">
                  {suggestions.data.slice(0, 6).map((patient) => (
                    <li key={patient.id}>
                      <Link to={`/patients/${patient.id}`}>
                        <span>
                          {[
                            patient.firstName,
                            patient.middleName,
                            patient.lastName,
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        </span>
                        <span>{patientNumber(patient.number)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </form>
        {deleteError && <Message>{deleteError}</Message>}
        {error && <Message>{errorText(error)}</Message>}
        {isPending && (
          <p className="hms-inset" role="status">
            Loading patients…
          </p>
        )}
        {data?.length === 0 && (
          <p className="hms-inset">
            {search ? "No matching patients." : "No patients registered yet."}
          </p>
        )}
        {!!data?.length && (
          <div className="hms-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Patient number</th>
                  <th>Date of birth</th>
                  <th>Telephone</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.map((patient) => (
                  <tr key={patient.id}>
                    <td>
                      <Link to={`/patients/${patient.id}`}>
                        {patient.firstName} {patient.lastName}
                      </Link>
                    </td>
                    <td>{patientNumber(patient.number)}</td>
                    <td>{patient.dateOfBirth ?? "—"}</td>
                    <td>{patient.phone ?? "—"}</td>
                    <td>
                      <div className="hms-patient-row-actions">
                        <button
                          type="button"
                          className="hms-secondary"
                          aria-label={`Edit ${patient.firstName} ${patient.lastName} (${patientNumber(patient.number)})`}
                          title="Edit patient"
                          onClick={() =>
                            navigate(`/patients/${patient.id}/edit`)
                          }
                        >
                          <Pencil size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="hms-secondary hms-danger"
                          aria-label={`Delete ${patient.firstName} ${patient.lastName} (${patientNumber(patient.number)})`}
                          title={
                            deleting === patient.id
                              ? "Deleting…"
                              : "Delete patient"
                          }
                          disabled={!!deleting}
                          onClick={() => void removePatient(patient)}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.length === 100 && (
              <p className="hms-inset">
                Showing up to 100 records. Search to narrow the list.
              </p>
            )}
          </div>
        )}
      </section>
    </>
  )
}

function kigaliDate() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Africa/Kigali",
  }).format()
}

function ageOnDate(birthDate: string, today: string) {
  if (!birthDate || birthDate > today) return undefined
  return (
    Number(today.slice(0, 4)) -
    Number(birthDate.slice(0, 4)) -
    Number(today.slice(5) < birthDate.slice(5))
  )
}

function splitTelephone(value = "") {
  const compact = value.trim().replace(/[\s().-]/g, "")
  const code = callingCodes.find(({ code }) => compact.startsWith(code))
  const digits = code ? compact.slice(code.code.length) : compact
  const region = code?.code === "+1" ? "US" : (code?.region ?? "RW")
  return { region, digits: /^\d+$/.test(digits) ? digits : "" }
}

function TelephoneFields({
  name,
  required = false,
  initialPhone,
}: {
  name: string
  required?: boolean
  initialPhone?: string
}) {
  const { region, digits } = splitTelephone(initialPhone)
  return (
    <div className="hms-phone-fields">
      <label>
        Country calling code
        <select name={name + "Country"} defaultValue={region}>
          {callingCodes.map(({ region, code, name }) => (
            <option key={region} value={region}>
              {name} ({code})
            </option>
          ))}
        </select>
      </label>
      <label>
        Telephone number
        <input
          name={name}
          type="tel"
          inputMode="numeric"
          pattern="[0-9]+"
          required={required}
          maxLength={14}
          defaultValue={digits}
        />
      </label>
    </div>
  )
}

function telephoneValue(data: FormData, name: string) {
  const digits = String(data.get(name) ?? "").trim()
  const code = callingCodes.find(
    ({ region }) => region === data.get(name + "Country")
  )?.code
  return digits && code ? code + digits : undefined
}

function EditPatient() {
  const { id } = useParams()
  const { data, error } = useQuery({
    queryKey: ["patient", id],
    queryFn: () => api<Patient>(`patients/${id}`),
  })
  if (error) return <Message>{errorText(error)}</Message>
  if (!data) return <p role="status">Loading patient profile…</p>
  return <Registration key={data.id} initial={data} />
}

function Registration({ initial }: { initial?: Patient }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [unidentified, setUnidentified] = useState(
    initial?.unidentified ?? false
  )
  const [dateOfBirth, setDateOfBirth] = useState(initial?.dateOfBirth ?? "")
  const initialContacts = initial?.emergencyContacts ?? []
  const [contacts, setContacts] = useState(() =>
    initialContacts.map((_, index) => index)
  )
  const nextContact = useRef(initialContacts.length)
  const back = initial ? `/patients/${initial.id}` : "/patients"
  const today = kigaliDate()
  const [duplicate, setDuplicate] = useState<{
    matches: Patient[]
    details: object
  }>()
  async function save(details: object, confirmDuplicate = false) {
    setPending(true)
    setError("")
    try {
      const patient = await api<Patient>(
        initial ? `patients/${initial.id}` : "patients",
        { ...details, confirmDuplicate },
        initial ? "PATCH" : "POST"
      )
      queryClient.setQueryData(["patient", patient.id], patient)
      void queryClient.invalidateQueries({ queryKey: ["queue"] })
      void queryClient.invalidateQueries({ queryKey: ["appointments"] })
      void queryClient.invalidateQueries({ queryKey: ["patients"] })
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      navigate(`/patients/${patient.id}`)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409 && cause.matches) {
        setDuplicate({ matches: cause.matches, details })
      } else setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setDuplicate(undefined)
    const form = new FormData(event.currentTarget)
    const details = Object.fromEntries(
      [...fields.map(([name]) => name), "gender"]
        .map((name) => [name, String(form.get(name) ?? "").trim() || null])
        .filter(
          ([name, value]) =>
            value !== null ||
            (initial && (name !== "dateOfBirth" || initial.dateOfBirth))
        )
    )
    const phone = telephoneValue(form, "phone")
    const originalPhone = splitTelephone(initial?.phone ?? undefined)
    const phoneWasEdited =
      form.get("phoneCountry") !== originalPhone.region ||
      form.get("phone") !== originalPhone.digits
    const emergencyContacts = contacts.map((id) => ({
      phone: telephoneValue(form, `contactPhone${id}`),
      relationship: String(form.get(`relationship${id}`) ?? "").trim(),
    }))
    if (
      (phone && phone.length > 16) ||
      emergencyContacts.some(
        ({ phone, relationship }) =>
          !phone || phone.length > 16 || !relationship
      )
    ) {
      setError(
        "Enter a telephone number of up to 15 digits including the country code, and a relationship for each emergency contact."
      )
      return
    }
    const legacyGender =
      initial?.sex &&
      !["Male", "Female", "Prefer not to say"].includes(initial.sex) &&
      details.gender === initial.sex
    void save({
      ...details,
      ...(legacyGender && { gender: undefined }),
      phone: initial && !phoneWasEdited ? initial.phone : (phone ?? null),
      emergencyContacts,
      ...(initial?.emergencyContact && {
        emergencyContact:
          String(form.get("emergencyContact") ?? "").trim() || null,
      }),
      unidentified,
      ...(unidentified
        ? { firstName: "Unidentified", lastName: "Patient" }
        : {}),
    })
  }

  return (
    <>
      <Link className="hms-back" to={back}>
        {initial ? "← Patient profile" : "← Patient management"}
      </Link>
      <header className="hms-page-title">
        <div>
          <h1>{initial ? "Edit patient" : "Register patient"}</h1>
          <p>
            {initial
              ? patientNumber(initial.number)
              : "Enter the information available at registration."}
          </p>
        </div>
      </header>
      <form
        className="hms-card hms-form"
        onSubmit={submit}
        onChange={() => setDuplicate(undefined)}
      >
        <label className="hms-check">
          <input
            type="checkbox"
            checked={unidentified}
            onChange={(event) => setUnidentified(event.target.checked)}
          />{" "}
          Unidentified patient
        </label>
        <div className="hms-fields">
          {fields
            .filter(
              ([name]) =>
                name !== "address" &&
                (!unidentified ||
                  !["firstName", "middleName", "lastName"].includes(name))
            )
            .map(([name, label, type, required]) => (
              <label key={name}>
                {label}
                {required ? " *" : ""}
                <input
                  name={name}
                  type={type}
                  required={required}
                  {...(name === "dateOfBirth" && {
                    value: dateOfBirth,
                    max: today,
                    onChange: (event) => setDateOfBirth(event.target.value),
                  })}
                  {...(name !== "dateOfBirth" && {
                    defaultValue: initial?.[name] ?? "",
                  })}
                />
              </label>
            ))}
          <label>
            Estimated age
            <input value={ageOnDate(dateOfBirth, today) ?? ""} readOnly />
          </label>
          <label>
            Gender
            <select name="gender" defaultValue={initial?.sex ?? ""}>
              <option value="">Select gender</option>
              <option>Male</option>
              <option>Female</option>
              <option>Prefer not to say</option>
              {initial?.sex &&
                !["Male", "Female", "Prefer not to say"].includes(
                  initial.sex
                ) && <option value={initial.sex}>{initial.sex}</option>}
            </select>
          </label>
          <TelephoneFields
            name="phone"
            initialPhone={initial?.phone ?? undefined}
          />
          <label>
            Address
            <input name="address" defaultValue={initial?.address ?? ""} />
          </label>
        </div>
        <section className="hms-emergency-contacts">
          <h2>Emergency contacts</h2>
          {initial?.emergencyContact && (
            <div className="hms-fields">
              <label>
                Previously saved emergency contact
                <input
                  name="emergencyContact"
                  defaultValue={initial.emergencyContact}
                  maxLength={160}
                />
              </label>
            </div>
          )}
          {contacts.map((id, index) => (
            <fieldset key={id} className="hms-fields">
              <legend>Emergency contact {index + 1}</legend>
              <TelephoneFields
                name={`contactPhone${id}`}
                initialPhone={initialContacts[id]?.phone}
                required
              />
              <label>
                Relationship
                <input
                  name={`relationship${id}`}
                  defaultValue={initialContacts[id]?.relationship}
                  required
                  maxLength={100}
                />
              </label>
              <button
                type="button"
                className="hms-secondary"
                onClick={() => {
                  setDuplicate(undefined)
                  setContacts(contacts.filter((contact) => contact !== id))
                }}
              >
                Remove contact {index + 1}
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            className="hms-secondary"
            onClick={() => {
              setDuplicate(undefined)
              setContacts([...contacts, nextContact.current++])
            }}
          >
            Add emergency contact
          </button>
        </section>
        {error && <Message>{error}</Message>}
        {duplicate && (
          <div className="hms-review">
            <strong>Possible duplicate records</strong>
            <ul>
              {duplicate.matches.map((match) => (
                <li key={match.id}>
                  <Link to={`/patients/${match.id}`}>
                    {patientNumber(match.number)} · {match.firstName}{" "}
                    {match.lastName}
                  </Link>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="hms-secondary"
              disabled={pending}
              onClick={() => void save(duplicate.details, true)}
            >
              {initial ? "Save changes anyway" : "Create separate record"}
            </button>
          </div>
        )}
        <div className="hms-actions">
          <Link className="hms-secondary" to={back}>
            Cancel
          </Link>
          <button className="hms-primary" disabled={pending || !!duplicate}>
            {pending ? "Saving…" : "Save patient"}
          </button>
        </div>
      </form>
    </>
  )
}

type HistoryEntry = {
  id: string
  department: string
  status: string
}

function PatientIntakeHistory({ id }: { id: string }) {
  const history = useQuery({
    queryKey: ["intake-history", id],
    queryFn: () =>
      api<{
        appointments: (HistoryEntry & { startsAt: string })[]
        visits: (HistoryEntry & { arrivedAt: string })[]
      }>(`patients/${id}/intake-history`),
  })
  if (history.isPending) return <p role="status">Loading intake history…</p>
  if (history.error) return <Message>{errorText(history.error)}</Message>
  const sections = [
    {
      label: "Appointments",
      records: history.data.appointments.map(({ startsAt, ...entry }) => ({
        ...entry,
        time: startsAt,
      })),
    },
    {
      label: "Visits",
      records: history.data.visits.map(({ arrivedAt, ...entry }) => ({
        ...entry,
        time: arrivedAt,
      })),
    },
  ]
  return (
    <div className="hms-fields">
      {sections.map(({ label, records }) => (
        <section key={label}>
          <h3>{label}</h3>
          {records.length ? (
            <ul className="hms-history-list">
              {records.map((entry) => (
                <li key={entry.id}>
                  <strong>{entry.department}</strong>
                  <span>
                    {new Date(entry.time).toLocaleString(undefined, {
                      timeZone: "Africa/Kigali",
                    })}{" "}
                    · {entry.status.replace("-", " ")}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>No records.</p>
          )}
        </section>
      ))}
    </div>
  )
}

function PatientProfile() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { deleteError, deleting, removePatient } = useDeletePatient(() =>
    navigate("/patients", { replace: true })
  )
  const { data, error, isPending } = useQuery({
    queryKey: ["patient", id],
    queryFn: () => api<Patient>(`patients/${id}`),
  })

  return (
    <>
      <Link className="hms-back" to="/patients">
        ← Patient management
      </Link>
      {error && <Message>{errorText(error)}</Message>}
      {isPending && <p role="status">Loading patient profile…</p>}
      {data && (
        <>
          <header className="hms-page-title">
            <div>
              <h1>
                {[data.firstName, data.middleName, data.lastName]
                  .filter(Boolean)
                  .join(" ")}
              </h1>
              <p>
                {patientNumber(data.number)}
                {data.unidentified && " · Unidentified"}
              </p>
            </div>
            <div className="hms-actions">
              <Link className="hms-secondary" to={`/patients/${data.id}/edit`}>
                Edit patient
              </Link>
              <button
                type="button"
                className="hms-secondary hms-danger"
                disabled={!!deleting}
                onClick={() => void removePatient(data)}
              >
                {deleting ? "Deleting…" : "Delete patient"}
              </button>
            </div>
          </header>
          {deleteError && <Message>{deleteError}</Message>}
          <section className="hms-card hms-form">
            <h2>Personal information</h2>
            <dl className="hms-fields">
              {fields.map(([key, label]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{data[key] ?? "—"}</dd>
                </div>
              ))}
              <div>
                <dt>Estimated age</dt>
                <dd>
                  {ageOnDate(data.dateOfBirth ?? "", kigaliDate()) ??
                    data.estimatedAge ??
                    "—"}
                </dd>
              </div>
              <div>
                <dt>Gender</dt>
                <dd>{data.sex ?? "—"}</dd>
              </div>
              <div>
                <dt>Telephone</dt>
                <dd>{data.phone ?? "—"}</dd>
              </div>
              {data.email && (
                <div>
                  <dt>Email</dt>
                  <dd>{data.email}</dd>
                </div>
              )}
              {data.identificationNumber && (
                <div>
                  <dt>Identification number</dt>
                  <dd>{data.identificationNumber}</dd>
                </div>
              )}
              {data.emergencyContact && (
                <div>
                  <dt>Emergency contact</dt>
                  <dd>{data.emergencyContact}</dd>
                </div>
              )}
              {data.emergencyContacts?.map((contact, index) => (
                <div key={index}>
                  <dt>Emergency contact {index + 1}</dt>
                  <dd>
                    {contact.phone} · {contact.relationship}
                  </dd>
                </div>
              ))}
              <div>
                <dt>Registration date</dt>
                <dd>
                  {new Date(data.createdAt).toLocaleDateString(undefined, {
                    timeZone: "Africa/Kigali",
                  })}
                </dd>
              </div>
            </dl>
          </section>
          <section className="hms-card hms-form">
            <h2>Patient history</h2>
            <div className="hms-actions">
              <Link
                className="hms-secondary"
                to={`/appointments?patient=${data.id}`}
              >
                Book appointment
              </Link>
              <Link className="hms-secondary" to={`/queue?patient=${data.id}`}>
                Walk-in check-in
              </Link>
            </div>
            <PatientIntakeHistory id={data.id} />
          </section>
        </>
      )}
    </>
  )
}

function PlannedModule() {
  const { module } = useParams()
  const name = groups
    .flatMap(([, entries]) => [...entries])
    .find((entry) => modulePath(entry) === `/modules/${module}`)
  return (
    <>
      <header className="hms-page-title">
        <h1>{name ?? "Page unavailable"}</h1>
      </header>
      <section className="hms-card hms-form">
        {name ? (
          <p>This module is planned.</p>
        ) : (
          <Link to="/">Return to dashboard</Link>
        )}
      </section>
    </>
  )
}

function Workspace() {
  const queryClient = useQueryClient()
  const [collapsed, setCollapsed] = useState(false)
  const [logoutError, setLogoutError] = useState("")
  const session = useQuery({
    queryKey: ["session"],
    queryFn: async () => {
      try {
        return await api<Staff>("session")
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null
        throw error
      }
    },
    retry: false,
  })

  if (session.isPending)
    return (
      <main className="hms-loading" role="status">
        Opening staff workspace…
      </main>
    )
  if (session.error)
    return (
      <main className="hms-loading">
        <Message>{errorText(session.error)}</Message>
        <button className="hms-primary" onClick={() => void session.refetch()}>
          Retry
        </button>
      </main>
    )
  if (!session.data)
    return (
      <Login
        onLogin={(staff) => queryClient.setQueryData(["session"], staff)}
      />
    )

  const { name, role } = session.data
  const registry = role === "administrator" || role === "receptionist"
  const visibleGroups =
    role === "administrator"
      ? groups
      : role === "management"
        ? [
            ["Workspace", ["Dashboard"]],
            ["Operations", ["Reports and Analytics"]],
          ]
        : [groups[0]]

  async function logout() {
    try {
      await api("session/logout", {})
      queryClient.clear()
      queryClient.setQueryData(["session"], null)
    } catch (error) {
      setLogoutError(errorText(error))
    }
  }

  return (
    <div className={`hms-shell${collapsed ? "hms-shell-collapsed" : ""}`}>
      <aside className="hms-sidebar" id="hms-navigation">
        <Brand />
        <nav aria-label="Hospital modules">
          {visibleGroups.map(([group, items]) => (
            <section key={group as string}>
              <h2>{group}</h2>
              {(items as readonly string[]).map((entry) => (
                <NavLink
                  key={entry}
                  end={entry === "Dashboard"}
                  to={modulePath(entry)}
                >
                  {entry === "Dashboard" ? (
                    <LayoutDashboard size={17} />
                  ) : entry === "Patient Management" ? (
                    <UsersRound size={17} />
                  ) : (
                    <span className="hms-module-dot" />
                  )}
                  <span>{entry}</span>
                </NavLink>
              ))}
            </section>
          ))}
        </nav>
      </aside>
      <div className="hms-main">
        <header className="hms-top">
          <button
            className="hms-icon-button"
            type="button"
            aria-label="Toggle sidebar"
            aria-expanded={!collapsed}
            aria-controls="hms-navigation"
            onClick={() => setCollapsed(!collapsed)}
          >
            <Menu size={22} />
          </button>
          <div className="hms-identity">
            <UserRound size={19} />
            <div>
              <strong>{name}</strong>
              <span>{role}</span>
            </div>
          </div>
          <button
            className="hms-icon-button"
            onClick={() => void logout()}
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut size={19} />
          </button>
        </header>
        <main className="hms-content">
          {logoutError && <Message>{logoutError}</Message>}
          <Routes>
            <Route path="/" element={<Dashboard registry={registry} />} />
            {registry && (
              <>
                <Route path="/patients" element={<PatientList />} />
                <Route path="/patients/new" element={<Registration />} />
                <Route path="/patients/:id" element={<PatientProfile />} />
                <Route path="/patients/:id/edit" element={<EditPatient />} />
                <Route
                  path="/appointments"
                  element={<Intake key="appointments" mode="appointments" />}
                />
                <Route
                  path="/queue"
                  element={<Intake key="queue" mode="queue" />}
                />
              </>
            )}
            <Route path="/modules/:module" element={<PlannedModule />} />
            <Route path="*" element={<PlannedModule />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Workspace />
    </BrowserRouter>
  )
}
