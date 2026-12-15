import { useState, type FormEvent } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useSearchParams } from "react-router"
import { api, errorText, patientNumber, type Patient } from "@/lib/hms-api"

type IntakeEntry = {
  id: string
  patientId: string
  patientName: string
  patientNumber: number
  department: string
  status: string
  reason?: string
  startsAt?: string
  arrivedAt?: string
  number?: number
}

const departments = [
  "General Consultation",
  "Triage",
  "General Medicine",
  "Internal Medicine",
  "Orthopedics",
  "Pediatrics",
  "Gynecology",
  "Obstetrics & Maternity",
  "Dentistry",
  "Ophthalmology",
  "ENT (Ear, Nose & Throat)",
  "Dermatology",
  "Cardiology",
  "Neurology",
  "Gastroenterology",
  "Urology",
  "Nephrology",
  "Pulmonology",
  "Endocrinology",
  "General Surgery",
  "Neurosurgery",
  "Oncology",
  "Psychiatry",
  "Physiotherapy & Rehabilitation",
  "Nutrition & Dietetics",
  "Rheumatology",
  "Hematology",
  "Infectious Diseases",
  "Emergency Department",
  "Preventive Medicine",
]

const localTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Africa/Kigali",
  dateStyle: "short",
  timeStyle: "short",
})

export function Intake({ mode }: { mode: "appointments" | "queue" }) {
  const [searchParams] = useSearchParams()
  const patientId = searchParams.get("patient")
  const [queueDepartment, setQueueDepartment] = useState("")
  const [editing, setEditing] = useState<IntakeEntry>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const queryClient = useQueryClient()
  const appointments = mode === "appointments"
  const entries = useQuery({
    queryKey: [mode],
    queryFn: () => api<IntakeEntry[]>(mode),
  })
  const departmentQueue = useQuery({
    queryKey: ["queue", queueDepartment],
    queryFn: () =>
      api<IntakeEntry[]>(
        `queue?department=${encodeURIComponent(queueDepartment)}`
      ),
    enabled: !appointments && !!queueDepartment,
  })
  const filtered = !appointments && !!queueDepartment
  const visibleEntries = filtered ? departmentQueue : entries
  const legacyDepartments = [
    ...new Set(
      entries.data
        ?.map((entry) => entry.department)
        .filter((name) => !departments.includes(name))
    ),
  ]
  const patient = useQuery({
    queryKey: ["patient", patientId],
    queryFn: () => api<Patient>(`patients/${patientId}`),
    enabled: !!patientId,
  })

  async function change(path: string, body: object, method = "POST") {
    setPending(true)
    setError("")
    try {
      await api(path, body, method)
      setEditing(undefined)
      void queryClient.invalidateQueries({ queryKey: ["appointments"] })
      void queryClient.invalidateQueries({ queryKey: ["queue"] })
      void queryClient.invalidateQueries({ queryKey: ["intake-history"] })
      return true
    } catch (cause) {
      setError(errorText(cause))
      return false
    } finally {
      setPending(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const department = String(data.get("department")).trim()
    const details = appointments
      ? {
          department,
          startsAt: `${data.get("startsAt")}:00+02:00`,
          reason: String(data.get("reason")).trim() || undefined,
        }
      : { department }
    const saved = editing
      ? await change(`appointments/${editing.id}`, details, "PATCH")
      : await change(mode, { ...details, patientId: patient.data?.id })
    if (saved) form.reset()
  }

  return (
    <>
      <header className="hms-page-title">
        <div>
          <h1>{appointments ? "Appointments" : "Patient queue"}</h1>
          <p>
            {appointments
              ? "Manage bookings and check patients in."
              : "View waiting patients and record walk-in arrivals."}
          </p>
        </div>
        <Link className="hms-secondary" to="/patients">
          Find a patient
        </Link>
      </header>
      {patientId && patient.error && (
        <p className="hms-error" role="alert">
          {errorText(patient.error)}
        </p>
      )}
      {patientId && patient.isPending && <p role="status">Loading patient…</p>}
      {(patient.data || editing) && (
        <form
          className="hms-card hms-form"
          key={editing?.id ?? patient.data?.id}
          onSubmit={(event) => void submit(event)}
        >
          <h2>
            {editing
              ? "Reschedule appointment"
              : appointments
                ? "Book appointment"
                : "Walk-in check-in"}
          </h2>
          <p className="hms-intake-patient">
            {editing?.patientName ??
              `${patient.data?.firstName} ${patient.data?.lastName}`}
          </p>
          <div className="hms-fields">
            <label>
              Department
              <select
                required
                name="department"
                defaultValue={editing?.department ?? ""}
              >
                <option value="" disabled>
                  Select a department
                </option>
                {departments.map((name) => (
                  <option key={name}>{name}</option>
                ))}
                {editing && !departments.includes(editing.department) && (
                  <option>{editing.department}</option>
                )}
              </select>
            </label>
            {appointments && (
              <>
                <label>
                  Appointment time (Kigali)
                  <input
                    required
                    name="startsAt"
                    type="datetime-local"
                    defaultValue={
                      editing?.startsAt
                        ? localTime
                            .format(new Date(editing.startsAt))
                            .replace(" ", "T")
                        : undefined
                    }
                  />
                </label>
                <label>
                  Reason for visit
                  <input
                    name="reason"
                    maxLength={500}
                    defaultValue={editing?.reason}
                  />
                </label>
              </>
            )}
          </div>
          <div className="hms-actions">
            {editing && (
              <button
                type="button"
                className="hms-secondary"
                onClick={() => setEditing(undefined)}
              >
                Discard changes
              </button>
            )}
            <button className="hms-primary" disabled={pending}>
              {pending
                ? "Saving…"
                : editing
                  ? "Save appointment"
                  : appointments
                    ? "Book appointment"
                    : "Check in"}
            </button>
          </div>
        </form>
      )}
      {error && (
        <p className="hms-error" role="alert">
          {error}
        </p>
      )}
      <section className="hms-card">
        {!appointments && (
          <div className="hms-fields hms-queue-filter">
            <label>
              Filter by department
              <select
                value={queueDepartment}
                onChange={(event) => setQueueDepartment(event.target.value)}
              >
                <option value="">All departments</option>
                {departments.map((name) => (
                  <option key={name}>{name}</option>
                ))}
                {legacyDepartments.map((name) => (
                  <option key={name}>{name}</option>
                ))}
                {filtered &&
                  !departments.includes(queueDepartment) &&
                  !legacyDepartments.includes(queueDepartment) && (
                    <option>{queueDepartment}</option>
                  )}
              </select>
            </label>
          </div>
        )}
        {visibleEntries.isPending && (
          <p className="hms-inset" role="status">
            Loading records…
          </p>
        )}
        {visibleEntries.error && (
          <p className="hms-error" role="alert">
            {errorText(visibleEntries.error)}
          </p>
        )}
        {visibleEntries.data?.length === 0 && (
          <p className="hms-inset">
            {appointments
              ? "No appointments booked yet."
              : filtered
                ? `No patients are waiting for ${queueDepartment}.`
                : "No patients are waiting."}
          </p>
        )}
        {!!visibleEntries.data?.length && (
          <div className="hms-table-wrap">
            <table>
              <thead>
                <tr>
                  {filtered && <th scope="col">Position</th>}
                  <th>Patient</th>
                  <th>Department</th>
                  <th>{appointments ? "Appointment time" : "Arrival time"}</th>
                  <th>{appointments ? "Status" : "Queue number"}</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleEntries.data.map((entry, index) => (
                  <tr key={entry.id}>
                    {filtered && <td>{index + 1}</td>}
                    <td>
                      <Link to={`/patients/${entry.patientId}`}>
                        {entry.patientName}
                      </Link>
                      <br />
                      {patientNumber(entry.patientNumber)}
                    </td>
                    <td>{entry.department}</td>
                    <td>
                      {localTime.format(
                        new Date(entry.startsAt ?? entry.arrivedAt ?? "")
                      )}
                    </td>
                    <td>
                      {appointments
                        ? entry.status.replace("-", " ")
                        : entry.number}
                    </td>
                    <td>
                      <div className="hms-row-actions">
                        {appointments && entry.status === "scheduled" && (
                          <>
                            <button
                              className="hms-secondary"
                              disabled={pending}
                              onClick={() => setEditing(entry)}
                            >
                              Reschedule
                            </button>
                            <button
                              className="hms-secondary"
                              disabled={pending}
                              onClick={() =>
                                void change(
                                  `appointments/${entry.id}/check-in`,
                                  {}
                                )
                              }
                            >
                              Check in
                            </button>
                          </>
                        )}
                        {(!appointments || entry.status === "scheduled") && (
                          <button
                            className="hms-secondary"
                            disabled={pending}
                            onClick={() => {
                              if (
                                window.confirm(
                                  appointments
                                    ? "Cancel this appointment?"
                                    : "Cancel this queue entry?"
                                )
                              )
                                void change(`${mode}/${entry.id}/cancel`, {})
                            }}
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visibleEntries.data.length === 100 && (
              <p className="hms-inset">Showing up to 100 records.</p>
            )}
          </div>
        )}
      </section>
    </>
  )
}
