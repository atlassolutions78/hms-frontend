// The hospital departments a booking or a queue entry is for. A fixed list
// until the backend has a department directory.
export const DEPARTMENTS: string[] = [
  "Internal Medicine",
  "Gynecology",
  "Surgery",
  "Pediatrics",
  "Emergency Department",
]

/** The services inside each department: the specialities a doctor
 *  practises there. Clicking a department shows these. */
export const SERVICES: Record<string, string[]> = {
  "Internal Medicine": [
    "General Consultation",
    "General Medicine",
    "Cardiology",
    "Pulmonology",
    "Gastroenterology",
    "Nephrology",
    "Endocrinology",
    "Neurology",
    "Psychiatry",
    "Dermatology",
    "Infectious Diseases",
    "Hematology",
    "Oncology",
    "Rheumatology",
    "Preventive Medicine",
    "Nutrition & Dietetics",
  ],
  Gynecology: ["Gynecology", "Obstetrics & Maternity"],
  Surgery: [
    "General Surgery",
    "Orthopedics",
    "Neurosurgery",
    "Urology",
    "Ophthalmology",
    "ENT (Ear, Nose & Throat)",
    "Dentistry",
    "Physiotherapy & Rehabilitation",
  ],
  Pediatrics: [
    "General Pediatrics",
    "Neonatology",
    "Under-five Clinic (Growth & Vaccination)",
    "Child Malnutrition",
    "Sickle Cell Clinic",
  ],
  "Emergency Department": [
    "Resuscitation",
    "Medical Emergencies",
    "Trauma Care",
    "Minor Procedures & Wound Care",
    "Short-stay Observation",
  ],
}

/** The services of a department; none for one not on the list. */
export const servicesOf = (department: string) => SERVICES[department] ?? []

/** Where a walk-in waits until the triage nurse chooses their department.
 *  Not a department of its own: it never appears in the department lists. */
export const TRIAGE = "Triage"

/** The letters on a department's queue tickets: GM-014. */
const CODES: Record<string, string> = {
  [TRIAGE]: "TR",
  "Internal Medicine": "IM",
  Gynecology: "GY",
  Surgery: "SU",
  Pediatrics: "PE",
  "Emergency Department": "ER",
}

/** A department as the API sends it: its ticket letters and services. */
export type Department = { name: string; code: string; services: string[] }

/** The departments the hospital starts with. */
export const SEED_DEPARTMENTS: Department[] = DEPARTMENTS.map((name) => ({
  name,
  code: CODES[name],
  services: [...(SERVICES[name] ?? [])],
}))

/** Letters of departments added since, learned from the API. */
const added: Record<string, string> = {}
export function rememberCodes(list: Department[]) {
  for (const d of list) added[d.name] = d.code
}

/** A department's ticket letters; one not on the list gets its initials. */
export function departmentCode(name: string) {
  return (
    CODES[name] ??
    added[name] ??
    (name
      .split(/\s+/)
      .filter((word) => /^[A-Za-z]/.test(word))
      .map((word) => word[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() ||
      "Q")
  )
}

// Demo routing defaults. The emergency team receives its tickets immediately.
export const EMERGENCY = "Emergency Department"
const directDepartments = new Set([EMERGENCY])
export const requiresTriage = (department: string) =>
  !directDepartments.has(department)
