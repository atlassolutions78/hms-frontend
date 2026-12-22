// The hospital departments a booking or a queue entry is for. A fixed list
// until the backend has a department directory.
export const DEPARTMENTS: string[] = [
  "General Consultation",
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

/** The letters on a department's queue tickets: GM-014. */
const CODES: Record<string, string> = {
  "General Consultation": "GC",
  "General Medicine": "GM",
  "Internal Medicine": "IM",
  Orthopedics: "OR",
  Pediatrics: "PE",
  Gynecology: "GY",
  "Obstetrics & Maternity": "OB",
  Dentistry: "DE",
  Ophthalmology: "OP",
  "ENT (Ear, Nose & Throat)": "EN",
  Dermatology: "DR",
  Cardiology: "CA",
  Neurology: "NE",
  Gastroenterology: "GA",
  Urology: "UR",
  Nephrology: "NP",
  Pulmonology: "PU",
  Endocrinology: "ED",
  "General Surgery": "GS",
  Neurosurgery: "NS",
  Oncology: "ON",
  Psychiatry: "PS",
  "Physiotherapy & Rehabilitation": "PT",
  "Nutrition & Dietetics": "ND",
  Rheumatology: "RH",
  Hematology: "HE",
  "Infectious Diseases": "ID",
  "Emergency Department": "ER",
  "Preventive Medicine": "PM",
}

/** A department's ticket letters; one not on the list gets its initials. */
export function departmentCode(name: string) {
  return (
    CODES[name] ??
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
const directDepartments = new Set([EMERGENCY, "Physiotherapy & Rehabilitation"])
export const requiresTriage = (department: string) =>
  !directDepartments.has(department)
