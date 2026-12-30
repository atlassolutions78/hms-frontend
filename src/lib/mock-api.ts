/**
 * A fake HMS backend that runs in the browser, so the business flow can be
 * tried without a server. It answers the same paths, with the same shapes,
 * as hms-backend's /api (src/registry/registry.controller.ts there), and
 * follows its main rules: possible duplicates come back as 409 with the
 * matches, a patient can't be booked twice at the same time or wait in the
 * queue twice. Data is kept in localStorage, so it survives a reload;
 * `resetMockData()` puts the sample data back.
 *
 * Turned on in src/lib/hms-api.ts. Set VITE_USE_MOCK_API=false to use the
 * real backend instead.
 */
import type { Patient } from "@/lib/hms-api"
import {
  HEALTH_EDITORS,
  HEALTH_KINDS,
  type HealthItem,
  type HealthKind,
} from "@/lib/health-types"
import { needsTriage, type Assessment } from "@/pages/care/triage"
import {
  departmentCode,
  EMERGENCY,
  rememberCodes,
  SEED_DEPARTMENTS,
  TRIAGE,
  type Department,
} from "@/pages/intake/departments"
import { rankLabel, type RosterPerson } from "@/lib/roster"
import { ageOnDate } from "@/lib/patients"
import {
  EQUIPMENT_PREFIX,
  equipmentOf,
  isDepartment,
  isEquipmentGroup,
  isStore,
  storesOf,
  CONDITIONS,
  PLACES,
  type Condition,
  type DepartmentId,
  type EquipmentGroup,
  type Place,
  type StoreId,
} from "@/lib/stores"
import {
  MEDICINES,
  SUPPLIES,
  SUPPLIERS,
  daysToExpiry,
  matchMedicine,
  quantityFor,
  type Medicine,
  type Supply,
} from "@/lib/medicines"
import {
  countAbnormal,
  imagingExam,
  labTest,
  missingFields,
  usesRadiation,
  type Results,
} from "@/lib/tests"
import {
  DEFAULT_SLOT_MINUTES,
  addDays,
  doctorSlots,
  hoursOn,
  bookingLength,
  bookingProblem,
  kigaliDate,
  kigaliIso,
  kigaliMinutes,
  slotsFor,
  worksAt,
  type Doctor,
  type Schedule,
} from "@/lib/schedule"
import {
  billView,
  ensureBills,
  billingApi,
  billingSeed,
  emptyBilling,
  moneyToday,
  priceAt,
  type BillingData,
  type Ctx as BillingCtx,
} from "@/lib/mock-billing"
import {
  DEFAULT_RULES,
  adminApi,
  adminSeed,
  currentUser,
  describeWrite,
  log,
  type AdminCtx,
  type AdminData,
} from "@/lib/mock-admin"

export type Staff = {
  id: string
  email: string
  name: string
  role: string
  doctorId?: number
  /** The demo button's words, when the role alone isn't enough. */
  label?: string
}
type Appointment = {
  id: string
  patientId: string
  department: string
  /** Unset: any available doctor in the department. */
  doctorId?: number
  reason?: string
  startsAt: string
  status: "scheduled" | "checked-in" | "cancelled" | "no-show"
}
type Encounter = Assessment & {
  id: string
  /** Counts from 1 each day in each department: IM-014 is number 14. */
  number: number
  ticket: string
  patientId: string
  department: string
  appointmentId?: string
  arrivedAt: string
  /** waiting → called → with-doctor → done; cancelled when taken off. */
  status: QueueStatus
  priority: "normal" | "urgent"
  urgentReason?: string
  /** Emergency only: how serious, 1 (resuscitation) to 5 (non-urgent),
   *  as the emergency nurse or doctor grades it. */
  acuity?: Acuity
  acuityBy?: string
  acuityAt?: string
  /** Every level set, oldest first: who changed it and when. */
  acuityHistory?: { level: Acuity; by: string; at: string }[]
  /** Set when called: who sees the patient, in which room. */
  doctorId?: number
  calledAt?: string
  returnedAt?: string
  startedAt?: string
  doneAt?: string
  /** What the nurse measured while the patient waited. */
  vitals?: Vitals
  /** The doctor's record of the visit, saved as they type. */
  consultation?: Consultation
  /** Set when another department's doctor sent the patient here. */
  referredFrom?: string
}
type Acuity = 1 | 2 | 3 | 4 | 5

function setAcuity(entry: Encounter, level: Acuity, by: string) {
  const at = new Date().toISOString()
  entry.acuity = level
  entry.acuityBy = by
  entry.acuityAt = at
  ;(entry.acuityHistory ??= []).push({ level, by, at })
}

/** Where a patient stands in line: an emergency's level first (one not
 *  yet graded sits between levels 2 and 3, to be graded soon). */
function acuityRank(e: Pick<Encounter, "acuity" | "department">) {
  return e.acuity ?? (e.department === EMERGENCY ? 2.5 : 9)
}

type Vitals = {
  takenAt: string
  takenBy: string
  systolic?: number
  diastolic?: number
  pulse?: number
  temperature?: number
  spo2?: number
  respiration?: number
  sugar?: number
  weight?: number
  height?: number
  pain?: number
  note?: string
}
type Consultation = {
  provisional?: string
  followUpDays?: number
  complaint?: string
  history?: string
  examination?: string
  diagnoses: { code: string; label: string; main?: boolean }[]
  prescriptions: {
    outside?: boolean
    /** Set when picked from the pharmacy's list. */
    medicineId?: string
    medicine: string
    dose: string
    often: string
    days: string
  }[]
  outcome?:
    "home" | "follow-up" | "refer" | "admit" | "theatre" | "transfer" | "died"
  followUpAt?: string
  referTo?: string
  admitWard?: string
  admitReason?: string
  /** Emergency outcomes: what for, where to, and why. */
  theatreReason?: string
  transferTo?: string
  transferReason?: string
  deathCause?: string
  deathAt?: string
}
/** A stay in a ward: asked for by a doctor, then given a bed. */
type Admission = {
  id: string
  patientId: string
  /** The visit that asked for it, when it came from a consultation. */
  encounterId?: string
  ward: string
  bed?: number
  status: "requested" | "admitted" | "discharged" | "cancelled"
  reason: string
  /** "OPD" or "Emergency". */
  source: string
  requestedBy?: number
  doctorId?: number
  requestedAt: string
  admittedAt?: string
  expectedDays?: number
  note?: string
  condition: "stable" | "watch" | "ready"
  dischargedAt?: string
  dischargeSummary?: string
  homeMedicines?: string
  followUpAt?: string
  /** The ward's chart: medicines, doses given, notes and vitals. */
  orders?: Order[]
  doses?: Dose[]
  notes?: StayNote[]
  observations?: Vitals[]
}
/** A medicine on the ward chart, given at fixed times (none: when needed). */
type Order = {
  id: string
  medicine: string
  dose: string
  often: string
  times: string[]
  startedAt: string
  stoppedAt?: string
  by: string
}
/** One dose on one day: given, or not given and why. */
type Dose = {
  orderId: string
  day: string
  time: string
  status: "given" | "missed"
  reason?: string
  by: string
  at: string
}
type StayNote = {
  id: string
  kind: "round" | "nursing" | "admission"
  text: string
  by: string
  role: string
  at: string
}
type QueueStatus =
  "waiting" | "called" | "investigations" | "with-doctor" | "done" | "cancelled"
/** Statuses of a patient still in the building. */
const ACTIVE: QueueStatus[] = [
  "investigations",
  "waiting",
  "called",
  "with-doctor",
]
/** A ward as the administrator sets it up. */
type WardRecord = {
  id: string
  name: string
  /** Block and floor. */
  where: string
  /** Who it is for: adults, men, women, children or mixed. */
  kind: string
  beds: number
  /** CDF for each night in the ward, for the bill. */
  price: number
  nurse: string
  /** Taking new patients. */
  open: boolean
}
/** An empty bed that can't be given: being cleaned, or closed. */
type BedState = {
  state: "cleaning" | "closed"
  reason?: string
  by: string
  at: string
}
/** A doctor's order: lab tests on one sample, or one imaging exam. */
type TestOrder = {
  id: string
  kind: "lab" | "imaging"
  patientId: string
  /** Where it was ordered: an OPD visit or a ward stay. */
  encounterId?: string
  admissionId?: string
  /** Lab test ids, or one imaging exam id. */
  tests: string[]
  urgent: boolean
  note?: string
  orderedBy?: number
  orderedByName: string
  orderedAt: string
  /** Lab: ordered → collected → entered → checked.
   *  Imaging: ordered → arrived → imaged → reported. */
  status:
    | "ordered"
    | "collected"
    | "entered"
    | "checked"
    | "arrived"
    | "imaged"
    | "reported"
  sampleNo?: string
  collectedAt?: string
  collectedBy?: string
  results?: Results
  comment?: string
  savedAt?: string
  enteredAt?: string
  enteredBy?: string
  checkedAt?: string
  checkedBy?: string
  sentBack?: { reason: string; by: string; at: string }
  arrivedAt?: string
  imagedAt?: string
  imagedBy?: string
  pregnancyAsked?: boolean
  findings?: string
  conclusion?: string
  urgentFinding?: boolean
  reportedAt?: string
  reportedBy?: string
  corrections?: { text: string; by: string; at: string }[]
  /** When the doctor first opened the result. */
  reviewedAt?: string
  seenAt?: string
}
/** One batch of a medicine on the shelf, used earliest expiry first. */
type Batch = {
  id: string
  medicineId: string
  batchNo: string
  /** "2027-03": good to the end of that month. */
  expiry: string
  left: number
  receivedAt: string
}
/** Anything that changed stock: given, sent, delivered, counted. */
type Movement = {
  id: string
  itemId: string
  change: number
  kind:
    | "given"
    | "ward"
    | "delivery"
    | "count"
    | "damaged"
    | "expired"
    | "returned"
    | "putBack"
    | "issued"
  /** Who or what: the patient, the ward, the delivery note. */
  text: string
  batchNo?: string
  by: string
  at: string
}
/** One medicine on a prescription, and what the pharmacy did with it. */
type RxLine = {
  id: string
  medicineId?: string
  medicine: string
  dose: string
  often: string
  days: string
  /** What the doctor's words come to. 0 when it is not on the list. */
  qty: number
  /** The ward chart line a ward supply is for. */
  orderId?: string
  outcome?: "give" | "part" | "out" | "swap"
  given?: number
  batchId?: string
  batchNo?: string
  swapTo?: string
}
/** A prescription at the pharmacy: waiting → ready → given. */
type Rx = {
  id: string
  patientId: string
  /** An OPD visit, going home from a ward, or the ward's own supply. */
  source: "opd" | "discharge" | "ward"
  encounterId?: string
  admissionId?: string
  doctorName: string
  sentAt: string
  status: "waiting" | "ready" | "given" | "returned" | "cancelled"
  lines: RxLine[]
  readyAt?: string
  readyBy?: string
  givenAt?: string
  givenBy?: string
  returnedAt?: string
}
/** A ward's request for gloves, syringes and the like, to one store. */
/** Department names for stock history lines, which are stored as text. */
const DEPARTMENT_NAME: Record<DepartmentId, string> = {
  emergency: "Emergency",
  opd: "Outpatients (OPD)",
  theatre: "Theatre",
  laboratory: "Laboratory",
  radiology: "Imaging",
  pharmacy: "Pharmacy",
  reception: "Reception",
  billing: "Billing",
  administration: "Administration",
  cleaning: "Cleaning team",
}
type SupplyRequest = {
  id: string
  store: StoreId
  /** A ward's id, or empty when a department asked. */
  ward: string
  /** The department that asked, when it isn't a ward. */
  department?: DepartmentId
  by: string
  /** The account that asked, so they can follow their requests. */
  byId?: string
  at: string
  items: { supplyId: string; asked: number; given?: number }[]
  status: "waiting" | "issued" | "declined"
  doneAt?: string
  doneBy?: string
  reason?: string
}
type Delivery = {
  id: string
  kind: "medicine" | "supply"
  /** For supplies: the store it went into. */
  store?: StoreId
  supplier: string
  note: string
  lines: number
  at: string
  by: string
}
export type Db = BillingData &
  AdminData & {
    version: number
    medicines: Medicine[]
    batches: Batch[]
    movements: Movement[]
    rxs: Rx[]
    supplies: (Supply & { onHand: number })[]
    supplyRequests: SupplyRequest[]
    equipment: Equipment[]
    deliveries: Delivery[]
    orders: TestOrder[]
    /** The next lab sample number. */
    nextSample: number
    wards: WardRecord[]
    /** The clinical departments and the services inside each. */
    departments: Department[]
    /** Health history lines (allergies, conditions, operations), by patient. */
    health: Record<string, HealthItem[]>
    /** Beds being cleaned or closed, by "ward:bed". A bed not listed is ready. */
    bedStates: Record<string, BedState>
    patients: Patient[]
    appointments: Appointment[]
    encounters: Encounter[]
    admissions: Admission[]
    /** Doctor schedules, by the doctor's roster id. */
    schedules: Record<number, Schedule>
    nextPatientNumber: number
    /** How many patients came on days before the sample visits, by day.
     *  Only the dashboard's week chart reads it. */
    pastVisits?: Record<string, number>
    sessionUserId: string | null
    /** Who the signed-in administrator is acting as, if anyone. */
    actingAsId?: string | null
  }

/** One demo account per role. Any password of 8+ characters signs in. */
export const MOCK_STAFF: Staff[] = [
  {
    id: "u1",
    email: "admin@hms.test",
    name: "Alice Mukamana",
    role: "administrator",
  },
  {
    id: "u2",
    email: "reception@hms.test",
    name: "Eric Habimana",
    role: "receptionist",
  },
  {
    id: "u3",
    email: "doctor@hms.test",
    name: "Grace Mukamana",
    role: "doctor",
    doctorId: 118,
  },
  { id: "u4", email: "nurse@hms.test", name: "Jean Nkurunziza", role: "nurse" },
  { id: "u5", email: "lab@hms.test", name: "Diane Iradukunda", role: "lab" },
  {
    id: "u6",
    email: "pharmacy@hms.test",
    name: "Patrick Mugisha",
    role: "pharmacist",
  },
  {
    id: "u9",
    email: "lab.senior@hms.test",
    name: "Eric Nshuti",
    role: "lab",
    label: "role.labSenior",
  },
  {
    id: "u10",
    email: "radiology@hms.test",
    name: "Josiane Uwimana",
    role: "lab",
    label: "role.radiologist",
  },
  {
    id: "u7",
    email: "billing@hms.test",
    name: "Claudine Ingabire",
    role: "billing",
  },
  {
    id: "u8",
    email: "management@hms.test",
    name: "Yves Ndayisaba",
    role: "management",
  },
  {
    id: "u15",
    email: "stores@hms.test",
    name: "Josée Uwamahoro",
    role: "storekeeper",
    label: "role.storekeeperMedical",
  },
  {
    id: "u16",
    email: "office@hms.test",
    name: "Emmanuel Bizimana",
    role: "storekeeper",
    label: "role.storekeeperOffice",
  },
  {
    id: "u17",
    email: "biomedical@hms.test",
    name: "Didier Mugabo",
    role: "storekeeper",
    label: "role.equipMedical",
  },
  {
    id: "u18",
    email: "logistics@hms.test",
    name: "Aimée Uwase",
    role: "storekeeper",
    label: "role.equipLogistics",
  },
]

const FRONT_DESK = ["administrator", "receptionist", "doctor", "nurse"]
const STORAGE_KEY = "hms-mock-db"
const VERSION = 34

// ── The military roster (mms) ───────────────────────────────────────────────

/** Sample soldiers, standing in for what mms sends (see src/lib/roster.ts).
 *  The first seven are already patients in the sample data. */
const ROSTER: Omit<RosterPerson, "patientId">[] = [
  {
    id: 101,
    name: "Aline Uwimana",
    rank: "CAPTAIN",
    serviceNumber: "SN-10231",
    unit: "1 Bde",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "FEMALE",
    dateOfBirth: "1990-04-12",
    bloodGroup: "O_POSITIVE",
    phone: "+243812123401",
    nextOfKin: {
      name: "Patrick Uwimana",
      relationship: "Husband",
      phone: "+243812555101",
    },
  },
  {
    id: 102,
    name: "Jean Claude Mugabo",
    rank: "MAJOR",
    serviceNumber: "SN-08814",
    unit: "2 Bde",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "UNFIT",
    gender: "MALE",
    dateOfBirth: "1978-11-03",
    bloodGroup: "A_POSITIVE",
    phone: "+243812123402",
    nextOfKin: {
      name: "Josiane Mugabo",
      relationship: "Spouse",
      phone: "+243812555102",
    },
  },
  {
    id: 103,
    name: "Divine Ishimwe",
    rank: "PRIVATE",
    serviceNumber: "SN-21507",
    unit: "TW Bde",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "FEMALE",
    dateOfBirth: "2002-06-21",
    bloodGroup: "B_POSITIVE",
    phone: "+243812123403",
    nextOfKin: {
      name: "Marie Mukamana",
      relationship: "Mother",
      phone: "+243812555103",
    },
  },
  {
    id: 104,
    name: "Samuel Niyonzima",
    rank: "LIEUTENANT_COLONEL",
    serviceNumber: "SN-05120",
    unit: "Medical",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "MALE",
    dateOfBirth: "1972-02-14",
    bloodGroup: "AB_POSITIVE",
    phone: "+243812123404",
    nextOfKin: {
      name: "Grace Niyonzima",
      relationship: "Spouse",
      phone: "+243812555104",
    },
  },
  {
    id: 105,
    name: "Chantal Mukeshimana",
    rank: "SERGEANT",
    serviceNumber: "SN-17342",
    unit: "Sig Bn",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "ADMITTED",
    gender: "FEMALE",
    dateOfBirth: "1995-09-30",
    bloodGroup: "O_NEGATIVE",
    phone: "+243812123405",
    nextOfKin: {
      name: "Eric Mukeshimana",
      relationship: "Brother",
      phone: "+243812555105",
    },
  },
  {
    id: 106,
    name: "Olivier Habineza",
    rank: "CORPORAL",
    serviceNumber: "SN-19876",
    unit: "MP Coy",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "MALE",
    dateOfBirth: "1998-07-08",
    bloodGroup: "A_NEGATIVE",
    phone: "+243812123407",
    nextOfKin: {
      name: "Solange Habineza",
      relationship: "Sister",
      phone: "+243812555106",
    },
  },
  {
    id: 107,
    name: "Esther Nyirahabimana",
    rank: "COLONEL",
    serviceNumber: "SN-03318",
    unit: "Log Bn",
    serviceStatus: "RETIRED",
    healthStatus: "FIT",
    gender: "FEMALE",
    dateOfBirth: "1968-12-01",
    bloodGroup: "B_NEGATIVE",
    phone: "+243812123408",
    nextOfKin: {
      name: "Paul Habimana",
      relationship: "Son",
      phone: "+243812555107",
    },
  },
  {
    id: 108,
    name: "Eric Habimana",
    rank: "LIEUTENANT",
    serviceNumber: "SN-14402",
    unit: "1 Bde",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "MALE",
    dateOfBirth: "1993-03-17",
    bloodGroup: "O_POSITIVE",
    phone: "+243812123409",
    nextOfKin: {
      name: "Jeanne Uwase",
      relationship: "Spouse",
      phone: "+243812555108",
    },
  },
  {
    id: 109,
    name: "Claudine Uwase",
    rank: "SECOND_LIEUTENANT",
    serviceNumber: "SN-20113",
    unit: "Medical",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "FEMALE",
    dateOfBirth: "1999-01-25",
    bloodGroup: "A_POSITIVE",
    phone: "+243812123410",
    nextOfKin: {
      name: "Alphonse Uwase",
      relationship: "Father",
      phone: "+243812555109",
    },
  },
  {
    id: 110,
    name: "Fabrice Nshimiyimana",
    rank: "FIRST_SERGEANT",
    serviceNumber: "SN-12780",
    unit: "Engr Regt",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "UNFIT",
    gender: "MALE",
    dateOfBirth: "1987-10-09",
    bloodGroup: "B_POSITIVE",
    phone: "+243812123411",
    nextOfKin: {
      name: "Diane Nshimiyimana",
      relationship: "Spouse",
      phone: "+243812555110",
    },
  },
  {
    id: 111,
    name: "Yvonne Mukandayisenga",
    rank: "ADJUDANT",
    serviceNumber: "SN-09955",
    unit: "2 Bde",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "FEMALE",
    dateOfBirth: "1983-05-02",
    bloodGroup: "O_POSITIVE",
    phone: "+243812123412",
    nextOfKin: {
      name: "Jean Bosco Ndayisaba",
      relationship: "Husband",
      phone: "+243812555111",
    },
  },
  {
    id: 112,
    name: "Patrick Mugisha",
    rank: "PRIVATE",
    serviceNumber: "SN-22641",
    unit: "TW Bde",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "DISCHARGED",
    gender: "MALE",
    dateOfBirth: "2003-08-14",
    bloodGroup: "AB_NEGATIVE",
    phone: "+243812123413",
    nextOfKin: {
      name: "Agnes Mugisha",
      relationship: "Mother",
      phone: "+243812555112",
    },
  },
  {
    id: 113,
    name: "Innocent Bizimana",
    rank: "SERGEANT_MAJOR",
    serviceNumber: "SN-07432",
    unit: "Log Bn",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "MALE",
    dateOfBirth: "1980-12-19",
    bloodGroup: "A_POSITIVE",
    phone: "+243812123414",
    nextOfKin: {
      name: "Vestine Bizimana",
      relationship: "Spouse",
      phone: "+243812555113",
    },
  },
  {
    id: 114,
    name: "Sandrine Umutoni",
    rank: "CAPTAIN",
    serviceNumber: "SN-13309",
    unit: "Sig Bn",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "FEMALE",
    dateOfBirth: "1991-11-27",
    bloodGroup: "O_NEGATIVE",
    phone: "+243812123415",
    nextOfKin: {
      name: "Kevin Umutoni",
      relationship: "Brother",
      phone: "+243812555114",
    },
  },
  {
    id: 115,
    name: "Theoneste Hakizimana",
    rank: "BRIGADIER_GENERAL",
    serviceNumber: "SN-01207",
    unit: "HQ",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "MALE",
    dateOfBirth: "1966-04-30",
    bloodGroup: "B_POSITIVE",
    phone: "+243812123416",
    nextOfKin: {
      name: "Beatrice Hakizimana",
      relationship: "Spouse",
      phone: "+243812555115",
    },
  },
  {
    id: 116,
    name: "Jean Paul Nkurunziza",
    rank: "CAPTAIN",
    serviceNumber: "SN-11208",
    unit: "Medical",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "MALE",
    dateOfBirth: "1988-06-04",
    bloodGroup: "O_POSITIVE",
    phone: "+243812123417",
    speciality: "General practitioner",
  },
  {
    id: 117,
    name: "Eric Ndayisaba",
    rank: "CAPTAIN",
    serviceNumber: "SN-11954",
    unit: "Medical",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "MALE",
    dateOfBirth: "1989-09-15",
    bloodGroup: "A_NEGATIVE",
    phone: "+243812123418",
    speciality: "General practitioner",
  },
  {
    id: 118,
    name: "Grace Mukamana",
    rank: "MAJOR",
    serviceNumber: "SN-06631",
    unit: "Medical",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "FEMALE",
    dateOfBirth: "1981-03-22",
    bloodGroup: "B_POSITIVE",
    phone: "+243812123419",
    speciality: "Paediatrician",
  },
  {
    id: 119,
    name: "Patrick Habyarimana",
    rank: "LIEUTENANT",
    serviceNumber: "SN-15873",
    unit: "Medical",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender: "MALE",
    dateOfBirth: "1994-12-08",
    bloodGroup: "AB_POSITIVE",
    phone: "+243812123420",
    speciality: "Surgeon",
  },
]

// More doctors, so every department has someone to book with.
const MORE_DOCTORS: [number, string, string, "MALE" | "FEMALE", string][] = [
  [120, "Alice Uwera", "MAJOR", "FEMALE", "Internist"],
  [121, "Joseph Habimana", "CAPTAIN", "MALE", "Orthopaedic surgeon"],
  [122, "Chantal Ingabire", "MAJOR", "FEMALE", "Gynaecologist"],
  [123, "Emmanuel Bizimana", "CAPTAIN", "MALE", "Dentist"],
  [124, "Solange Mukeshimana", "CAPTAIN", "FEMALE", "Ophthalmologist"],
  [125, "Olivier Kayitare", "LIEUTENANT", "MALE", "Dermatologist"],
  [126, "Diane Uwamahoro", "MAJOR", "FEMALE", "Neurologist"],
  [127, "Fabrice Nsengimana", "LIEUTENANT_COLONEL", "MALE", "Oncologist"],
  [128, "Innocent Ntwari", "MAJOR", "MALE", "Surgeon"],
  [129, "Josiane Umutoni", "CAPTAIN", "FEMALE", "Pulmonologist"],
  [130, "Theogene Munyaneza", "CAPTAIN", "MALE", "Emergency physician"],
  [131, "Ange Iradukunda", "LIEUTENANT", "FEMALE", "General practitioner"],
  [132, "Yves Rugamba", "CAPTAIN", "MALE", "Nutritionist"],
]
for (const [id, name, rank, gender, speciality] of MORE_DOCTORS)
  ROSTER.push({
    id,
    name,
    rank,
    serviceNumber: `SN-${String(id * 97).padStart(5, "0")}`,
    unit: "Medical",
    serviceStatus: "ACTIVE_DUTY",
    healthStatus: "FIT",
    gender,
    phone: `+2438121234${id - 80}`,
    speciality,
  })

// Two already in the list above are doctors too.
ROSTER.find((r) => r.id === 104)!.speciality = "Cardiologist"
ROSTER.find((r) => r.id === 109)!.speciality = "General practitioner"

/** The doctors: everyone in the Medical unit. */
const DOCTOR_ROSTER = ROSTER.filter((person) => person.unit === "Medical")

/** The wards to start with. The administrator changes them in Wards & beds. */
const SEED_WARDS: WardRecord[] = [
  {
    id: "medical",
    name: "Medical ward",
    where: "Block B, ground floor",
    kind: "adults",
    beds: 20,
    price: 36000,
    nurse: "Jean Nkurunziza",
    open: true,
  },
  {
    id: "surgical",
    name: "Surgical ward",
    where: "Block C, first floor",
    kind: "adults",
    beds: 16,
    price: 44000,
    nurse: "Alice Uwera",
    open: true,
  },
  {
    id: "maternity",
    name: "Maternity",
    where: "Block A, first floor",
    kind: "women",
    beds: 10,
    price: 30000,
    nurse: "Rose Mukamurenzi",
    open: true,
  },
  {
    id: "children",
    name: "Children",
    where: "Block A, ground floor",
    kind: "children",
    beds: 12,
    price: 24000,
    nurse: "Claudine Mukarugwiza",
    open: true,
  },
  {
    id: "icu",
    name: "Intensive Care Unit (ICU)",
    where: "Block B, first floor",
    kind: "mixed",
    beds: 6,
    price: 90000,
    nurse: "Alice Uwera",
    open: true,
  },
]

/** The nurses who can be put in charge of a ward. */
const NURSES = [
  "Jean Nkurunziza",
  "Alice Uwera",
  "Rose Mukamurenzi",
  "Claudine Mukarugwiza",
]
const WARD_KINDS = ["adults", "men", "women", "children", "mixed"]

/** Each doctor's consulting room. A fixed list until rooms can be set. */
const ROOMS: Record<number, string> = {
  109: "Room 1",
  116: "Room 2",
  117: "Room 3",
  104: "Room 4",
  118: "Room 5",
  119: "Room 6",
}

const GENDER_FROM_MMS = { MALE: "Male", FEMALE: "Female" } as const

/** A soldier as a patient: everything about who they are comes from the
 *  roster, so nobody types it in again. "Jean Claude Mugabo" becomes first
 *  name Jean, middle name Claude, last name Mugabo. */
function patientFromRoster(
  person: Omit<RosterPerson, "patientId">,
  id: string,
  number: number,
  createdAt: string
): Patient {
  const names = person.name.trim().split(/\s+/)
  const firstName = names[0] ?? person.name
  const lastName = names.length > 1 ? names[names.length - 1] : ""
  const middleName = names.slice(1, -1).join(" ") || undefined
  const kin = person.nextOfKin
  return {
    id,
    number,
    firstName,
    middleName,
    lastName,
    dateOfBirth: person.dateOfBirth,
    sex: person.gender && GENDER_FROM_MMS[person.gender],
    phone: person.phone,
    emergencyContacts: kin?.phone
      ? [
          {
            phone: kin.phone,
            relationship: [kin.relationship, kin.name && `(${kin.name})`]
              .filter(Boolean)
              .join(" "),
          },
        ]
      : [],
    militaryId: person.id,
    serviceNumber: person.serviceNumber,
    rank: person.rank,
    unit: person.unit,
    bloodGroup: person.bloodGroup,
    createdAt,
  }
}

// ── Sample data ─────────────────────────────────────────────────────────────

function daysAgo(days: number, hour = 9) {
  const date = new Date()
  date.setDate(date.getDate() - days)
  date.setHours(hour, 0, 0, 0)
  return date.toISOString()
}

/** A Kigali time on a day counted from today: (0, "08:20") is today 08:20. */
function onDay(days: number, time: string) {
  const [hours, minutes] = time.split(":").map(Number)
  return kigaliIso(addDays(kigaliDate(new Date()), days), hours * 60 + minutes)
}

const WEEKDAYS_ONLY = (from: string, to: string): Schedule["days"] => ({
  monday: { from, to },
  tuesday: { from, to },
  wednesday: { from, to },
  thursday: { from, to },
  friday: { from, to },
  saturday: null,
  sunday: null,
})

/** Weekdays, plus a Saturday morning. */
const WITH_SATURDAY = (from: string, to: string): Schedule["days"] => ({
  ...WEEKDAYS_ONLY(from, to),
  saturday: { from: "08:00", to: "12:00" },
})

/** Every day of the week, for the emergency team. */
const EVERY_DAY = (from: string, to: string): Schedule["days"] => ({
  ...WEEKDAYS_ONLY(from, to),
  saturday: { from, to },
  sunday: { from, to },
})

/** Sample schedules: every department has at least one doctor. */
function seedSchedules(): Record<number, Schedule> {
  const lunch = { breakFrom: "12:00", breakTo: "13:00" }
  const doctor = (
    departments: string[],
    services: string[],
    days: Schedule["days"],
    slotMinutes = DEFAULT_SLOT_MINUTES
  ): Schedule => ({ departments, services, slotMinutes, ...lunch, days })
  return {
    119: doctor(
      ["Surgery"],
      ["General Surgery", "Orthopedics"],
      WEEKDAYS_ONLY("08:00", "15:00")
    ),
    120: doctor(
      ["Internal Medicine"],
      ["Endocrinology", "Nephrology", "Rheumatology"],
      WITH_SATURDAY("08:00", "16:00")
    ),
    121: doctor(
      ["Surgery"],
      ["Orthopedics", "Physiotherapy & Rehabilitation"],
      WITH_SATURDAY("08:00", "16:00")
    ),
    122: doctor(
      ["Gynecology"],
      ["Gynecology", "Obstetrics & Maternity"],
      WITH_SATURDAY("08:00", "16:00")
    ),
    123: doctor(
      ["Surgery"],
      ["Dentistry"],
      WITH_SATURDAY("08:00", "16:00"),
      30
    ),
    124: doctor(
      ["Surgery"],
      ["Ophthalmology", "ENT (Ear, Nose & Throat)"],
      WITH_SATURDAY("08:00", "16:00")
    ),
    125: doctor(
      ["Internal Medicine"],
      ["Dermatology", "Infectious Diseases", "Preventive Medicine"],
      WITH_SATURDAY("08:00", "16:00")
    ),
    126: doctor(
      ["Internal Medicine"],
      ["Neurology", "Psychiatry"],
      WITH_SATURDAY("08:00", "16:00"),
      30
    ),
    127: doctor(
      ["Internal Medicine"],
      ["Gastroenterology", "Hematology", "Oncology"],
      WITH_SATURDAY("08:00", "16:00")
    ),
    128: doctor(
      ["Surgery"],
      ["General Surgery", "Urology", "Neurosurgery"],
      WITH_SATURDAY("08:00", "16:00")
    ),
    129: doctor(
      ["Internal Medicine"],
      ["Pulmonology", "Cardiology"],
      WITH_SATURDAY("08:00", "16:00")
    ),
    130: doctor(
      ["Emergency Department"],
      ["Resuscitation", "Trauma Care", "Minor Procedures & Wound Care"],
      EVERY_DAY("07:00", "19:00")
    ),
    131: doctor(
      ["Emergency Department", "Internal Medicine"],
      ["Medical Emergencies", "Short-stay Observation", "General Consultation"],
      EVERY_DAY("08:00", "17:00")
    ),
    132: doctor(
      ["Pediatrics", "Internal Medicine"],
      [
        "Child Malnutrition",
        "Under-five Clinic (Growth & Vaccination)",
        "Nutrition & Dietetics",
      ],
      WITH_SATURDAY("08:00", "16:00")
    ),
    109: {
      departments: ["Internal Medicine"],
      services: ["General Medicine"],
      slotMinutes: DEFAULT_SLOT_MINUTES,
      ...lunch,
      days: WEEKDAYS_ONLY("08:00", "16:00"),
    },
    116: {
      departments: ["Internal Medicine"],
      services: ["General Medicine"],
      slotMinutes: DEFAULT_SLOT_MINUTES,
      ...lunch,
      days: WITH_SATURDAY("09:00", "17:00"),
    },
    117: {
      departments: ["Internal Medicine"],
      services: ["General Medicine"],
      slotMinutes: DEFAULT_SLOT_MINUTES,
      days: {
        ...WEEKDAYS_ONLY("08:00", "12:00"),
        tuesday: null,
        friday: null,
      },
    },
    104: {
      departments: ["Internal Medicine"],
      services: ["Cardiology"],
      slotMinutes: 30,
      days: {
        ...WEEKDAYS_ONLY("09:00", "13:00"),
        monday: null,
        wednesday: null,
        friday: null,
      },
    },
    118: {
      departments: ["Pediatrics", "Internal Medicine"],
      services: [
        "General Pediatrics",
        "Neonatology",
        "Sickle Cell Clinic",
        "General Medicine",
      ],
      slotMinutes: DEFAULT_SLOT_MINUTES,
      ...lunch,
      days: WEEKDAYS_ONLY("08:00", "14:00"),
    },
  }
}

/** Why people book, by department; anything else is a general visit. */
const BOOKING_REASONS: Record<string, string[]> = {
  "Internal Medicine": [
    "Blood pressure review",
    "Diabetes follow-up",
    "Chest pain follow-up",
  ],
  Gynecology: ["Antenatal visit", "Ultrasound", "Family planning"],
  Surgery: ["Wound review", "Fracture follow-up", "Pre-operation check"],
  Pediatrics: ["Vaccination", "Fever", "Growth check"],
  "Emergency Department": ["Injury review", "Wound dressing"],
}
const GENERAL_REASONS = [
  "Follow-up",
  "New complaint",
  "Results review",
  "Check-up",
]

/** Bookings over the last six days and the next six, so the calendar looks
 *  lived in, while every doctor keeps most of their slots free to book. */
function weekBookings(
  patientIds: string[],
  schedules: Record<number, Schedule>,
  existing: Appointment[]
): Appointment[] {
  // A fixed sequence, so the same data comes back after every reset.
  let state = 20261222
  const random = () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]
  const today = kigaliDate(new Date())
  const soon = kigaliMinutes(new Date()) + 30
  const taken = new Set(existing.map((a) => `${a.doctorId}@${a.startsAt}`))
  const booked = new Set(
    existing.map((a) => `${a.patientId}@${kigaliDate(a.startsAt)}`)
  )
  const out: Appointment[] = []
  for (let offset = -6; offset <= 6; offset++) {
    const date = addDays(today, offset)
    // Past days were fuller; the coming days fill up as they get closer.
    const share = offset < 0 ? 0.11 : Math.max(0.05, 0.13 - offset * 0.012)
    for (const [key, schedule] of Object.entries(schedules)) {
      const doctorId = Number(key)
      for (const start of doctorSlots(schedule, date)) {
        // Today's queue is set up by hand; only book what is still to come.
        if (offset === 0 && start < soon) continue
        if (random() >= share) continue
        const startsAt = kigaliIso(date, start)
        if (taken.has(`${doctorId}@${startsAt}`)) continue
        // No patient booked on two days in a row.
        const near = (id: string) =>
          [-1, 0, 1].some((d) => booked.has(`${id}@${addDays(date, d)}`))
        let patientId = ""
        for (let tries = 0; tries < 8 && !patientId; tries++) {
          const candidate = pick(patientIds)
          if (!near(candidate)) patientId = candidate
        }
        if (!patientId) continue
        taken.add(`${doctorId}@${startsAt}`)
        booked.add(`${patientId}@${date}`)
        const department = pick(schedule.departments)
        const roll = random()
        out.push({
          id: `w${out.length + 1}`,
          patientId,
          department,
          doctorId,
          reason: pick(BOOKING_REASONS[department] ?? GENERAL_REASONS),
          startsAt,
          status:
            offset < 0
              ? roll < 0.8
                ? "checked-in"
                : roll < 0.92
                  ? "no-show"
                  : "cancelled"
              : roll < 0.93
                ? "scheduled"
                : "cancelled",
        })
      }
    }
  }
  return out
}

/** The ward's dose times for "how often" as the doctor wrote it. */
function timesFor(often: string) {
  const text = often.toLowerCase()
  if (/when|needed|prn|if /.test(text) && !/every|times|once|twice/.test(text))
    return []
  if (/every\s*4/.test(text))
    return ["02:00", "06:00", "10:00", "14:00", "18:00", "22:00"]
  if (/every\s*6|4 times|four times|qid/.test(text))
    return ["00:00", "06:00", "12:00", "18:00"]
  if (/every\s*8|3 times|three times|tds|tid/.test(text))
    return ["06:00", "14:00", "22:00"]
  if (/every\s*12|2 times|twice|bd|bid/.test(text)) return ["06:00", "18:00"]
  if (/once|daily|every\s*24|a day/.test(text)) return ["08:00"]
  return []
}

/** A sample set of vitals, as the nurse would record them. */
function nurseVitals(
  takenAt: string,
  values: Omit<Vitals, "takenAt" | "takenBy">
): Vitals {
  return { takenAt, takenBy: "Jean Nkurunziza", ...values }
}

/** Sample ward charts for the patients already in a bed. */
function chartSeed(admissions: Admission[]) {
  const today = kigaliDay(new Date().toISOString())
  const nowMinutes = kigaliMinutes(new Date())
  const order = (
    id: string,
    medicine: string,
    dose: string,
    often: string,
    startedAt: string,
    by: string
  ): Order => ({
    id,
    medicine,
    dose,
    often,
    times: timesFor(often),
    startedAt,
    by,
  })
  const note = (
    kind: StayNote["kind"],
    text: string,
    by: string,
    role: string,
    at: string
  ): StayNote => ({
    id: newId(),
    kind,
    text,
    by,
    role,
    at,
  })
  /** Doses already due today are given, except the ones listed as missed. */
  const givenToday = (
    orders: Order[],
    missed: Record<string, string> = {}
  ): Dose[] =>
    orders.flatMap((o) =>
      o.times
        .filter((time) => {
          const [h, m] = time.split(":").map(Number)
          return h * 60 + m <= nowMinutes - 60
        })
        .map((time) => ({
          orderId: o.id,
          day: today,
          time,
          status: missed[o.id + time]
            ? ("missed" as const)
            : ("given" as const),
          reason: missed[o.id + time],
          by: time < "07:00" ? "Alice Mukeshimana" : "Jean Nkurunziza",
          at: new Date().toISOString(),
        }))
    )
  const v = (
    days: number,
    hour: number,
    by: string,
    values: Omit<Vitals, "takenAt" | "takenBy">
  ): Vitals => ({
    takenAt: daysAgo(days, hour),
    takenBy: by,
    ...values,
  })
  const charts: Record<
    string,
    Pick<Admission, "orders" | "notes" | "observations"> & {
      missed?: Record<string, string>
    }
  > = {
    s5: {
      orders: [
        order(
          "o1",
          "Artesunate IV",
          "170 mg",
          "Every 12 h",
          daysAgo(2, 9),
          "Jean Paul Nkurunziza"
        ),
        order(
          "o2",
          "Paracetamol",
          "1 g by mouth",
          "Every 6 h",
          daysAgo(2, 9),
          "Jean Paul Nkurunziza"
        ),
        order(
          "o3",
          "Ringer's lactate",
          "1 L IV",
          "Every 8 h",
          daysAgo(2, 9),
          "Jean Paul Nkurunziza"
        ),
        order(
          "o4",
          "Ondansetron",
          "4 mg IV",
          "When needed for vomiting",
          daysAgo(2, 9),
          "Jean Paul Nkurunziza"
        ),
      ],
      missed: { o3: "" },
      notes: [
        note(
          "admission",
          "Admitted from OPD: malaria with repeated vomiting, temperature 39.4, could not keep tablets down. First artesunate dose given in OPD.",
          "Jean Paul Nkurunziza",
          "doctor",
          daysAgo(2, 9)
        ),
        note(
          "round",
          "Fever 38.6 but falling. Still nauseous. Continue IV artesunate and fluids, ondansetron if vomiting.",
          "Jean Paul Nkurunziza",
          "doctor",
          daysAgo(1, 8)
        ),
        note(
          "nursing",
          "Slept well. Temperature 37.4. Drinking water, no vomiting since yesterday afternoon.",
          "Alice Mukeshimana",
          "nurse",
          daysAgo(0, 2)
        ),
        note(
          "round",
          "No fever overnight, eating breakfast. Keep IV artesunate today; switch to tablets tomorrow if he stays without fever.",
          "Jean Paul Nkurunziza",
          "doctor",
          daysAgo(0, 8)
        ),
      ],
      observations: [
        v(2, 11, "Jean Nkurunziza", {
          temperature: 39.4,
          pulse: 118,
          systolic: 104,
          diastolic: 66,
          spo2: 96,
          respiration: 24,
        }),
        v(2, 22, "Alice Mukeshimana", {
          temperature: 38.9,
          pulse: 108,
          systolic: 100,
          diastolic: 62,
          spo2: 97,
          respiration: 22,
        }),
        v(1, 8, "Jean Nkurunziza", {
          temperature: 38.6,
          pulse: 102,
          systolic: 108,
          diastolic: 70,
          spo2: 97,
          respiration: 20,
        }),
        v(1, 20, "Alice Mukeshimana", {
          temperature: 37.8,
          pulse: 92,
          systolic: 112,
          diastolic: 72,
          spo2: 98,
          respiration: 18,
        }),
        v(0, 6, "Alice Mukeshimana", {
          temperature: 37.2,
          pulse: 84,
          systolic: 118,
          diastolic: 76,
          spo2: 98,
          respiration: 16,
        }),
      ],
    },
    s2: {
      orders: [
        order(
          "o5",
          "ORS",
          "200 mL by mouth",
          "Every 4 h",
          daysAgo(0, 9),
          "Grace Mukamana"
        ),
        order(
          "o6",
          "Zinc",
          "20 mg",
          "Once a day",
          daysAgo(0, 9),
          "Grace Mukamana"
        ),
      ],
      notes: [
        note(
          "admission",
          "Admitted with dehydration after 2 days of diarrhoea. Watch urine output.",
          "Grace Mukamana",
          "doctor",
          daysAgo(0, 9)
        ),
      ],
      observations: [
        v(0, 9, "Jean Nkurunziza", {
          temperature: 38.1,
          pulse: 132,
          respiration: 30,
          weight: 14,
        }),
      ],
    },
    s4: {
      orders: [
        order(
          "o7",
          "Insulin (regular)",
          "8 units",
          "3 times a day",
          daysAgo(4, 9),
          "Claudine Uwase"
        ),
      ],
      notes: [
        note(
          "admission",
          "Admitted with blood sugar 22 mmol/L.",
          "Claudine Uwase",
          "doctor",
          daysAgo(4, 9)
        ),
        note(
          "round",
          "Sugar between 6 and 9 for two days. Ready to go home with insulin pen teaching.",
          "Claudine Uwase",
          "doctor",
          daysAgo(0, 8)
        ),
      ],
      observations: [
        v(4, 9, "Jean Nkurunziza", {
          sugar: 22,
          pulse: 96,
          systolic: 138,
          diastolic: 88,
        }),
        v(0, 7, "Alice Mukeshimana", {
          sugar: 7.4,
          pulse: 78,
          systolic: 126,
          diastolic: 80,
        }),
      ],
    },
  }
  for (const a of admissions) {
    const chart = charts[a.id]
    a.orders = chart?.orders ?? []
    a.notes =
      chart?.notes ??
      (a.status === "admitted"
        ? [
            note(
              "admission",
              `Admitted: ${a.reason}.`,
              doctorName(a.doctorId)?.replace(/^.*Dr\. /, "") ?? "Ward",
              "doctor",
              a.admittedAt ?? a.requestedAt
            ),
          ]
        : [])
    a.observations = chart?.observations ?? []
    a.doses = givenToday(
      a.orders,
      chart?.missed
        ? Object.fromEntries(
            Object.keys(chart.missed).map((id) => {
              const o = a.orders!.find((x) => x.id === id)!
              const time = o.times
                .filter((t) => {
                  const [h, m] = t.split(":").map(Number)
                  return h * 60 + m <= nowMinutes - 60
                })
                .at(-1)
              return [id + time, "IV line blocked; re-sited, bag started late."]
            })
          )
        : {}
    )
  }
}

/** The pharmacy's shelves, today's prescriptions and the wards' requests. */
function pharmacySeed(
  ago: (minutes: number) => string,
  encounters: Encounter[],
  admissions: Admission[]
) {
  const month = (ahead: number) => {
    const d = new Date()
    d.setUTCDate(15)
    d.setUTCMonth(d.getUTCMonth() + ahead)
    return d.toISOString().slice(0, 7)
  }
  // [medicine, batch, months to expiry, left, received days ago]
  const shelf: [string, string, number, number, number][] = [
    ["amox", "AMX-2311", 3, 96, 100],
    ["amox", "AMX-2406", 18, 144, 4],
    ["amox-syr", "AMS-2402", 9, 12, 60],
    ["cef", "CFX-2307", 1, 46, 120],
    ["cipro", "CIP-2405", 20, 300, 40],
    ["metro", "MTZ-2403", 14, 260, 40],
    ["artl", "ART-2309", 2, 312, 90],
    ["artes", "ATS-2404", 15, 80, 30],
    ["para", "PCM-2405", 23, 1200, 4],
    ["para", "PCM-2312", 10, 600, 100],
    ["ibu", "IBU-2404", 16, 400, 30],
    ["pred", "PRD-2403", 12, 500, 60],
    ["metf", "MET-2311", 5, 35, 100],
    ["ins-reg", "INR-2405", 7, 24, 30],
    ["amlo", "AML-2404", 19, 260, 30],
    ["furo", "FUR-2402", 11, 180, 60],
    ["omep", "OMP-2309", 2, 420, 90],
    ["ors", "ORS-2404", 24, 300, 30],
    ["ringer", "RL-2405", 20, 120, 4],
    ["zinc", "ZNC-2403", 13, 200, 60],
    ["ferr", "FER-2406", 20, 900, 4],
    ["oxy", "OXY-2404", 6, 40, 30],
  ]
  const batches: Batch[] = shelf.map(
    ([medicineId, batchNo, months, left, received]) => ({
      id: `b-${batchNo}`,
      medicineId,
      batchNo,
      expiry: month(months),
      left,
      receivedAt: daysAgo(received),
    })
  )
  const PM = "Patrick Mugisha"
  const movements: Movement[] = batches
    .filter((b) => kigaliDay(b.receivedAt) === kigaliDay(daysAgo(4)))
    .map((b) => ({
      id: newId(),
      itemId: b.medicineId,
      change: b.left,
      kind: "delivery" as const,
      text: "KEMSA · DN 48812",
      batchNo: b.batchNo,
      by: PM,
      at: b.receivedAt,
    }))
  movements.push(
    {
      id: newId(),
      itemId: "amox",
      change: -4,
      kind: "count",
      text: "Monthly count",
      batchNo: "AMX-2311",
      by: PM,
      at: daysAgo(18, 16),
    },
    {
      id: newId(),
      itemId: "amox",
      change: -21,
      kind: "given",
      text: "Chantal Mukeshimana",
      batchNo: "AMX-2311",
      by: PM,
      at: daysAgo(2, 11),
    },
    {
      id: newId(),
      itemId: "amox",
      change: -15,
      kind: "given",
      text: "Jean Claude Mugabo",
      batchNo: "AMX-2311",
      by: PM,
      at: daysAgo(3, 10),
    }
  )
  const encounter = (id: string) => encounters.find((e) => e.id === id)!
  const doctorOf = (id?: number) => doctorName(id) ?? ""
  const line = (
    medicineId: string,
    dose: string,
    often: string,
    days: string,
    done?: Partial<RxLine>
  ): RxLine => {
    const m = MEDICINES.find((x) => x.id === medicineId)!
    return {
      id: newId(),
      medicineId,
      medicine: m.name,
      dose,
      often,
      days,
      qty: quantityFor(m, often, Number(days)),
      ...done,
    }
  }
  const fromVisit = (id: string): RxLine[] =>
    (encounter(id).consultation?.prescriptions ?? []).map((p) =>
      line(
        p.medicineId ?? matchMedicine(p.medicine)!.id,
        p.dose,
        p.often,
        p.days
      )
    )
  const visitRx = (id: string, more: Partial<Rx> = {}): Rx => {
    const e = encounter(id)
    return {
      id: `rx-${id}`,
      patientId: e.patientId,
      source: "opd",
      encounterId: id,
      doctorName: doctorOf(e.doctorId),
      sentAt: e.doneAt!,
      status: "waiting",
      lines: fromVisit(id),
      ...more,
    }
  }
  const handed = (lines: RxLine[], batch: Record<string, string>) =>
    lines.map((l) =>
      batch[l.medicineId!]
        ? {
            ...l,
            outcome: "give" as const,
            given: l.qty,
            batchId: `b-${batch[l.medicineId!]}`,
            batchNo: batch[l.medicineId!],
          }
        : { ...l, outcome: "out" as const }
    )
  const s3 = admissions.find((a) => a.id === "s3")!
  const s5 = admissions.find((a) => a.id === "s5")!
  const rxs: Rx[] = [
    visitRx("e11"),
    visitRx("e12"),
    {
      id: "rx-s7",
      patientId: "p6",
      source: "discharge",
      admissionId: "s7",
      doctorName: doctorOf(116),
      sentAt: ago(13),
      status: "waiting",
      lines: [
        line("artl", "4 tablets", "Twice a day", "3"),
        line("para", "1 g", "3 times a day", "3"),
        line("ferr", "200 mg", "Once a day", "30"),
      ],
    },
    {
      id: "rx-s3",
      patientId: s3.patientId,
      source: "ward",
      admissionId: "s3",
      doctorName: doctorOf(104),
      sentAt: ago(8),
      status: "waiting",
      lines: [{ ...line("cef", "1 g IV", "Every 12 h", "3"), orderId: "o20" }],
    },
    {
      ...visitRx("e10"),
      sentAt: encounter("e10").doneAt!,
      status: "ready",
      readyAt: ago(32),
      readyBy: PM,
    },
    {
      ...visitRx("e13"),
      status: "ready",
      readyAt: ago(9),
      readyBy: PM,
    },
    {
      ...visitRx("e3"),
      status: "given",
      readyAt: ago(140),
      readyBy: PM,
      givenAt: ago(135),
      givenBy: PM,
    },
    {
      ...visitRx("e14"),
      status: "given",
      readyAt: ago(270),
      readyBy: PM,
      givenAt: ago(265),
      givenBy: PM,
    },
    {
      id: "rx-s5",
      patientId: s5.patientId,
      source: "ward",
      admissionId: "s5",
      doctorName: doctorOf(116),
      sentAt: ago(230),
      status: "given",
      lines: (s5.orders ?? []).flatMap((o) => {
        const m = matchMedicine(o.medicine)
        return m ? [{ ...line(m.id, o.dose, o.often, "3"), orderId: o.id }] : []
      }),
      readyAt: ago(215),
      readyBy: PM,
      givenAt: ago(210),
      givenBy: PM,
    },
  ]
  // What was already counted out for the ready and given ones.
  const used: Record<string, string> = {
    amlo: "AML-2404",
    ibu: "IBU-2404",
    para: "PCM-2312",
    pred: "PRD-2403",
    artes: "ATS-2404",
    ringer: "RL-2405",
    ors: "ORS-2404",
    zinc: "ZNC-2403",
    "ins-reg": "INR-2405",
  }
  for (const rx of rxs)
    if (rx.status !== "waiting") {
      rx.lines = handed(rx.lines, used)
      for (const l of rx.lines)
        if (l.given)
          movements.push({
            id: newId(),
            itemId: l.medicineId!,
            change: -l.given,
            kind: rx.source === "ward" ? "ward" : "given",
            text:
              rx.source === "ward"
                ? `${SEED_WARDS.find((w) => w.id === admissions.find((a) => a.id === rx.admissionId)?.ward)?.name} · ${admissions.find((a) => a.id === rx.admissionId)?.bed}`
                : patientNameOf(rx.patientId),
            batchNo: l.batchNo,
            by: PM,
            at: rx.readyAt!,
          })
    }
  const supplies = SUPPLIES.map((s) => ({
    ...s,
    onHand:
      {
        "gloves-m": 34,
        "syringe-5": 1250,
        "cannula-20": 60,
        gauze: 48,
        "giving-set": 0,
        "catheter-16": 22,
        tape: 55,
        bleach: 26,
        soap: 15,
        "floor-cleaner": 0,
        "bin-bags": 34,
        mop: 12,
        broom: 9,
        bucket: 4,
        "paper-a4": 41,
        pens: 3,
        register: 18,
        binder: 22,
        toner: 5,
        forms: 12,
      }[s.id] ?? 0,
  }))
  const weekly: Record<string, number> = {
    "gloves-m": 9,
    "syringe-5": 310,
    "cannula-20": 42,
    gauze: 11,
    "giving-set": 25,
    "catheter-16": 3,
    tape: 14,
    bleach: 18,
    soap: 4,
    "floor-cleaner": 6,
    "bin-bags": 10,
    mop: 3,
    broom: 1,
    bucket: 2,
    "paper-a4": 12,
    pens: 2,
    register: 3,
    binder: 4,
    toner: 1,
    forms: 9,
  }
  for (const s of supplies)
    for (const [days, share] of [
      [2, 0.5],
      [5, 0.5],
    ] as const)
      movements.push({
        id: newId(),
        itemId: s.id,
        change: -Math.round(weekly[s.id] * share),
        kind: "issued",
        text: days === 2 ? "Medical ward" : "Surgical ward",
        by: PM,
        at: daysAgo(days, 11),
      })
  const request = (
    id: string,
    from: string,
    by: string,
    minutes: number,
    items: [string, number][],
    byId?: string
  ): SupplyRequest => ({
    id,
    store: SUPPLIES.find((x) => x.id === items[0][0])!.store,
    ward: isDepartment(from) ? "" : from,
    department: isDepartment(from) ? from : undefined,
    by,
    byId,
    at: ago(minutes),
    status: "waiting",
    items: items.map(([supplyId, asked]) => ({ supplyId, asked })),
  })
  const supplyRequests: SupplyRequest[] = [
    request("r1", "medical", "Alice Mukeshimana", 106, [
      ["gloves-m", 4],
      ["syringe-5", 100],
      ["cannula-20", 30],
      ["giving-set", 10],
    ]),
    request("r2", "surgical", "Alice Uwera", 53, [
      ["gauze", 6],
      ["gloves-m", 3],
    ]),
    request("r3", "maternity", "Rose Mukamurenzi", 28, [
      ["catheter-16", 5],
      ["syringe-5", 50],
    ]),
    request("r4", "children", "Claudine Mukarugwiza", 17, [
      ["cannula-20", 20],
      ["giving-set", 8],
    ]),
    request("r5", "medical", "Alice Mukeshimana", 74, [
      ["bleach", 6],
      ["floor-cleaner", 2],
      ["bin-bags", 4],
    ]),
    request("r6", "maternity", "Rose Mukamurenzi", 39, [
      ["soap", 2],
      ["mop", 2],
    ]),
    request("r7", "surgical", "Alice Uwera", 95, [
      ["register", 2],
      ["pens", 1],
      ["forms", 5],
    ]),
    request("r8", "children", "Claudine Mukarugwiza", 22, [
      ["paper-a4", 4],
      ["toner", 1],
    ]),
    request(
      "r9",
      "laboratory",
      "Diane Iradukunda",
      64,
      [
        ["gloves-m", 5],
        ["syringe-5", 50],
      ],
      "u5"
    ),
    request("r10", "emergency", "Olivier Habineza", 31, [
      ["gauze", 10],
      ["cannula-20", 25],
      ["gloves-m", 6],
    ]),
    request(
      "r11",
      "reception",
      "Eric Habimana",
      48,
      [
        ["forms", 10],
        ["register", 2],
        ["paper-a4", 3],
      ],
      "u2"
    ),
    request("r12", "billing", "Vestine Bizimana", 12, [
      ["toner", 1],
      ["pens", 2],
    ]),
    request("r13", "cleaning", "Solange Habineza", 57, [
      ["bleach", 10],
      ["soap", 6],
      ["bin-bags", 8],
    ]),
  ]
  return {
    medicines: MEDICINES.map((m) => ({ ...m })),
    batches,
    movements,
    rxs,
    supplies,
    supplyRequests,
    equipment: seedEquipment(),
    deliveries: [
      {
        id: "d1",
        kind: "medicine" as const,
        supplier: "kemsa",
        note: "DN 48812",
        lines: 18,
        at: daysAgo(4),
        by: PM,
      },
    ],
  }
}

/** A seeded patient's name, before the database exists. */
function patientNameOf(id: string) {
  const index = Number(id.slice(1)) - 1
  const civilians = [
    "Solange Habineza",
    "Kevin Umutoni",
    "Jean Bosco Ndayisaba",
    "Vestine Bizimana",
    "Paul Habimana",
  ]
  return index < 13 ? ROSTER[index].name : civilians[index - 13]
}

/** A believable week behind the sample: about 30 patients a weekday,
 *  fewer on Saturday, few on Sunday. */
function pastVisitCounts() {
  const today = kigaliDate(new Date())
  const byWeekday = [9, 34, 29, 31, 27, 32, 18] // Sunday first
  const counts: Record<string, number> = {}
  for (let back = 1; back <= 13; back++) {
    const day = addDays(today, -back)
    counts[day] = byWeekday[new Date(`${day}T12:00:00Z`).getUTCDay()]
  }
  return counts
}

function seed(): Db {
  const registeredAt = [
    daysAgo(40),
    daysAgo(31),
    daysAgo(20),
    daysAgo(12),
    daysAgo(6),
    daysAgo(0, 8),
    daysAgo(0, 10),
    daysAgo(60),
    daysAgo(45),
    daysAgo(33),
    daysAgo(25),
    daysAgo(18),
    daysAgo(70),
  ]
  const patients = registeredAt.map((createdAt, index) =>
    patientFromRoster(ROSTER[index], `p${index + 1}`, index + 1, createdAt)
  )
  // Family members and civilians, registered by hand.
  const civilians: [string, string, string, string][] = [
    ["Solange", "Habineza", "Female", "1996-02-11"],
    ["Kevin", "Umutoni", "Male", "2019-07-30"],
    ["Jean Bosco", "Ndayisaba", "Male", "1988-10-04"],
    ["Vestine", "Bizimana", "Female", "1967-05-21"],
    ["Paul", "Habimana", "Male", "1993-12-15"],
  ]
  // More people, so a week of bookings isn't the same few names.
  const firstNames = [
    ["Aimable", "Male"],
    ["Béatrice", "Female"],
    ["Claude", "Male"],
    ["Denise", "Female"],
    ["Elie", "Male"],
    ["Francine", "Female"],
    ["Gilbert", "Male"],
    ["Honorine", "Female"],
    ["Isaac", "Male"],
    ["Jeanne", "Female"],
    ["Kizito", "Male"],
    ["Laetitia", "Female"],
    ["Moïse", "Male"],
    ["Nadine", "Female"],
    ["Oscar", "Male"],
    ["Pascaline", "Female"],
    ["Robert", "Male"],
    ["Sandrine", "Female"],
    ["Thierry", "Male"],
    ["Valentine", "Female"],
  ] as const
  const lastNames = [
    "Mutabazi",
    "Uwase",
    "Nshuti",
    "Kabera",
    "Murekatete",
    "Hakizimana",
    "Mukamurenzi",
    "Twagirayezu",
    "Nyiraneza",
    "Rukundo",
    "Kamanzi",
    "Uwimbabazi",
    "Ndikumana",
    "Kalisa",
    "Mahoro",
  ]
  for (let i = 0; i < 60; i++) {
    const [firstName, sex] = firstNames[i % firstNames.length]
    const year = 1960 + ((i * 7) % 60)
    civilians.push([
      firstName,
      lastNames[(i * 4) % lastNames.length],
      sex,
      `${year}-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`,
    ])
  }
  for (const [firstName, lastName, sex, dateOfBirth] of civilians) {
    const number = patients.length + 1
    patients.push({
      id: `p${number}`,
      number,
      firstName,
      lastName,
      sex,
      dateOfBirth,
      phone: `+24381${String(3100000 + number * 7919).slice(-7)}`,
      createdAt: daysAgo(10 + number),
    })
  }
  const appointments: Appointment[] = [
    {
      id: "a1",
      patientId: "p1",
      department: "Internal Medicine",
      doctorId: 109,
      reason: "Follow-up",
      startsAt: onDay(0, "08:00"),
      status: "checked-in",
    },
    {
      id: "a2",
      patientId: "p5",
      department: "Internal Medicine",
      reason: "Headaches",
      startsAt: onDay(0, "08:20"),
      status: "scheduled",
    },
    {
      id: "a3",
      patientId: "p3",
      department: "Internal Medicine",
      doctorId: 116,
      startsAt: onDay(0, "09:00"),
      status: "scheduled",
    },
    {
      id: "a4",
      patientId: "p2",
      department: "Internal Medicine",
      doctorId: 109,
      reason: "Cough",
      startsAt: onDay(0, "10:20"),
      status: "scheduled",
    },
    {
      id: "a5",
      patientId: "p7",
      department: "Internal Medicine",
      startsAt: onDay(0, "10:40"),
      status: "scheduled",
    },
    {
      id: "a6",
      patientId: "p6",
      department: "Internal Medicine",
      doctorId: 117,
      startsAt: onDay(0, "11:00"),
      status: "cancelled",
    },
    {
      id: "a7",
      patientId: "p1",
      department: "Internal Medicine",
      doctorId: 109,
      reason: "Lab results",
      startsAt: onDay(0, "14:00"),
      status: "scheduled",
    },
    {
      id: "a8",
      patientId: "p1",
      department: "Internal Medicine",
      doctorId: 104,
      reason: "Blood pressure review",
      startsAt: onDay(1, "09:30"),
      status: "scheduled",
    },
    {
      id: "a9",
      patientId: "p3",
      department: "Pediatrics",
      doctorId: 118,
      startsAt: onDay(1, "08:40"),
      status: "scheduled",
    },
    {
      id: "a10",
      patientId: "p2",
      department: "Internal Medicine",
      doctorId: 109,
      reason: "Cough",
      startsAt: onDay(-3, "10:00"),
      status: "checked-in",
    },
    {
      // Never came: becomes a no-show when the data loads.
      id: "a11",
      patientId: "p5",
      department: "Internal Medicine",
      doctorId: 116,
      startsAt: onDay(-1, "14:00"),
      status: "scheduled",
    },
  ]
  appointments.push(
    ...weekBookings(
      patients.map((p) => p.id),
      seedSchedules(),
      appointments
    )
  )
  // Today's queue, timed from now so the waits look real.
  const ago = (minutes: number) =>
    new Date(Date.now() - minutes * 60_000).toISOString()
  const visit = (
    id: string,
    patientId: string,
    department: string,
    arrivedAt: string,
    status: QueueStatus,
    more: Partial<Encounter> = {}
  ): Encounter => ({
    id,
    number: 0,
    ticket: "",
    patientId,
    department,
    arrivedAt,
    status,
    priority: "normal",
    ...more,
  })
  const encounters: Encounter[] = [
    visit("e3", "p1", "Internal Medicine", ago(190), "done", {
      appointmentId: "a1",
      doctorId: 109,
      calledAt: ago(170),
      startedAt: ago(168),
      doneAt: ago(150),
      vitals: nurseVitals(ago(180), {
        systolic: 124,
        diastolic: 80,
        pulse: 76,
        temperature: 36.8,
        spo2: 98,
      }),
      consultation: {
        complaint: "Sore throat and runny nose for 3 days",
        examination: "Throat red, no fever, chest clear.",
        diagnoses: [
          { code: "J06.9", label: "Upper respiratory infection", main: true },
        ],
        prescriptions: [
          {
            medicine: "Paracetamol 500 mg",
            dose: "2 tablets",
            often: "Every 6 h if needed",
            days: "3",
          },
        ],
        outcome: "home",
      },
    }),
    visit("e10", "p4", "Internal Medicine", ago(160), "done", {
      doctorId: 118,
      calledAt: ago(140),
      startedAt: ago(138),
      doneAt: ago(120),
      vitals: nurseVitals(ago(150), {
        systolic: 152,
        diastolic: 96,
        pulse: 82,
        temperature: 36.6,
        spo2: 98,
      }),
      consultation: {
        complaint: "Headaches in the morning",
        examination: "Blood pressure high on two readings.",
        diagnoses: [
          { code: "I10", label: "Essential hypertension", main: true },
        ],
        prescriptions: [
          {
            medicine: "Amlodipine 5 mg",
            dose: "1 tablet",
            often: "Once a day",
            days: "30",
          },
        ],
        outcome: "follow-up",
        followUpAt: onDay(28, "09:00"),
      },
    }),
    visit("e5", "p8", "Internal Medicine", ago(70), "with-doctor", {
      doctorId: 109,
      calledAt: ago(14),
      startedAt: ago(12),
    }),
    visit("e1", "p6", TRIAGE, ago(48), "waiting"),
    visit("e6", "p9", "Internal Medicine", ago(40), "called", {
      doctorId: 116,
      calledAt: ago(2),
    }),
    // Triaged and sent to Internal Medicine: waiting for the doctor.
    visit("e2", "p7", "Internal Medicine", ago(35), "waiting", {
      vitals: nurseVitals(ago(25), {
        systolic: 138,
        diastolic: 86,
        pulse: 72,
        temperature: 36.9,
        spo2: 97,
        weight: 68,
        height: 162,
        pain: 6,
        note: "Right knee swollen.",
      }),
    }),
    visit("e9", "p12", TRIAGE, ago(20), "waiting"),
    visit("e8", "p11", TRIAGE, ago(9), "waiting"),
    visit("e7", "p10", TRIAGE, ago(6), "waiting", {
      priority: "urgent",
      urgentReason: "Chest pain since this morning",
      vitals: nurseVitals(ago(4), {
        systolic: 158,
        diastolic: 98,
        pulse: 112,
        temperature: 36.7,
        spo2: 94,
        pain: 7,
      }),
    }),
    visit("e4", "p2", "Internal Medicine", daysAgo(3, 10), "cancelled", {
      appointmentId: "a10",
    }),
    // Seen today, their medicines now at the pharmacy.
    visit("e11", "p3", "Internal Medicine", ago(85), "done", {
      doctorId: 116,
      calledAt: ago(55),
      startedAt: ago(52),
      doneAt: ago(26),
      vitals: nurseVitals(ago(70), {
        systolic: 118,
        diastolic: 76,
        pulse: 88,
        temperature: 37.9,
        spo2: 96,
        weight: 62,
      }),
      consultation: {
        complaint: "Cough with phlegm for a week, wheezing at night",
        examination: "Wheeze on both sides, no crackles.",
        diagnoses: [{ code: "J20.9", label: "Acute bronchitis", main: true }],
        prescriptions: [
          {
            medicineId: "amox",
            medicine: "Amoxicillin 500 mg",
            dose: "500 mg",
            often: "3 times a day",
            days: "7",
          },
          {
            medicineId: "para",
            medicine: "Paracetamol 500 mg",
            dose: "1 g",
            often: "3 times a day",
            days: "3",
          },
          {
            medicineId: "salb",
            medicine: "Salbutamol inhaler",
            dose: "2 puffs",
            often: "When needed",
            days: "14",
          },
        ],
        outcome: "home",
      },
    }),
    visit("e12", "p5", "Internal Medicine", ago(50), "done", {
      doctorId: 118,
      calledAt: ago(30),
      startedAt: ago(28),
      doneAt: ago(4),
      consultation: {
        complaint: "Thirsty, passing water often",
        diagnoses: [{ code: "E11.9", label: "Type 2 diabetes", main: true }],
        prescriptions: [
          {
            medicineId: "metf",
            medicine: "Metformin 500 mg",
            dose: "500 mg",
            often: "Twice a day",
            days: "30",
          },
          {
            medicineId: "ins-glar",
            medicine: "Insulin glargine 100 units/ml",
            dose: "10 units",
            often: "Once a day",
            days: "30",
          },
        ],
        outcome: "follow-up",
        followUpAt: onDay(14, "09:00"),
      },
    }),
    visit("e13", "p12", "Internal Medicine", ago(70), "done", {
      doctorId: 109,
      calledAt: ago(50),
      startedAt: ago(48),
      doneAt: ago(30),
      consultation: {
        complaint: "Twisted ankle during training",
        diagnoses: [{ code: "S93.4", label: "Ankle sprain", main: true }],
        prescriptions: [
          {
            medicineId: "ibu",
            medicine: "Ibuprofen 400 mg",
            dose: "400 mg",
            often: "3 times a day",
            days: "5",
          },
        ],
        outcome: "home",
      },
    }),
    visit("e14", "p13", "Internal Medicine", ago(320), "done", {
      doctorId: 116,
      calledAt: ago(300),
      startedAt: ago(298),
      doneAt: ago(280),
      consultation: {
        complaint: "Short of breath, worse at night",
        diagnoses: [{ code: "J45.9", label: "Asthma", main: true }],
        prescriptions: [
          {
            medicineId: "salb",
            medicine: "Salbutamol inhaler",
            dose: "2 puffs",
            often: "When needed",
            days: "30",
          },
          {
            medicineId: "pred",
            medicine: "Prednisolone 5 mg",
            dose: "40 mg",
            often: "Once a day",
            days: "5",
          },
        ],
        outcome: "home",
      },
    }),
  ]
  // e2 went through triage already, so they wait for the doctor.
  const triaged = encounters.find((e) => e.id === "e2")!
  triaged.triage = {
    complaint: "Right knee pain and swelling",
    readings: triaged.vitals!,
    priority: "normal",
  }
  // Tickets in the order people arrived, counting per day and department.
  const counts = new Map<string, number>()
  for (const e of [...encounters].sort((a, b) =>
    a.arrivedAt.localeCompare(b.arrivedAt)
  )) {
    const key = `${kigaliDay(e.arrivedAt)}|${e.department}`
    e.number = (counts.get(key) ?? 0) + 1
    counts.set(key, e.number)
    e.ticket = ticketOf(e.department, e.number)
  }
  const stay = (
    id: string,
    patientId: string,
    ward: string,
    bed: number,
    days: number,
    reason: string,
    doctorId: number,
    condition: Admission["condition"],
    expectedDays: number
  ): Admission => ({
    id,
    patientId,
    ward,
    bed,
    status: "admitted",
    reason,
    source: "OPD",
    requestedBy: doctorId,
    doctorId,
    requestedAt: daysAgo(days, 8),
    admittedAt: daysAgo(days, 9),
    expectedDays,
    condition,
  })
  const admissions: Admission[] = [
    stay(
      "s1",
      "p14",
      "maternity",
      3,
      1,
      "Delivery, baby girl",
      118,
      "stable",
      2
    ),
    stay("s2", "p15", "children", 1, 0, "Dehydration", 118, "watch", 3),
    stay("s3", "p16", "surgical", 2, 3, "Appendix removed", 104, "stable", 5),
    stay(
      "s4",
      "p17",
      "medical",
      9,
      4,
      "Diabetes, unstable sugar",
      109,
      "ready",
      4
    ),
    stay("s5", "p18", "medical", 12, 2, "Malaria", 116, "stable", 5),
    {
      id: "s6",
      patientId: "p13",
      ward: "surgical",
      status: "requested",
      reason: "Fractured hip",
      source: "Emergency",
      requestedAt: ago(70),
      condition: "watch",
    },
  ]
  // Went home a little while ago; the medicines to take home are waiting.
  admissions.push({
    ...stay("s7", "p6", "medical", 14, 3, "Malaria", 116, "ready", 3),
    status: "discharged",
    dischargedAt: ago(13),
    dischargeSummary:
      "Treated for malaria with artesunate. No fever for 48 hours, eating well.",
    homeMedicines:
      "Artemether-lumefantrine 20/120 mg, Paracetamol 500 mg, Ferrous sulfate 200 mg",
  })
  chartSeed(admissions)
  // A medicine added to a ward chart this morning, not yet sent up.
  const s3 = admissions.find((a) => a.id === "s3")!
  ;(s3.orders ??= []).push({
    id: "o20",
    medicine: "Ceftriaxone 1 g",
    dose: "1 g IV",
    often: "Every 12 h",
    times: timesFor("Every 12 h"),
    startedAt: ago(8),
    by: "Jean Paul Nkurunziza",
  })
  const LAB = "Diane Iradukunda"
  const SENIOR = "Eric Nshuti"
  const order = (
    o: Partial<TestOrder> &
      Pick<
        TestOrder,
        "id" | "kind" | "patientId" | "tests" | "status" | "orderedAt"
      >
  ): TestOrder => ({
    urgent: false,
    orderedByName: doctorName(o.orderedBy) ?? "",
    ...o,
  })
  const orders: TestOrder[] = [
    order({
      id: "o1",
      kind: "lab",
      patientId: "p18",
      admissionId: "s5",
      orderedBy: 116,
      tests: ["malaria-smear"],
      status: "checked",
      orderedAt: daysAgo(2, 9),
      sampleNo: "L-2026-0131",
      collectedAt: daysAgo(2, 9),
      collectedBy: LAB,
      results: {
        "malaria-smear": {
          result: "positive",
          species: "P. falciparum",
          density: "86000",
        },
      },
      enteredAt: daysAgo(2, 10),
      enteredBy: LAB,
      checkedAt: daysAgo(2, 10),
      checkedBy: SENIOR,
      seenAt: daysAgo(2, 11),
    }),
    order({
      id: "o2",
      kind: "lab",
      patientId: "p18",
      admissionId: "s5",
      orderedBy: 116,
      tests: ["malaria-smear"],
      status: "checked",
      orderedAt: daysAgo(1, 9),
      sampleNo: "L-2026-0142",
      collectedAt: daysAgo(1, 9),
      collectedBy: LAB,
      results: {
        "malaria-smear": {
          result: "positive",
          species: "P. falciparum",
          density: "51000",
        },
      },
      enteredAt: daysAgo(1, 10),
      enteredBy: LAB,
      checkedAt: daysAgo(1, 10),
      checkedBy: SENIOR,
      seenAt: daysAgo(1, 11),
    }),
    order({
      id: "o3",
      kind: "lab",
      patientId: "p18",
      admissionId: "s5",
      orderedBy: 116,
      tests: ["fbc", "malaria-smear", "sugar-random"],
      status: "collected",
      orderedAt: ago(80),
      note: "Fever for 3 days, chills. Rule out malaria, check for infection.",
      sampleNo: "L-2026-0153",
      collectedAt: ago(65),
      collectedBy: LAB,
    }),
    order({
      id: "o4",
      kind: "lab",
      patientId: "p15",
      admissionId: "s2",
      orderedBy: 118,
      urgent: true,
      tests: ["electrolytes", "sugar-random"],
      status: "ordered",
      orderedAt: ago(48),
      note: "Vomiting and diarrhoea since yesterday, drowsy.",
    }),
    order({
      id: "o5",
      kind: "lab",
      patientId: "p8",
      encounterId: "e5",
      orderedBy: 109,
      tests: ["fbc", "crp"],
      status: "ordered",
      orderedAt: ago(20),
      note: "Cough and fever for 5 days.",
    }),
    order({
      id: "o6",
      kind: "lab",
      patientId: "p16",
      admissionId: "s3",
      orderedBy: 104,
      tests: ["fbc"],
      status: "entered",
      orderedAt: ago(95),
      note: "Fever after the operation.",
      sampleNo: "L-2026-0150",
      collectedAt: ago(75),
      collectedBy: LAB,
      results: {
        fbc: { hb: "12.1", wbc: "14.2", plt: "310", neu: "81", lym: "14" },
      },
      comment: "White cells raised, mostly neutrophils.",
      enteredAt: ago(30),
      enteredBy: LAB,
    }),
    order({
      id: "o7",
      kind: "lab",
      patientId: "p4",
      encounterId: "e10",
      orderedBy: 118,
      tests: ["kidney"],
      status: "checked",
      orderedAt: ago(150),
      sampleNo: "L-2026-0147",
      collectedAt: ago(140),
      collectedBy: LAB,
      results: { kidney: { urea: "9.1", creatinine: "132" } },
      enteredAt: ago(100),
      enteredBy: LAB,
      checkedAt: ago(90),
      checkedBy: SENIOR,
    }),
    order({
      id: "o8",
      kind: "lab",
      patientId: "p14",
      admissionId: "s1",
      orderedBy: 118,
      tests: ["fbc"],
      status: "checked",
      orderedAt: ago(120),
      note: "Bleeding after delivery.",
      sampleNo: "L-2026-0149",
      collectedAt: ago(110),
      collectedBy: LAB,
      results: {
        fbc: { hb: "9.8", wbc: "9.0", plt: "95", neu: "62", lym: "30" },
      },
      comment: "Low haemoglobin and platelets.",
      enteredAt: ago(60),
      enteredBy: LAB,
      checkedAt: ago(40),
      checkedBy: SENIOR,
    }),
    order({
      id: "o9",
      kind: "imaging",
      patientId: "p13",
      admissionId: "s6",
      orderedBy: 104,
      urgent: true,
      tests: ["xr-hip"],
      status: "ordered",
      orderedAt: ago(40),
      note: "Fell at home, cannot stand. Check for a broken hip.",
    }),
    order({
      id: "o10",
      kind: "imaging",
      patientId: "p14",
      admissionId: "s1",
      orderedBy: 118,
      tests: ["xr-chest"],
      status: "arrived",
      orderedAt: ago(25),
      arrivedAt: ago(10),
      note: "Short of breath since the delivery.",
    }),
    order({
      id: "o11",
      kind: "imaging",
      patientId: "p16",
      admissionId: "s3",
      orderedBy: 104,
      tests: ["us-abdomen"],
      status: "imaged",
      orderedAt: ago(100),
      arrivedAt: ago(70),
      imagedAt: ago(55),
      imagedBy: "Josiane Uwimana",
      note: "Fever 4 days after appendix removal. Abscess?",
    }),
    order({
      id: "o12",
      kind: "imaging",
      patientId: "p18",
      admissionId: "s5",
      orderedBy: 116,
      tests: ["xr-chest"],
      status: "reported",
      orderedAt: ago(200),
      arrivedAt: ago(180),
      imagedAt: ago(170),
      imagedBy: "Josiane Uwimana",
      note: "Fever and cough. Pneumonia as well as malaria?",
      findings: "Lungs clear on both sides. No fluid. Heart size normal.",
      conclusion: "No sign of pneumonia.",
      reportedAt: ago(120),
      reportedBy: "Josiane Uwimana",
    }),
  ]
  const pharmacy = pharmacySeed(ago, encounters, admissions)
  const db: Db = {
    version: VERSION,
    ...emptyBilling(),
    ...pharmacy,
    orders,
    nextSample: 157,
    wards: SEED_WARDS.map((w) => ({ ...w })),
    departments: SEED_DEPARTMENTS.map((d) => ({
      ...d,
      services: [...d.services],
    })),
    health: seedHealth(patients, ago),
    bedStates: {
      "medical:10": {
        state: "cleaning",
        reason: "Patient went home",
        by: "Jean Nkurunziza",
        at: ago(50),
      },
      "medical:18": {
        state: "closed",
        reason: "Broken side rail",
        by: "Jean Nkurunziza",
        at: daysAgo(2, 10),
      },
      "surgical:4": {
        state: "cleaning",
        reason: "Patient moved to another bed",
        by: "Alice Uwera",
        at: ago(25),
      },
      "children:12": {
        state: "closed",
        reason: "Kept as an isolation room",
        by: "Alice Mukamana",
        at: daysAgo(11, 9),
      },
    },
    patients,
    appointments,
    encounters,
    admissions,
    schedules: seedSchedules(),
    nextPatientNumber: Math.max(...patients.map((p) => p.number)) + 1,
    pastVisits: pastVisitCounts(),
    sessionUserId: null,
    users: [],
    audit: [],
    rules: { ...DEFAULT_RULES },
    sessionId: null,
  }
  billingSeed(db, billingCtx(db))
  adminSeed(db, MOCK_STAFF, { kigaliDay })
  return db
}

// ── Storage ─────────────────────────────────────────────────────────────────

function load(): Db {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null")
    if (saved?.version === VERSION) {
      rememberCodes((saved as Db).departments)
      return saved as Db
    }
  } catch {
    // unreadable: start again from the sample data
  }
  const fresh = seed()
  persist(fresh)
  return fresh
}

function persist(db: Db) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
}

/** Puts the sample data back, signing everyone out. */
export function resetMockData() {
  localStorage.removeItem(STORAGE_KEY)
}

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Thrown by the fake; hms-api turns it into an ApiError like a real
 *  response would. */
export class MockHttpError {
  status: number
  body: { message?: string | string[]; matches?: Patient[] }
  constructor(status: number, body: string | MockHttpError["body"]) {
    this.status = status
    this.body = typeof body === "string" ? { message: body } : body
  }
}

const fail = (status: number, message: string | MockHttpError["body"]) => {
  throw new MockHttpError(status, message)
}

const newId = () => crypto.randomUUID()
const kigaliDay = (iso: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Kigali" }).format(
    new Date(iso)
  )
const kigaliTime = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Kigali",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso))
const name = (p: Patient) => [p.firstName, p.lastName].filter(Boolean).join(" ")

function signedIn(db: Db, roles?: string[]) {
  return currentUser(db, adminCtx(db), roles)
}

/** What administration borrows from the rest of the fake backend. */
function adminCtx(db: Db): AdminCtx {
  return {
    fail: (status, message) => fail(status, message) as never,
    newId,
    kigaliDay,
    persist: () => persist(db),
    doctors: () =>
      DOCTOR_ROSTER.map((d) => ({ id: d.id, name: d.name, rank: d.rank })),
    doctorName,
  }
}

/** Roles that read the whole health history; the rest see allergies only. */
const HEALTH_READERS = ["administrator", "doctor", "nurse", "pharmacist"]

/** GET, POST and DELETE on a patient's health history. */
function healthRoute(
  db: Db,
  patient: Patient,
  method: string,
  input: Record<string, unknown>,
  itemId?: string
) {
  const list = (db.health[patient.id] ??= [])
  if (method === "GET") {
    const me = signedIn(db)
    return HEALTH_READERS.includes(me.role)
      ? list
      : list.filter((h) => h.kind === "allergy")
  }
  const me = signedIn(db, [...HEALTH_EDITORS])
  if (method === "DELETE") {
    const item = list.find((h) => h.id === itemId)
    if (!item) return fail(404, "Already removed.")
    db.health[patient.id] = list.filter((h) => h !== item)
    persist(db)
    return {}
  }
  if (method !== "POST") return fail(405, "Not allowed.")
  const kind = String(input.kind ?? "") as HealthKind
  if (!HEALTH_KINDS.includes(kind)) return fail(400, "Pick what this is.")
  const name = String(input.name ?? "").trim()
  if (!name) return fail(400, "Enter a name.")
  if (
    list.some(
      (h) => h.kind === kind && h.name.toLowerCase() === name.toLowerCase()
    )
  )
    return fail(409, "This is already on the list.")
  const note = String(input.note ?? "").trim() || undefined
  const item: HealthItem = {
    id: newId(),
    kind,
    name,
    note,
    by: me.name,
    at: new Date().toISOString(),
    source: "hms",
    serviceNumber: patient.serviceNumber,
  }
  list.push(item)
  persist(db)
  return item
}

/** A few sample lines so the history isn't empty in the demo. */
function seedHealth(patients: Patient[], ago: (minutes: number) => string) {
  const line = (
    patient: Patient | undefined,
    kind: HealthKind,
    name: string,
    note: string | undefined,
    by: string,
    days: number
  ): [string, HealthItem] | undefined =>
    patient && [
      patient.id,
      {
        id: `h-${patient.id}-${name.toLowerCase().replace(/\W+/g, "-")}`,
        kind,
        name,
        note,
        by,
        at: ago(days * 24 * 60),
        source: "hms",
        serviceNumber: patient.serviceNumber,
      },
    ]
  const p = (id: string) => patients.find((x) => x.id === id)
  const lines = [
    line(p("p1"), "allergy", "Penicillin", "Skin rash", "Alice Uwera", 400),
    line(
      p("p1"),
      "condition",
      "Hypertension",
      "Since 2021",
      "Grace Mukamana",
      300
    ),
    line(
      p("p1"),
      "operation",
      "Appendix removed",
      "2016",
      "Grace Mukamana",
      300
    ),
    line(p("p2"), "condition", "Asthma", "Since childhood", "Alice Uwera", 200),
    line(
      p("p2"),
      "operation",
      "Left knee repair",
      "2022, after a training injury",
      "Grace Mukamana",
      200
    ),
    line(
      p("p3"),
      "allergy",
      "Sulfa drugs (cotrimoxazole)",
      "Swelling of the face",
      "Alice Uwera",
      120
    ),
    line(
      p("p3"),
      "condition",
      "Type 2 diabetes",
      "Since 2019",
      "Grace Mukamana",
      120
    ),
    line(p("p18"), "allergy", "Aspirin", "Stomach bleeding", "Alice Uwera", 90),
    line(
      p("p18"),
      "condition",
      "Sickle cell disease",
      undefined,
      "Grace Mukamana",
      90
    ),
  ]
  const health: Record<string, HealthItem[]> = {}
  for (const entry of lines) if (entry) (health[entry[0]] ??= []).push(entry[1])
  return health
}

function findPatient(db: Db, id: string) {
  return db.patients.find((p) => p.id === id) ?? fail(404, "Patient not found.")
}

type PatientInput = Partial<Patient> & {
  gender?: string | null
  confirmDuplicate?: boolean
  /** Quick registration: an age guessed at the door. */
  approximateAge?: number
  /** Completing an unidentified patient's details. */
  identified?: boolean
}

function duplicates(db: Db, input: PatientInput, ignoreId?: string) {
  if (input.confirmDuplicate) return []
  return db.patients
    .filter((p) => p.id !== ignoreId)
    .filter(
      (p) =>
        (!!input.identificationNumber &&
          p.identificationNumber?.toLowerCase() ===
            input.identificationNumber.toLowerCase()) ||
        (!!input.phone && p.phone === input.phone) ||
        (p.firstName.toLowerCase() === input.firstName?.toLowerCase() &&
          p.lastName.toLowerCase() === input.lastName?.toLowerCase() &&
          (!input.dateOfBirth || p.dateOfBirth === input.dateOfBirth))
    )
    .slice(0, 10)
}

/** Applies a create or edit body to a patient: null clears a field,
 *  undefined leaves it alone, "gender" is stored as "sex". */
function applyPatient(target: Patient, input: PatientInput) {
  const fields = [
    "firstName",
    "middleName",
    "lastName",
    "dateOfBirth",
    "address",
    "phone",
    "emergencyContact",
    "emergencyContacts",
    "identificationNumber",
    "bloodGroup",
  ] as const
  const record = target as Record<string, unknown>
  for (const field of fields) {
    if (input[field] === undefined) continue
    if (input[field] === null) delete record[field]
    else record[field] = input[field]
  }
  if (input.gender !== undefined) {
    if (input.gender === null) delete target.sex
    else target.sex = input.gender
  }
}

function doctors(db: Db): Doctor[] {
  return DOCTOR_ROSTER.map((person) => ({
    id: person.id,
    name: person.name,
    rank: person.rank,
    serviceNumber: person.serviceNumber,
    speciality: person.speciality,
    schedule: db.schedules[person.id] ?? null,
  }))
}

/** "Capt Dr. Jean Paul Nkurunziza". */
function doctorName(id?: number) {
  const person = DOCTOR_ROSTER.find((d) => d.id === id)
  return person && `${rankLabel(person.rank)} Dr. ${person.name}`
}

/** What billing borrows from the rest of the fake backend. */
function billingCtx(db: Db): BillingCtx {
  return {
    discountLimit: () => db.rules?.discountLimit ?? DEFAULT_RULES.discountLimit,
    fail: (status, message) => fail(status, message) as never,
    newId,
    kigaliDay,
    ticketOf: (e) => e.ticket || ticketOf(e.department, e.number),
    doctorName,
  }
}

function appointmentView(db: Db, a: Appointment) {
  const p = findPatient(db, a.patientId)
  return {
    ...a,
    patientName: name(p),
    patientNumber: p.number,
    doctorName: doctorName(a.doctorId),
  }
}

/** The end-of-day rule: a booking still "scheduled" once its day is over
 *  becomes a no-show. The real backend would run this nightly; the fake
 *  runs it on every request. */
function markNoShows(db: Db) {
  const today = kigaliDate(new Date())
  let changed = false
  for (const a of db.appointments)
    if (a.status === "scheduled" && kigaliDate(a.startsAt) < today) {
      a.status = "no-show"
      changed = true
    }
  return changed
}

/** "IM-014". */
function ticketOf(department: string, number: number) {
  return `${departmentCode(department)}-${String(number).padStart(3, "0")}`
}

function investigations(db: Db, e: Encounter) {
  const orders = db.orders.filter((o) => o.encounterId === e.id)
  const pending = orders.filter((o) => !DONE_STATUSES.includes(o.status))
  return {
    investigationStage: !orders.length
      ? undefined
      : !pending.length
        ? "ready"
        : orders.some((o) => o.status !== "ordered")
          ? "processing"
          : "awaiting",
    pendingServices: [...new Set(pending.map((o) => o.kind))],
  }
}

function checkout(db: Db, e: Encounter) {
  if (e.consultation?.outcome === "refer") return "referral"
  const bill = db.bills.find((b) => b.encounterId === e.id)
  if (!bill) return
  const view = billView(db, billingCtx(db), bill)
  if (view.closedAt) return view.status === "paid" ? "complete" : "payment"
  return view.pharmacyStatus === "waiting" || view.pharmacyStatus === "ready"
    ? "pharmacy"
    : "ward"
}

function requireClinician(db: Db, entry: Encounter) {
  const staff = signedIn(db, ["doctor", "administrator"])
  if (
    staff.role === "doctor" &&
    entry.doctorId !== undefined &&
    entry.doctorId !== staff.doctorId
  )
    fail(403, "Return this consultation to the assigned doctor.")
  return staff
}

function encounterView(db: Db, e: Encounter) {
  const p = findPatient(db, e.patientId)
  return {
    ...e,
    ...(e.status === "investigations" ? investigations(db, e) : {}),
    patientName: name(p),
    patientNumber: p.number,
    doctorName: doctorName(e.doctorId),
    room: e.doctorId === undefined ? undefined : ROOMS[e.doctorId],
    /** The doctor the appointment was booked with, if any. */
    bookedDoctorId: db.appointments.find((a) => a.id === e.appointmentId)
      ?.doctorId,
  }
}

/** The next ticket number for a department's letters today. Counted by
 *  ticket, so a walk-in the nurse moves on from Triage doesn't take a
 *  number from the department it joins. */
function nextNumber(db: Db, department: string) {
  const today = kigaliDate(new Date())
  const letters = `${departmentCode(department)}-`
  return (
    Math.max(
      0,
      ...db.encounters
        .filter(
          (e) =>
            e.ticket.startsWith(letters) && kigaliDate(e.arrivedAt) === today
        )
        .map((e) => e.number)
    ) + 1
  )
}

function enqueue(
  db: Db,
  patientId: string,
  department: string,
  appointmentId?: string,
  urgentReason?: string
) {
  if (!department) fail(400, "Pick a department.")
  if (
    db.encounters.some(
      (e) => e.patientId === patientId && ACTIVE.includes(e.status)
    )
  )
    fail(409, "Patient already has an active queue entry.")
  const number = nextNumber(db, department)
  const entry: Encounter = {
    id: newId(),
    number,
    ticket: ticketOf(department, number),
    patientId,
    department,
    appointmentId,
    arrivedAt: new Date().toISOString(),
    status: "waiting",
    priority: department === EMERGENCY || urgentReason ? "urgent" : "normal",
    urgentReason,
  }
  db.encounters.push(entry)
  return entry
}

/** Who sees the next patient called in a department: a doctor working
 *  there today who isn't with someone, preferring one on the clock now.
 *  Nobody working there today: no doctor (the patient goes to the desk). */
function doctorToCall(db: Db, department: string) {
  const today = kigaliDate(new Date())
  const now = kigaliMinutes(new Date())
  const onDuty = doctors(db).filter(
    (d) =>
      !!hoursOn(d.schedule, today) &&
      !!d.schedule?.departments.includes(department)
  )
  if (!onDuty.length) return undefined
  const busy = new Set(
    db.encounters
      .filter((e) => e.status === "called" || e.status === "with-doctor")
      .map((e) => e.doctorId)
  )
  const free = onDuty.filter((d) => !busy.has(d.id))
  if (!free.length)
    fail(409, `Every doctor in ${department} is with a patient.`)
  const clockedIn = free.find((d) => {
    const hours = hoursOn(d.schedule, today)
    return !!hours && now >= hours.from && now < hours.to
  })
  return (clockedIn ?? free[0]).id
}

/** Numbers only, in sensible ranges: anything else is dropped. */
function cleanVitals(values: Partial<Vitals>) {
  const ranges: Partial<Record<keyof Vitals, [number, number]>> = {
    systolic: [40, 300],
    diastolic: [20, 200],
    pulse: [20, 250],
    temperature: [30, 45],
    spo2: [40, 100],
    respiration: [4, 80],
    sugar: [0.5, 50],
    weight: [0.5, 400],
    height: [30, 250],
    pain: [0, 10],
  }
  const out: Partial<Vitals> = {}
  for (const [key, [min, max]] of Object.entries(ranges) as [
    keyof Vitals,
    [number, number],
  ][]) {
    const value = Number(values[key])
    if (values[key] === undefined || values[key] === null || values[key] === "")
      continue
    if (!Number.isFinite(value) || value < min || value > max)
      fail(400, `Check the ${key} reading.`)
    ;(out as Record<string, number>)[key] = value
  }
  if (values.note?.trim()) out.note = values.note.trim()
  return out
}

/** The first free time with the visit's doctor, from `days` days on. */
function firstFreeSlot(
  db: Db,
  entry: Pick<Encounter, "department" | "doctorId" | "patientId">,
  days: number
) {
  const all = doctors(db)
  for (let offset = days; offset < days + 31; offset++) {
    const date = addDays(kigaliDate(new Date()), offset)
    const free = slotsFor({
      doctors: all,
      bookings: db.appointments,
      department: entry.department,
      date,
      doctorId: entry.doctorId,
      patientId: entry.patientId,
    }).find((slot) => slot.state === "free")
    if (free) return free.startsAt
  }
  return undefined
}

/** Beds in use in a ward, leaving out one admission (the one being moved). */
function takenBeds(db: Db, ward: string, ignoreId?: string) {
  return db.admissions
    .filter(
      (a) =>
        a.ward === ward &&
        a.status === "admitted" &&
        a.id !== ignoreId &&
        a.bed !== undefined
    )
    .map((a) => a.bed!)
}

function admissionView(db: Db, a: Admission) {
  const p = findPatient(db, a.patientId)
  const visit = a.encounterId
    ? db.encounters.find((e) => e.id === a.encounterId)
    : undefined
  return {
    ...a,
    patientName: name(p),
    patientNumber: p.number,
    rank: p.rank,
    wardName: db.wards.find((w) => w.id === a.ward)?.name ?? a.ward,
    doctorName: doctorName(a.doctorId),
    requestedByName: doctorName(a.requestedBy),
    diagnosis: visit?.consultation?.diagnoses.find((d) => d.main)?.label,
  }
}

/** When the doctor expects the patient to go home. */
function expectedHome(a: Admission) {
  return a.expectedDays && a.admittedAt
    ? new Date(
        new Date(a.admittedAt).getTime() + a.expectedDays * 86_400_000
      ).toISOString()
    : undefined
}

/** A ward with how its beds stand: in use, being cleaned, closed, ready. */
function wardView(db: Db, w: WardRecord) {
  const taken = takenBeds(db, w.id)
  const held = (state: BedState["state"]) =>
    Object.entries(db.bedStates)
      .filter(([key, b]) => b.state === state && key.startsWith(`${w.id}:`))
      .map(([key]) => Number(key.split(":")[1]))
      .filter((n) => n <= w.beds && !taken.includes(n))
  const cleaning = held("cleaning")
  const closed = held("closed")
  return {
    ...w,
    taken,
    cleaning,
    closed,
    free: w.beds - taken.length - cleaning.length - closed.length,
  }
}

/** One ward's beds, one by one, and who is waiting to come in. */
function bedMap(db: Db, w: WardRecord) {
  const stays = db.admissions.filter(
    (a) => a.ward === w.id && a.status === "admitted"
  )
  return {
    ...wardView(db, w),
    beds: Array.from({ length: w.beds }, (_, i) => {
      const n = i + 1
      const stay = stays.find((a) => a.bed === n)
      if (stay)
        return {
          n,
          state: "used",
          stay: {
            ...admissionView(db, stay),
            expectedHome: expectedHome(stay),
          },
        }
      const held = db.bedStates[`${w.id}:${n}`]
      return held ? { n, ...held } : { n, state: "free" }
    }),
    coming: db.admissions
      .filter((a) => a.ward === w.id && a.status === "requested")
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt))
      .map((a) => admissionView(db, a)),
  }
}

/** Checks and tidies a ward from the setup form. */
function cleanWard(
  db: Db,
  input: Record<string, unknown>,
  current?: WardRecord
): WardRecord {
  const name = String(input.name ?? "").trim()
  if (!name) fail(400, "Give the ward a name.")
  if (
    db.wards.some(
      (w) => w.id !== current?.id && w.name.toLowerCase() === name.toLowerCase()
    )
  )
    fail(409, `There is already a ward called ${name}.`)
  const beds = Number(input.beds)
  if (!Number.isInteger(beds) || beds < 1 || beds > 200)
    fail(400, "A ward has 1 to 200 beds.")
  if (current) {
    const highest = Math.max(0, ...takenBeds(db, current.id))
    if (beds < highest)
      fail(
        409,
        `Bed ${highest} has a patient in it. Move them before taking that bed away.`
      )
  }
  const price = Number(input.price)
  if (!Number.isInteger(price) || price < 0)
    fail(400, "Enter the price a day in CDF.")
  const kind = WARD_KINDS.includes(String(input.kind))
    ? String(input.kind)
    : "adults"
  const nurse = String(input.nurse ?? "").trim()
  if (!nurse) fail(400, "Pick the nurse in charge.")
  return {
    id:
      current?.id ??
      (name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "ward") +
        "-" +
        newId().slice(0, 4),
    name,
    where: String(input.where ?? "").trim(),
    kind,
    beds,
    price,
    nurse,
    open: input.open !== false,
  }
}

const DONE_STATUSES = ["checked", "reported"]

/** Women 12 to 50 are asked about pregnancy before X-ray or CT. */
function mayBePregnant(p: Patient) {
  const age = ageOnDate(
    p.dateOfBirth ?? "",
    kigaliDay(new Date().toISOString())
  )
  return /^f/i.test(p.sex ?? "") && age !== undefined && age >= 12 && age <= 50
}

/** An order with who it is for, where it came from and how it stands. */
function orderView(db: Db, o: TestOrder) {
  const p = findPatient(db, o.patientId)
  const stay = o.admissionId
    ? db.admissions.find((a) => a.id === o.admissionId)
    : undefined
  const visit = o.encounterId
    ? db.encounters.find((e) => e.id === o.encounterId)
    : undefined
  const woman = /^f/i.test(p.sex ?? "")
  const done = DONE_STATUSES.includes(o.status)
  const { count, critical } =
    o.kind === "lab" && o.results
      ? countAbnormal(o.tests, o.results, woman)
      : { count: 0, critical: false }
  const isNew = done && !o.seenAt
  return {
    ...o,
    names: o.tests.map(
      (t) => (o.kind === "lab" ? labTest(t)?.name : imagingExam(t)?.name) ?? t
    ),
    patientName: name(p),
    patientNumber: p.number,
    rank: p.rank,
    sex: p.sex,
    age: ageOnDate(p.dateOfBirth ?? "", kigaliDay(new Date().toISOString())),
    woman,
    askPregnancy:
      o.kind === "imaging" && usesRadiation(o.tests[0]) && mayBePregnant(p),
    wardName: stay ? db.wards.find((w) => w.id === stay.ward)?.name : undefined,
    bed: stay?.bed,
    ticket: visit?.ticket,
    abnormal: count,
    critical,
    done,
    isNew,
    /** Told at once: urgent orders and very abnormal results. */
    alert: isNew && (o.urgent || critical || Boolean(o.urgentFinding)),
  }
}

/** The page where the doctor sees an order's result. */
function orderLink(o: TestOrder) {
  return o.admissionId
    ? `/ipd/stays/${o.admissionId}`
    : o.encounterId
      ? `/opd/visits/${o.encounterId}`
      : `/patients/${o.patientId}`
}

/** Patients with a result their doctor must see at once. */
function alertPatients(db: Db) {
  return new Set(
    db.orders.filter((o) => orderView(db, o).alert).map((o) => o.patientId)
  )
}

/** One stay with its chart, for the stay page. */
function stayView(db: Db, a: Admission) {
  const p = findPatient(db, a.patientId)
  const visit = a.encounterId
    ? db.encounters.find((e) => e.id === a.encounterId)
    : undefined
  const today = kigaliDay(new Date().toISOString())
  return {
    ...admissionView(db, a),
    patient: p,
    visit: visit && {
      id: visit.id,
      ticket: visit.ticket,
      department: visit.department,
      complaint: visit.consultation?.complaint,
      diagnoses: visit.consultation?.diagnoses ?? [],
    },
    orders: (a.orders ?? []).filter((o) => !o.stoppedAt),
    doses: (a.doses ?? []).filter((d) => d.day === today),
    notes: [...(a.notes ?? [])].sort((x, y) => y.at.localeCompare(x.at)),
    observations: [...(a.observations ?? [])].sort((x, y) =>
      x.takenAt.localeCompare(y.takenAt)
    ),
    expectedHome: expectedHome(a),
    pharmacy: db.rxs
      .filter((rx) => rx.admissionId === a.id && rx.status !== "cancelled")
      .sort((x, y) => y.sentAt.localeCompare(x.sentAt))
      .map((rx) => rxView(db, rx)),
  }
}

// ── Pharmacy ────────────────────────────────────────────────────────────────

// ── Equipment ───────────────────────────────────────────────────────────────

/** A piece of equipment, tracked one by one. */
type Equipment = {
  id: string
  code: string
  group: EquipmentGroup
  name: string
  serial?: string
  place: Place
  condition: Condition
  /** When the condition last changed, and who changed it. */
  changedAt: string
  changedBy: string
  addedAt: string
}

/** [group, name, serial, place, condition] for the demo hospital. */
const SEED_EQUIPMENT: [EquipmentGroup, string, string, Place, Condition][] = [
  ["medical", "Blood pressure monitor", "OM-HEM7120-0441", "opd", "working"],
  [
    "medical",
    "Blood pressure monitor",
    "OM-HEM7120-0452",
    "medicalWard",
    "working",
  ],
  [
    "medical",
    "Blood pressure monitor",
    "OM-HEM7120-0460",
    "emergency",
    "repair",
  ],
  ["medical", "Stethoscope", "LT-CL3-2210", "opd", "working"],
  ["medical", "Stethoscope", "LT-CL3-2214", "children", "working"],
  ["medical", "Digital thermometer", "BR-T15-8811", "maternity", "working"],
  ["medical", "Pulse oximeter", "NO-PO60-3021", "emergency", "working"],
  ["medical", "Pulse oximeter", "NO-PO60-3025", "surgicalWard", "out"],
  ["medical", "Glucometer", "AC-GUIDE-7710", "medicalWard", "working"],
  ["medical", "Patient monitor", "MI-IMEC12-4401", "icu", "working"],
  ["medical", "Patient monitor", "MI-IMEC12-4402", "icu", "working"],
  ["medical", "Infusion pump", "BB-INF-5501", "icu", "repair"],
  ["medical", "Patient monitor", "MI-IMEC12-4403", "store", "working"],
  ["medical", "Pulse oximeter", "NO-PO60-3030", "store", "working"],
  [
    "machines",
    "Ultrasound scanner",
    "GE-LOGIQ-E10-1182",
    "radiology",
    "working",
  ],
  ["machines", "ECG machine (12-lead)", "SC-AT102-5531", "emergency", "repair"],
  ["machines", "Ventilator", "DR-SAV300-0921", "theatre", "working"],
  ["machines", "Ventilator", "DR-SAV300-0934", "icu", "working"],
  ["machines", "Surgical suction pump", "AT-SP900-4410", "theatre", "working"],
  ["machines", "Centrifuge", "HE-EBA200-7782", "laboratory", "working"],
  ["machines", "Haematology analyser", "SY-XN350-1104", "laboratory", "out"],
  ["machines", "X-ray unit", "SI-MULTIX-0098", "radiology", "working"],
  ["furniture", "Hospital bed", "", "medicalWard", "working"],
  ["furniture", "Hospital bed", "", "medicalWard", "repair"],
  ["furniture", "Hospital bed", "", "surgicalWard", "working"],
  ["furniture", "Examination table", "", "opd", "working"],
  ["furniture", "Stretcher", "", "emergency", "working"],
  ["furniture", "Wheelchair", "", "reception", "working"],
  ["furniture", "Wheelchair", "", "emergency", "out"],
  ["furniture", "Medicine cabinet", "", "pharmacy", "working"],
  ["power", "Generator 100 kVA", "PK-100KVA-2290", "powerHouse", "working"],
  ["power", "UPS 10 kVA", "AP-SRT10K-5512", "theatre", "working"],
  ["power", "UPS 3 kVA", "AP-SRT3K-1180", "laboratory", "repair"],
  ["power", "Voltage stabiliser", "ST-SVC5K-0331", "radiology", "working"],
  [
    "power",
    "Solar panel array (12 panels)",
    "JA-540W-ARR1",
    "powerHouse",
    "working",
  ],
  ["it", "Desktop computer", "HP-PD400-8812", "reception", "working"],
  ["it", "Desktop computer", "HP-PD400-8813", "pharmacy", "working"],
  ["it", "Laptop", "DL-LAT5440-2201", "office", "working"],
  ["it", "Laser printer", "HP-M404-3391", "reception", "repair"],
  ["it", "Scanner", "CN-LIDE300-1120", "office", "working"],
  ["it", "Handheld radio", "MT-DP1400-0711", "emergency", "working"],
  ["it", "Desk phone", "YL-T31-4401", "opd", "out"],
  [
    "transport",
    "Ambulance (Toyota Land Cruiser)",
    "4127AB01",
    "garage",
    "working",
  ],
  ["transport", "Ambulance (Toyota Hiace)", "9083BA01", "garage", "repair"],
  ["transport", "Service vehicle (pick-up)", "2205AA01", "garage", "working"],
  ["transport", "Motorbike", "5512AF01", "garage", "working"],
  ["transport", "Patient trolley", "", "surgicalWard", "working"],
  ["transport", "Supply trolley", "", "store", "out"],
]

function seedEquipment(): Equipment[] {
  const counts: Partial<Record<EquipmentGroup, number>> = {}
  return SEED_EQUIPMENT.map(([group, name, serial, place, condition], i) => {
    const n = (counts[group] = (counts[group] ?? 0) + 1)
    return {
      id: `eq${i + 1}`,
      code: `${EQUIPMENT_PREFIX[group]}-${String(n).padStart(3, "0")}`,
      group,
      name,
      serial: serial || undefined,
      place,
      condition,
      changedAt: daysAgo(condition === "working" ? 40 + i : 1 + (i % 6), 10),
      changedBy: "Alice Mukamana",
      addedAt: daysAgo(200 + i, 9),
    }
  })
}

/** The next free code in a group: "MED-010". */
function nextEquipmentCode(db: Db, group: EquipmentGroup) {
  const prefix = EQUIPMENT_PREFIX[group]
  const used = db.equipment
    .filter((e) => e.group === group)
    .map((e) => Number(e.code.slice(prefix.length + 1)) || 0)
  return `${prefix}-${String(Math.max(0, ...used) + 1).padStart(3, "0")}`
}

/** The signed-in person, if they manage this equipment group: its
 *  storekeeper, or an administrator. Anyone else is refused. */
function equipmentManager(db: Db, group: unknown) {
  const staff = signedIn(db, ["administrator", "storekeeper"])
  if (!isEquipmentGroup(group)) fail(400, "Pick the equipment group.")
  if (!equipmentOf(staff).includes(group as EquipmentGroup)) {
    fail(403, "Only this group's manager can do this.")
  }
  return staff
}

const PHARMACY = ["administrator", "pharmacist"]

/** The signed-in person, if they run this store: its storekeeper, or an
 *  administrator. Anyone else is refused. */
function managerOf(db: Db, store: unknown) {
  const staff = signedIn(db, ["administrator", "storekeeper"])
  if (!isStore(store)) fail(400, "Pick the store.")
  if (!storesOf(staff).includes(store as StoreId)) {
    fail(403, "Only this store's manager can do this.")
  }
  return staff
}

/** Units on the shelf, from its batches. */
function stockOf(db: Db, medicineId?: string) {
  if (!medicineId) return 0
  return db.batches
    .filter((b) => b.medicineId === medicineId && b.left > 0)
    .reduce((n, b) => n + b.left, 0)
}

/** A medicine's batches with something left, earliest expiry first. */
function batchesOf(db: Db, medicineId?: string) {
  return db.batches
    .filter((b) => b.medicineId === medicineId && b.left > 0)
    .sort((a, b) => a.expiry.localeCompare(b.expiry))
    .map((b) => ({ ...b, days: daysToExpiry(b.expiry) }))
}

const weekAgo = () => new Date(Date.now() - 7 * 86_400_000).toISOString()

/** Units that left the shelf in the last 7 days. */
function usedThisWeek(db: Db, itemId: string) {
  const since = weekAgo()
  return -db.movements
    .filter(
      (m) =>
        m.itemId === itemId &&
        m.at >= since &&
        ["given", "ward", "issued"].includes(m.kind)
    )
    .reduce((n, m) => n + m.change, 0)
}

function medicineView(db: Db, m: Medicine) {
  const batches = batchesOf(db, m.id)
  const onHand = batches.reduce((n, b) => n + b.left, 0)
  const since = weekAgo()
  return {
    ...m,
    onHand,
    status: onHand === 0 ? "out" : onHand < m.min ? "low" : "ok",
    nearestExpiry: batches[0]?.expiry,
    soon: batches.some((b) => b.days <= 90),
    soonBatches: batches.filter((b) => b.days <= 90).length,
    weekly: usedThisWeek(db, m.id),
    /** Prescriptions this week that found it out of stock. */
    asked:
      onHand === 0
        ? db.rxs.filter(
            (rx) =>
              rx.sentAt >= since && rx.lines.some((l) => l.medicineId === m.id)
          ).length +
          db.encounters.filter(
            (e) =>
              e.doneAt &&
              e.doneAt >= since &&
              e.consultation?.prescriptions.some(
                (l) => l.outside && l.medicineId === m.id
              )
          ).length
        : 0,
  }
}

function supplyView(db: Db, s: Db["supplies"][number]) {
  return {
    ...s,
    status: s.onHand === 0 ? "out" : s.onHand < s.min ? "low" : "ok",
    weekly: usedThisWeek(db, s.id),
  }
}

/** What the ward chart's medicine comes to for 3 days. */
const WARD_DAYS = 3

/** Puts a prescription in the pharmacy's list. Lines not on the list are
 *  kept, so the patient is told to buy them outside. */
function sendToPharmacy(
  db: Db,
  base: Pick<
    Rx,
    "patientId" | "source" | "encounterId" | "admissionId" | "doctorName"
  >,
  lines: {
    medicineId?: string
    medicine: string
    dose?: string
    often?: string
    days?: string
    orderId?: string
  }[]
) {
  const clean = lines.filter((l) => l.medicine?.trim())
  if (!clean.length) return undefined
  const rx: Rx = {
    id: newId(),
    ...base,
    sentAt: new Date().toISOString(),
    status: "waiting",
    lines: clean.map((l) => rxLine(db, l, base.source)),
  }
  db.rxs.push(rx)
  return rx
}

function rxLine(
  db: Db,
  l: {
    medicineId?: string
    medicine: string
    dose?: string
    often?: string
    days?: string
    orderId?: string
  },
  source: Rx["source"]
): RxLine {
  const m =
    (l.medicineId && db.medicines.find((x) => x.id === l.medicineId)) ||
    matchMedicine(l.medicine, db.medicines)
  const days =
    source === "ward" ? String(WARD_DAYS) : String(l.days ?? "").trim()
  return {
    id: newId(),
    medicineId: m?.id,
    medicine: m?.name ?? l.medicine.trim(),
    dose: String(l.dose ?? "").trim(),
    often: String(l.often ?? "").trim(),
    days,
    qty: m ? quantityFor(m, String(l.often ?? ""), Number(days) || 1) : 0,
    orderId: l.orderId,
  }
}

function rxView(db: Db, rx: Rx, detail = false) {
  const p = findPatient(db, rx.patientId)
  const visit = rx.encounterId
    ? db.encounters.find((e) => e.id === rx.encounterId)
    : undefined
  const stay = rx.admissionId
    ? db.admissions.find((a) => a.id === rx.admissionId)
    : undefined
  const weights = [
    visit?.vitals?.weight,
    ...[...(stay?.observations ?? [])].reverse().map((o) => o.weight),
  ].filter(Boolean)
  return {
    ...rx,
    patientName: name(p),
    patientNumber: p.number,
    rank: p.rank,
    sex: p.sex,
    age: p.dateOfBirth
      ? ageOnDate(p.dateOfBirth, kigaliDay(new Date().toISOString()))
      : undefined,
    weight: weights[0],
    ticket: visit?.ticket,
    wardName: stay
      ? (db.wards.find((w) => w.id === stay.ward)?.name ?? stay.ward)
      : undefined,
    bed: stay?.bed,
    // Items the doctor prescribed that the pharmacy can't supply.
    outside:
      rx.source === "opd"
        ? (visit?.consultation?.prescriptions ?? [])
            .filter((l) => l.outside)
            .map(({ medicine, dose, often, days }) => ({
              medicine,
              dose,
              often,
              days,
            }))
        : [],
    diagnosis:
      visit?.consultation?.diagnoses.find((d) => d.main)?.label ??
      (stay ? stay.reason : undefined),
    lines: rx.lines.map((l) => {
      const m = db.medicines.find((x) => x.id === l.medicineId)
      const swap = db.medicines.find((x) => x.id === l.swapTo)
      return {
        ...l,
        form: m?.form,
        perDose: m?.perDose,
        group: m?.group,
        onHand: stockOf(db, l.medicineId),
        swapName: swap?.name,
        swapForm: swap?.form,
        ...(detail && {
          batches: batchesOf(db, l.medicineId),
          swaps: m
            ? db.medicines
                .filter(
                  (x) =>
                    x.group === m.group &&
                    x.id !== m.id &&
                    stockOf(db, x.id) > 0
                )
                .map((x) => ({
                  id: x.id,
                  name: x.name,
                  form: x.form,
                  perDose: x.perDose,
                  onHand: stockOf(db, x.id),
                  qty: quantityFor(x, l.often, Number(l.days) || 1),
                  batches: batchesOf(db, x.id),
                }))
            : [],
        }),
      }
    }),
  }
}

/** Where a prescription's stock went: the patient, or the ward and bed. */
function rxPlace(db: Db, rx: Rx) {
  if (rx.source !== "ward") return name(findPatient(db, rx.patientId))
  const stay = db.admissions.find((a) => a.id === rx.admissionId)
  const ward = db.wards.find((w) => w.id === stay?.ward)?.name ?? stay?.ward
  return `${ward} · ${stay?.bed ?? ""}`
}

// ── Routes ──────────────────────────────────────────────────────────────────

/** Answers one request, like the real API would. */
export async function mockApi(path: string, method: string, body?: unknown) {
  // A short pause, so loading states show as they would over the network.
  await new Promise((resolve) => setTimeout(resolve, 250))
  const result = await handle(path, method, body)
  audit(path, method, body, result)
  return result
}

/** Writes a successful request to the audit trail: every change, and a
 *  patient's record being opened (once per person per record in 10 min). */
// ── Dashboard ───────────────────────────────────────────────────────────────

/** Who sees the cash desk's figures on the dashboard. */
const MONEY_VIEWERS = ["administrator", "management", "billing"]

const minutesSince = (iso: string) =>
  Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))

/** "Dr. Jean Paul Nkurunziza": the roster name, without the rank. */
function shortDoctor(id?: number) {
  const person = DOCTOR_ROSTER.find((d) => d.id === id)
  return person ? `Dr. ${person.name}` : undefined
}

/** The whole hospital today: everyone but a doctor starts here. */
function hospitalDashboard(db: Db, staff: Staff) {
  const now = new Date()
  const today = kigaliDate(now)
  const todays = db.encounters.filter(
    (e) => e.status !== "cancelled" && kigaliDate(e.arrivedAt) === today
  )
  const here = db.encounters.filter((e) => ACTIVE.includes(e.status))
  const isWaiting = (e: Encounter) =>
    e.status === "waiting" || e.status === "called"
  const waiting = here.filter(isWaiting)
  const longest = (list: Encounter[]) =>
    list.length ? Math.max(...list.map((e) => minutesSince(e.arrivedAt))) : null

  // The queue, one row per department with someone in it or a doctor on duty.
  const onDuty = doctors(db).filter((d) => !!hoursOn(d.schedule, today))
  const departments = [
    ...new Set([
      ...here.map((e) => e.department),
      ...onDuty.flatMap((d) => d.schedule?.departments ?? []),
    ]),
  ]
  const queue = departments
    .map((department) => {
      const inDept = here.filter((e) => e.department === department)
      const waitingHere = inDept.filter(isWaiting)
      return {
        department,
        waiting: waitingHere.length,
        withDoctor: inDept.filter((e) => e.status === "with-doctor").length,
        longestWait: longest(waitingHere),
        doctors: onDuty
          .filter((d) => d.schedule?.departments.includes(department))
          .map((d) => `Dr. ${d.name}`),
      }
    })
    .sort(
      (a, b) =>
        b.waiting - a.waiting || a.department.localeCompare(b.department)
    )

  const wards = db.wards
    .filter((w) => w.open)
    .map((w) => {
      const v = wardView(db, w)
      return {
        id: w.id,
        name: w.name,
        beds: w.beds,
        used: v.taken.length,
        free: v.free,
      }
    })
  const stays = db.admissions.filter((a) => a.status === "admitted")
  const goingHome = stays.filter((a) => {
    const home = expectedHome(a)
    return a.condition === "ready" || (!!home && kigaliDate(home) <= today)
  }).length

  const orders = db.orders.map((o) => orderView(db, o))
  const lab = orders.filter((o) => o.kind === "lab")
  const imaging = orders.filter((o) => o.kind === "imaging")
  const doneToday = orders.filter((o) => {
    const at = o.checkedAt ?? o.reportedAt
    return o.done && !!at && kigaliDate(at) === today
  }).length
  const unread = orders.filter((o) => o.done && !o.seenAt && o.abnormal > 0)

  const appts = db.appointments.filter(
    (a) => a.status !== "cancelled" && kigaliDate(a.startsAt) === today
  )
  const lateAfter = now.getTime() - 30 * 60_000
  const scheduled = appts.filter((a) => a.status === "scheduled")
  const next = scheduled
    .filter((a) => new Date(a.startsAt).getTime() >= now.getTime())
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]

  const medicines = db.medicines.map((m) => medicineView(db, m))
  const low = medicines.filter((m) => m.status !== "ok")

  const money = MONEY_VIEWERS.includes(staff.role)
    ? moneyToday(db, billingCtx(db))
    : undefined
  const patientName = (id: string) => name(findPatient(db, id))
  const attention = [
    unread.length && {
      kind: "results",
      count: unread.length,
      names: unread.map((o) => o.patientName),
      link: "/laboratory",
    },
    low.length && {
      kind: "stock",
      count: low.length,
      names: low.map((m) => m.name),
      link: "/pharmacy/stock",
    },
    db.admissions.some((a) => a.status === "requested") && {
      kind: "beds",
      count: db.admissions.filter((a) => a.status === "requested").length,
      names: db.admissions
        .filter((a) => a.status === "requested")
        .map((a) => patientName(a.patientId)),
      link: "/ipd/admissions",
    },
    ...(money?.short ?? []).map((t) => ({
      kind: "tillShort",
      count: 1,
      amount: t.short,
      till: t.name,
      by: t.by,
      day: t.day,
      names: [],
      link: "/reports",
    })),
    money?.owing && {
      kind: "owing",
      count: money.owing,
      amount: money.owed,
      names: [],
      link: "/billing/bills",
    },
    staff.role === "administrator" &&
      db.users.some((u) => u.lockedAt) && {
        kind: "locked",
        count: db.users.filter((u) => u.lockedAt).length,
        names: db.users.filter((u) => u.lockedAt).map((u) => u.name),
        link: "/admin/users",
      },
  ].filter(Boolean)

  return {
    kind: "hospital" as const,
    patients: {
      today: todays.length,
      done: todays.filter((e) => e.status === "done").length,
      here: here.length,
    },
    waiting: { count: waiting.length, longest: longest(waiting) },
    beds: {
      used: wards.reduce((n, w) => n + w.used, 0),
      total: wards.reduce((n, w) => n + w.beds, 0),
      free: wards.reduce((n, w) => n + w.free, 0),
      goingHome,
    },
    tests: {
      lab: lab.filter((o) => !o.done).length,
      imaging: imaging.filter((o) => !o.done).length,
      toCollect: lab.filter((o) => o.status === "ordered").length,
      testing: lab.filter(
        (o) => o.status === "collected" || o.status === "entered"
      ).length,
      doneToday,
    },
    money: money && {
      taken: money.taken,
      receipts: money.receipts,
      tillsOpen: money.tillsOpen,
    },
    week: Array.from({ length: 7 }, (_, i) => {
      const day = addDays(today, i - 6)
      return {
        day,
        // Days before the sample visits come from the seeded history.
        count:
          db.encounters.filter(
            (e) => e.status !== "cancelled" && kigaliDate(e.arrivedAt) === day
          ).length + (db.pastVisits?.[day] ?? 0),
      }
    }),
    queue,
    wards,
    appointments: {
      booked: appts.length,
      came: appts.filter((a) => a.status === "checked-in").length,
      toCome: scheduled.filter(
        (a) => new Date(a.startsAt).getTime() >= lateAfter
      ).length,
      late: appts.filter(
        (a) =>
          a.status === "no-show" ||
          (a.status === "scheduled" &&
            new Date(a.startsAt).getTime() < lateAfter)
      ).length,
      next: next && { at: next.startsAt, doctor: shortDoctor(next.doctorId) },
    },
    pharmacy: {
      toHandOut: db.rxs.filter(
        (r) => r.status === "waiting" || r.status === "ready"
      ).length,
      givenToday: db.rxs.filter(
        (r) =>
          r.status === "given" && !!r.givenAt && kigaliDate(r.givenAt) === today
      ).length,
      low: low.length,
    },
    attention,
  }
}

/** One doctor's day: who waits for them, what came back, their ward patients. */
function doctorDashboard(db: Db, doctorId: number) {
  const now = new Date()
  const today = kigaliDate(now)
  const schedule = db.schedules[doctorId] ?? null
  const patient = (id: string) => findPatient(db, id)
  const booked = (e: Encounter) =>
    db.appointments.find((a) => a.id === e.appointmentId)

  const mine = db.encounters
    .filter((e) => {
      if (e.status === "called" || e.status === "with-doctor")
        return e.doctorId === doctorId
      if (e.status !== "waiting" || needsTriage(e)) return false
      if (e.department === EMERGENCY) return true
      const bookedWith = booked(e)?.doctorId
      return bookedWith === undefined
        ? !!schedule?.departments.includes(e.department)
        : bookedWith === doctorId
    })
    .sort(
      (a, b) =>
        Number(b.status === "with-doctor") -
          Number(a.status === "with-doctor") ||
        Number(b.priority === "urgent") - Number(a.priority === "urgent") ||
        acuityRank(a) - acuityRank(b) ||
        a.arrivedAt.localeCompare(b.arrivedAt)
    )
    .map((e) => {
      const p = patient(e.patientId)
      return {
        id: e.id,
        ticket: e.ticket,
        patientName: name(p),
        sex: p.sex,
        age: ageOnDate(p.dateOfBirth ?? "", today),
        reason: e.urgentReason ?? booked(e)?.reason,
        department: e.department,
        status: e.status,
        urgent: e.priority === "urgent",
        acuity: e.acuity,
        wait: minutesSince(e.arrivedAt),
      }
    })

  const seen = db.encounters.filter(
    (e) =>
      e.doctorId === doctorId &&
      e.status === "done" &&
      !!e.doneAt &&
      kigaliDate(e.doneAt) === today
  )
  const lengths = seen
    .filter((e) => e.startedAt && e.doneAt)
    .map((e) => minutesSince(e.startedAt!) - minutesSince(e.doneAt!))
  const results = db.orders
    .filter((o) => o.orderedBy === doctorId)
    .map((o) => orderView(db, o))
    .filter((o) => {
      const at = o.checkedAt ?? o.reportedAt
      return o.done && (o.isNew || (!!at && kigaliDate(at) === today))
    })
    .sort(
      (a, b) =>
        Number(b.isNew) - Number(a.isNew) ||
        Number(b.abnormal > 0 || b.critical) -
          Number(a.abnormal > 0 || a.critical) ||
        (b.checkedAt ?? b.reportedAt ?? "").localeCompare(
          a.checkedAt ?? a.reportedAt ?? ""
        )
    )
    .map((o) => ({
      id: o.id,
      kind: o.kind,
      patientName: o.patientName,
      names: o.names,
      abnormal: o.abnormal,
      critical: o.critical || !!o.urgentFinding,
      isNew: o.isNew,
      at: o.checkedAt ?? o.reportedAt,
      link: orderLink(o),
    }))
  const stays = db.admissions
    .filter((a) => a.status === "admitted" && a.doctorId === doctorId)
    .map((a) => ({
      id: a.id,
      patientName: name(patient(a.patientId)),
      wardName: db.wards.find((w) => w.id === a.ward)?.name ?? a.ward,
      bed: a.bed,
      /** Day 1 is the day they came in. */
      day: a.admittedAt
        ? Math.floor(
            (Date.now() - new Date(a.admittedAt).getTime()) / 86_400_000
          ) + 1
        : undefined,
      condition: a.condition,
      newResult: db.orders.some(
        (o) => o.admissionId === a.id && orderView(db, o).isNew
      ),
    }))
  const appts = db.appointments.filter(
    (a) =>
      a.doctorId === doctorId &&
      a.status !== "cancelled" &&
      kigaliDate(a.startsAt) === today
  )
  const lateAfter = now.getTime() - 30 * 60_000
  const hours = hoursOn(schedule, today)
  return {
    kind: "doctor" as const,
    doctorName: shortDoctor(doctorId),
    departments: schedule?.departments ?? [],
    hours,
    breakFrom: schedule?.breakFrom,
    breakTo: schedule?.breakTo,
    waiting: mine,
    seen: seen.length,
    minutesEach: lengths.length
      ? Math.round(lengths.reduce((n, m) => n + m, 0) / lengths.length)
      : null,
    results,
    stays,
    appointments: {
      booked: appts.length,
      left: appts
        .filter(
          (a) =>
            a.status === "scheduled" &&
            new Date(a.startsAt).getTime() >= lateAfter
        )
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
        .map((a) => ({
          id: a.id,
          at: a.startsAt,
          patientName: name(patient(a.patientId)),
          reason: a.reason,
        })),
    },
  }
}

function audit(path: string, method: string, body: unknown, result: unknown) {
  const db = load()
  const who = db.users.find((u) => u.id === db.sessionUserId)
  if (!who) return
  const parts = path.split("?")[0].split("/")
  if (method === "GET") {
    if (parts[0] !== "patients" || !parts[1] || parts[2]) return
    const record = `HMS-${String((result as Patient).number).padStart(6, "0")}`
    const since = new Date(Date.now() - 10 * 60_000).toISOString()
    const again = db.audit.some(
      (l) =>
        l.by === who.id &&
        l.action === "record.opened" &&
        l.record === record &&
        l.at > since
    )
    if (again) return
    log(db, who, {
      action: "record.opened",
      record,
      href: `/patients/${parts[1]}`,
    })
  } else {
    const line = describeWrite(db, parts, method, body ?? {}, result)
    if (!line) return
    log(db, who, line)
  }
  persist(db)
}

async function handle(path: string, method: string, body?: unknown) {
  const db = load()
  if (markNoShows(db)) persist(db)
  const [route, query = ""] = path.split("?")
  const params = new URLSearchParams(query)
  const parts = route.split("/")
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- request bodies are read per route
  const input = (body ?? {}) as any
  const done = <T>(value: T) => {
    persist(db)
    return value
  }

  // Signing in, administration, the audit trail and the rules.
  const admin = await adminApi(db, adminCtx(db), {
    parts,
    method,
    input,
    params,
  })
  if (admin.handled) return admin.value

  // Billing: bills, payments, tills, claims, prices and reports.
  const billing = billingApi(db, billingCtx(db), {
    parts,
    method,
    input,
    params,
    signedIn: (roles) => signedIn(db, roles),
    done,
  })
  if (billing.handled) {
    persist(db)
    return billing.value
  }

  // The military roster, as mms would send it, with who is already a patient.
  if (route === "roster" && method === "GET") {
    signedIn(db, FRONT_DESK)
    return ROSTER.map((person) => ({
      ...person,
      patientId: db.patients.find((p) => p.militaryId === person.id)?.id,
    }))
  }

  if (route === "dashboard") {
    const staff = signedIn(db)
    const view =
      staff.role === "doctor" && staff.doctorId !== undefined
        ? doctorDashboard(db, staff.doctorId)
        : hospitalDashboard(db, staff)
    // Working out the money opens bills for new visits: keep them.
    persist(db)
    return view
  }

  // Patients
  if (parts[0] === "patients") {
    signedIn(db, FRONT_DESK)
    const id = parts[1]
    if (!id && method === "GET") {
      const q = (params.get("q") ?? "").trim().toLowerCase()
      const number = q.replace(/^hms-0*/, "")
      return [...db.patients]
        .filter(
          (p) =>
            !q ||
            [p.firstName, p.middleName, p.lastName]
              .filter(Boolean)
              .join(" ")
              .toLowerCase()
              .includes(q) ||
            String(p.number) === number ||
            p.phone?.includes(q) ||
            p.identificationNumber?.toLowerCase() === q ||
            p.serviceNumber?.toLowerCase().includes(q) ||
            p.dateOfBirth === q
        )
        .sort((a, b) => b.number - a.number)
        .slice(0, 100)
    }
    // Registering a soldier from the roster: who they are comes from mms.
    if (!id && method === "POST" && input.militaryId !== undefined) {
      const person =
        ROSTER.find((r) => r.id === Number(input.militaryId)) ??
        fail(404, "This soldier isn't on the roster.")
      const existing = db.patients.find((p) => p.militaryId === person.id)
      if (existing)
        fail(409, {
          message: "This soldier is already registered.",
          matches: [existing],
        })
      const patient = patientFromRoster(
        person,
        newId(),
        db.nextPatientNumber++,
        new Date().toISOString()
      )
      db.patients.push(patient)
      return done(patient)
    }
    // Quick registration in an emergency: no name yet, only what can be
    // seen. The record is completed once the patient is identified.
    if (!id && method === "POST" && input.unidentified) {
      if (input.gender !== "Male" && input.gender !== "Female")
        fail(400, "Pick the patient's sex.")
      const age = Number(input.approximateAge)
      if (!Number.isInteger(age) || age < 0 || age > 120)
        fail(400, "Enter an approximate age between 0 and 120.")
      const patient: Patient = {
        id: newId(),
        number: db.nextPatientNumber++,
        firstName: "Unknown",
        lastName: input.gender,
        sex: input.gender,
        dateOfBirth: `${new Date().getFullYear() - age}-01-01`,
        unidentified: true,
        createdAt: new Date().toISOString(),
      }
      db.patients.push(patient)
      return done(patient)
    }
    if (!id && method === "POST") {
      const matches = duplicates(db, input)
      if (matches.length)
        fail(409, { message: "Review potential matching records.", matches })
      const patient: Patient = {
        id: newId(),
        number: db.nextPatientNumber++,
        firstName: "",
        lastName: "",
        createdAt: new Date().toISOString(),
      }
      applyPatient(patient, input)
      db.patients.push(patient)
      return done(patient)
    }
    const patient = findPatient(db, id)
    // The unidentified patient turned out to be someone already on record:
    // everything recorded under the temporary record moves to theirs, and
    // the temporary record goes.
    if (parts[2] === "merge" && method === "POST") {
      if (!patient.unidentified)
        fail(409, "Only an unidentified patient's record can be merged.")
      const target = findPatient(db, String(input.intoId ?? ""))
      if (target.id === patient.id) fail(400, "Pick another record.")
      for (const list of [
        db.appointments,
        db.encounters,
        db.admissions,
        db.orders,
        db.rxs,
        db.bills,
      ] as { patientId: string }[][])
        for (const item of list)
          if (item.patientId === patient.id) item.patientId = target.id
      const moved = db.health[patient.id] ?? []
      if (moved.length)
        db.health[target.id] = [...(db.health[target.id] ?? []), ...moved]
      delete db.health[patient.id]
      db.patients = db.patients.filter((p) => p.id !== patient.id)
      return done(target)
    }
    if (parts[2] === "health")
      return healthRoute(db, patient, method, input, parts[3])
    if (parts[2] === "intake-history") {
      return {
        appointments: db.appointments
          .filter((a) => a.patientId === id)
          .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
          .map((a) => appointmentView(db, a)),
        visits: db.encounters
          .filter((e) => e.patientId === id)
          .sort((a, b) => b.arrivedAt.localeCompare(a.arrivedAt))
          .map((e) => encounterView(db, e)),
      }
    }
    if (method === "GET") return patient
    if (method === "PATCH") {
      // A soldier's identity is mms's: those fields are kept as they are.
      if (patient.militaryId !== undefined)
        for (const field of [
          "firstName",
          "middleName",
          "lastName",
          "dateOfBirth",
          "gender",
        ])
          delete input[field]
      const merged = { ...patient, ...input } as PatientInput
      const matches = duplicates(
        db,
        { ...merged, confirmDuplicate: input.confirmDuplicate },
        id
      )
      if (matches.length)
        fail(409, { message: "Review potential matching records.", matches })
      if (input.identified && patient.unidentified) {
        if (!input.firstName?.trim() || !input.lastName?.trim())
          fail(400, "Enter the patient's first and last name.")
        delete patient.unidentified
      }
      applyPatient(patient, input)
      return done(patient)
    }
    if (method === "DELETE") {
      db.patients = db.patients.filter((p) => p.id !== id)
      db.appointments = db.appointments.filter((a) => a.patientId !== id)
      db.encounters = db.encounters.filter((e) => e.patientId !== id)
      db.admissions = db.admissions.filter((a) => a.patientId !== id)
      return done(undefined)
    }
  }

  // Doctors (the Medical unit on the roster) and their schedules
  // Departments and the services inside them
  if (route === "departments" && method === "GET") {
    signedIn(db)
    return db.departments
  }
  if (route === "departments" && method === "POST") {
    signedIn(db, ["administrator"])
    const name = String(input.name ?? "").trim()
    const code = String(input.code ?? "")
      .trim()
      .toUpperCase()
    if (!name) fail(400, "Enter the department's name.")
    if (!/^[A-Z]{2}$/.test(code))
      fail(400, "Ticket letters are two letters, like IM.")
    if (
      name === TRIAGE ||
      db.departments.some((d) => d.name.toLowerCase() === name.toLowerCase())
    )
      fail(409, "A department with this name already exists.")
    if (code === "TR" || db.departments.some((d) => d.code === code))
      fail(409, "These ticket letters are already used.")
    const department: Department = { name, code, services: [] }
    db.departments.push(department)
    rememberCodes([department])
    return done(department)
  }
  if (
    parts[0] === "departments" &&
    parts[2] === "services" &&
    method === "POST"
  ) {
    signedIn(db, ["administrator"])
    const department = db.departments.find((d) => d.code === parts[1])
    if (!department) return fail(404, "This department doesn't exist.")
    const name = String(input.name ?? "").trim()
    if (!name) fail(400, "Enter the service's name.")
    const taken = db.departments.find((d) =>
      d.services.some((x) => x.toLowerCase() === name.toLowerCase())
    )
    if (taken) fail(409, `This service already exists in ${taken.name}.`)
    department.services.push(name)
    return done(department)
  }
  if (parts[0] === "departments" && parts[1] && !parts[2]) {
    const staff = signedIn(db, ["administrator"])
    const department = db.departments.find((d) => d.code === parts[1])
    if (!department) return fail(404, "This department doesn't exist.")
    const old = department.name
    if (old === EMERGENCY)
      fail(409, "The emergency department can't be renamed or deleted.")
    if (method === "PATCH") {
      const name = String(input.name ?? "").trim()
      if (!name) fail(400, "Enter the department's name.")
      if (name === old) return done(department)
      if (
        name === TRIAGE ||
        db.departments.some(
          (d) => d !== department && d.name.toLowerCase() === name.toLowerCase()
        )
      )
        fail(409, "A department with this name already exists.")
      // Keep today's consultation price under the new name.
      const now = new Date().toISOString()
      const price = priceAt(db, "consult:" + old, now)
      for (const c of db.priceChanges)
        if (c.key === "consult:" + old) c.key = "consult:" + name
      if (priceAt(db, "consult:" + name, now) !== price)
        db.priceChanges.push({
          key: "consult:" + name,
          price,
          was: priceAt(db, "consult:" + name, now),
          at: now,
          by: staff.name,
        })
      // Every visit, booking and timetable follows the new name.
      for (const e of db.encounters) {
        if (e.department === old) e.department = name
        if (e.referredFrom === old) e.referredFrom = name
        if (e.consultation?.referTo === old) e.consultation.referTo = name
      }
      for (const a of db.appointments)
        if (a.department === old) a.department = name
      for (const schedule of Object.values(db.schedules))
        schedule.departments = schedule.departments.map((d) =>
          d === old ? name : d
        )
      department.name = name
      rememberCodes([department])
      return done(department)
    }
    if (method === "DELETE") {
      const doctorsHere = Object.values(db.schedules).filter((x) =>
        x.departments.includes(old)
      ).length
      if (doctorsHere)
        fail(
          409,
          `${doctorsHere} doctor(s) work in ${old}. Change their timetables first.`
        )
      const open = db.encounters.some(
        (e) => e.department === old && !["done", "cancelled"].includes(e.status)
      )
      const booked = db.appointments.some(
        (a) =>
          a.department === old &&
          a.status === "scheduled" &&
          a.startsAt >= new Date().toISOString()
      )
      if (open || booked)
        fail(
          409,
          `Patients are waiting or booked in ${old}. Finish or move them first.`
        )
      db.departments = db.departments.filter((d) => d !== department)
      return done({ ok: true })
    }
  }
  if (parts[0] === "departments" && parts[2] === "services") {
    signedIn(db, ["administrator"])
    const department = db.departments.find((d) => d.code === parts[1])
    if (!department) return fail(404, "This department doesn't exist.")
    const old = String(input.from ?? input.name ?? "").trim()
    if (!department.services.includes(old))
      return fail(404, "This service doesn't exist.")
    if (method === "PATCH") {
      const name = String(input.to ?? "").trim()
      if (!name) fail(400, "Enter the service's name.")
      if (name === old) return done(department)
      const taken = db.departments.find((d) =>
        d.services.some(
          (x) => x !== old && x.toLowerCase() === name.toLowerCase()
        )
      )
      if (taken) fail(409, `This service already exists in ${taken.name}.`)
      department.services = department.services.map((x) =>
        x === old ? name : x
      )
      for (const schedule of Object.values(db.schedules))
        if (schedule.services)
          schedule.services = schedule.services.map((x) =>
            x === old ? name : x
          )
      return done(department)
    }
    if (method === "DELETE") {
      const doctorsHere = Object.values(db.schedules).filter((x) =>
        x.services?.includes(old)
      ).length
      if (doctorsHere)
        fail(
          409,
          `${doctorsHere} doctor(s) practise ${old}. Change their timetables first.`
        )
      department.services = department.services.filter((x) => x !== old)
      return done(department)
    }
  }

  if (parts[0] === "doctors") {
    if (!parts[1] && method === "GET") {
      signedIn(db, FRONT_DESK)
      return doctors(db)
    }
    if (parts[2] === "schedule" && method === "PUT") {
      signedIn(db, ["administrator"])
      const id = Number(parts[1])
      if (!DOCTOR_ROSTER.some((d) => d.id === id))
        fail(404, "This doctor isn't on the roster.")
      const schedule = input as Schedule
      if (!schedule.departments?.length)
        fail(400, "Pick at least one department.")
      for (const day of Object.values(schedule.days ?? {}))
        if (day && day.from >= day.to)
          fail(400, "Each working day must end after it starts.")
      if (
        schedule.breakFrom &&
        schedule.breakTo &&
        schedule.breakFrom >= schedule.breakTo
      )
        fail(400, "The break must end after it starts.")
      // Keep their services that still sit in one of their departments.
      const services = (
        schedule.services ??
        db.schedules[id]?.services ??
        []
      ).filter((name) =>
        db.departments.some(
          (d) =>
            schedule.departments.includes(d.name) && d.services.includes(name)
        )
      )
      db.schedules[id] = {
        departments: schedule.departments,
        services,
        slotMinutes: Number(schedule.slotMinutes) || DEFAULT_SLOT_MINUTES,
        breakFrom: schedule.breakFrom || undefined,
        breakTo: schedule.breakTo || undefined,
        days: schedule.days,
      }
      return done(doctors(db).find((d) => d.id === id))
    }
  }

  // Free times for a booking
  if (route === "slots" && method === "GET") {
    signedIn(db, FRONT_DESK)
    const doctorId = params.get("doctorId")
    return slotsFor({
      doctors: doctors(db),
      bookings: db.appointments,
      department: params.get("department") ?? "",
      date: params.get("date") ?? kigaliDate(new Date()),
      doctorId: doctorId ? Number(doctorId) : undefined,
      patientId: params.get("patientId") ?? undefined,
      ignoreId: params.get("ignore") ?? undefined,
    })
  }

  // Appointments
  if (parts[0] === "appointments") {
    signedIn(db, FRONT_DESK)
    const id = parts[1]
    if (!id && method === "GET") {
      // ?from=&to= (Kigali dates) gives a calendar's range in full;
      // otherwise the latest 100.
      const from = params.get("from")
      const to = params.get("to") ?? from
      const list = [...db.appointments].sort((a, b) =>
        b.startsAt.localeCompare(a.startsAt)
      )
      return (
        from
          ? list.filter((a) => {
              const day = kigaliDate(a.startsAt)
              return day >= from && day <= to!
            })
          : list.slice(0, 100)
      ).map((a) => appointmentView(db, a))
    }
    /** The booking rules (src/lib/schedule.ts) for a new or moved booking. */
    const check = (
      details: Pick<
        Appointment,
        "patientId" | "department" | "doctorId" | "startsAt"
      >,
      ignoreId?: string
    ) => {
      const problem = bookingProblem({
        doctors: doctors(db),
        bookings: db.appointments,
        department: details.department,
        date: kigaliDate(details.startsAt),
        doctorId: details.doctorId,
        patientId: details.patientId,
        ignoreId,
        startsAt: details.startsAt,
      })
      if (problem) fail(409, problem)
    }
    const doctorOf = (value: unknown) =>
      value === null || value === undefined || value === ""
        ? undefined
        : Number(value)
    if (!id && method === "POST") {
      const { patientId, department, startsAt, reason } = input as Appointment
      if (findPatient(db, patientId).diedAt) fail(409, "This patient has died.")
      const doctorId = doctorOf(input.doctorId)
      check({ patientId, department, doctorId, startsAt })
      const appointment: Appointment = {
        id: newId(),
        patientId,
        department,
        doctorId,
        reason,
        startsAt: new Date(startsAt).toISOString(),
        status: "scheduled",
      }
      db.appointments.push(appointment)
      return done(appointmentView(db, appointment))
    }
    const appointment =
      db.appointments.find((a) => a.id === id) ??
      fail(404, "Appointment not found.")
    if (appointment.status !== "scheduled")
      fail(409, "Only scheduled appointments can be changed.")
    if (method === "PATCH") {
      const { department, startsAt, reason } = input as Appointment
      const doctorId = doctorOf(input.doctorId)
      check(
        { patientId: appointment.patientId, department, doctorId, startsAt },
        id
      )
      Object.assign(appointment, {
        department,
        doctorId,
        reason,
        startsAt: new Date(startsAt).toISOString(),
      })
      if (doctorId === undefined) delete appointment.doctorId
      return done(appointmentView(db, appointment))
    }
    if (parts[2] === "cancel") {
      appointment.status = "cancelled"
      return done(undefined)
    }
    if (parts[2] === "no-show") {
      if (new Date(appointment.startsAt).getTime() > Date.now())
        fail(409, "Only an appointment whose time has passed can be a no-show.")
      appointment.status = "no-show"
      return done(undefined)
    }
    if (parts[2] === "check-in") {
      enqueue(db, appointment.patientId, appointment.department, appointment.id)
      appointment.status = "checked-in"
      // Booked with any available doctor: the first one free then takes it.
      if (appointment.doctorId === undefined) {
        const date = kigaliDate(appointment.startsAt)
        const start = kigaliMinutes(appointment.startsAt)
        const all = doctors(db)
        const free = all.find(
          (d) =>
            worksAt(
              d,
              appointment.department,
              date,
              start,
              DEFAULT_SLOT_MINUTES
            ) &&
            !db.appointments.some(
              (a) =>
                a.id !== appointment.id &&
                a.doctorId === d.id &&
                (a.status === "scheduled" || a.status === "checked-in") &&
                kigaliDate(a.startsAt) === date &&
                Math.abs(kigaliMinutes(a.startsAt) - start) <
                  bookingLength(a, all)
            )
        )
        if (free) appointment.doctorId = free.id
      }
      return done(undefined)
    }
  }

  // Queue
  if (parts[0] === "queue") {
    signedIn(db, FRONT_DESK)
    const id = parts[1]
    // Everyone still here (urgent first, then by arrival); ?scope=today
    // adds today's finished and cancelled visits, for the day's figures.
    if (!id && method === "GET") {
      const department = params.get("department")
      const today = kigaliDate(new Date())
      const allToday = params.get("scope") === "today"
      if (allToday) ensureBills(db, billingCtx(db))
      return db.encounters
        .filter(
          (e) =>
            (ACTIVE.includes(e.status) ||
              (allToday && kigaliDate(e.arrivedAt) === today)) &&
            (!department || e.department === department)
        )
        .sort(
          (a, b) =>
            Number(b.priority === "urgent") - Number(a.priority === "urgent") ||
            acuityRank(a) - acuityRank(b) ||
            a.arrivedAt.localeCompare(b.arrivedAt) ||
            a.number - b.number
        )
        .map((e) => ({
          ...encounterView(db, e),
          checkout:
            allToday && e.status === "done" ? checkout(db, e) : undefined,
        }))
    }
    if (!id && method === "POST") {
      const { patientId, urgentReason, ...rest } = input as {
        patientId: string
        department?: string
        urgentReason?: string
      }
      // Reception sends walk-ins to triage, where the nurse picks the
      // department, or someone in danger straight to Emergency.
      const department = rest.department || TRIAGE
      if (findPatient(db, patientId).diedAt) fail(409, "This patient has died.")
      if (department === EMERGENCY) {
        if (!urgentReason?.trim())
          fail(400, "Enter what is wrong, for the emergency team.")
      } else if (urgentReason?.trim())
        signedIn(db, ["nurse", "doctor", "administrator"])
      findPatient(db, patientId)
      return done(
        encounterView(
          db,
          enqueue(db, patientId, department, undefined, urgentReason?.trim())
        )
      )
    }
    const entry =
      db.encounters.find((e) => e.id === id) ??
      fail(404, "This queue entry doesn't exist.")
    const expect = (...statuses: QueueStatus[]) => {
      if (!statuses.includes(entry.status))
        fail(409, "This patient's place in the queue has changed. Refresh.")
    }
    const now = new Date().toISOString()
    switch (parts[2]) {
      case "begin-triage":
        signedIn(db, ["nurse", "administrator"])
        if (!needsTriage(entry)) fail(409, "Refresh the triage queue.")
        entry.triageStarted = true
        return done(encounterView(db, entry))
      case "cancel-triage":
        // The nurse closed the form without finishing: back to the list.
        signedIn(db, ["nurse", "administrator"])
        if (needsTriage(entry)) delete entry.triageStarted
        return done(undefined)
      case "call":
        if (needsTriage(entry))
          fail(409, "Complete triage before calling this patient.")
        expect("waiting", "called")
        if (entry.status === "waiting") {
          entry.doctorId =
            input.doctorId ??
            entry.doctorId ??
            doctorToCall(db, entry.department)
          if (entry.doctorId === undefined) delete entry.doctorId
        }
        entry.status = "called"
        entry.calledAt = now
        return done(encounterView(db, entry))
      case "start":
        expect("called")
        entry.status = "with-doctor"
        entry.startedAt = now
        return done(undefined)
      case "confirm-return":
        signedIn(db, ["administrator", "nurse", "receptionist"])
        expect("investigations")
        if (investigations(db, entry).investigationStage !== "ready")
          fail(409, "Results are pending.")
        entry.returnedAt = now
        return done(encounterView(db, entry))
      case "resume":
        requireClinician(db, entry)
        expect("investigations")
        if (
          !entry.returnedAt ||
          investigations(db, entry).investigationStage !== "ready"
        )
          fail(
            409,
            "Wait for results and confirmation of the patient's return."
          )
        entry.status = "with-doctor"
        entry.startedAt = now
        return done(encounterView(db, entry))
      case "done":
        return fail(409, "Finish the consultation from the doctor's record.")
      case "requeue":
        // Called but didn't come: back on the list, keeping their place.
        expect("called")
        entry.status = "waiting"
        delete entry.doctorId
        delete entry.calledAt
        return done(undefined)
      case "acuity": {
        // The emergency team grades how serious it is; the list follows.
        const who = signedIn(db, ["nurse", "administrator", "doctor"])
        if (entry.department !== EMERGENCY)
          fail(409, "Only Emergency Department patients get a level.")
        if (!ACTIVE.includes(entry.status))
          fail(409, "This patient is no longer in the department.")
        const level = Number(input.level)
        if (![1, 2, 3, 4, 5].includes(level))
          fail(400, "Pick a level from 1 to 5.")
        setAcuity(entry, level as Acuity, who.name)
        return done(encounterView(db, entry))
      }
      case "priority": {
        signedIn(db, ["nurse", "administrator", "doctor"])
        if (entry.department === EMERGENCY)
          fail(409, "Emergency tickets stay urgent.")
        expect("waiting")
        const reason = String(input.urgentReason ?? "").trim()
        entry.priority = reason ? "urgent" : "normal"
        if (reason) entry.urgentReason = reason
        else delete entry.urgentReason
        return done(undefined)
      }
      case "department": {
        expect("waiting")
        const department = String(input.department ?? "")
        if (!department) fail(400, "Pick a department.")
        if (department !== entry.department) {
          delete entry.triageStarted
          if (department === EMERGENCY) entry.priority = "urgent"
          else if (entry.department === EMERGENCY && !entry.urgentReason)
            entry.priority = "normal"
          entry.department = department
          entry.number = nextNumber(db, department)
          entry.ticket = ticketOf(department, entry.number)
        }
        return done(encounterView(db, entry))
      }
      case "cancel":
        expect("waiting", "called")
        entry.status = "cancelled"
        delete entry.doctorId
        return done(undefined)
      case "complete-triage":
      case "vitals": {
        expect(...ACTIVE)
        const completing = parts[2] === "complete-triage"
        const staff = signedIn(
          db,
          completing
            ? ["nurse", "administrator"]
            : ["nurse", "administrator", "doctor"]
        )
        if (
          completing !== needsTriage(entry) ||
          (completing && !entry.triageStarted)
        )
          fail(409, "Refresh the queue and check the triage status.")
        const { urgentReason, level, ...values } = input as Vitals & {
          urgentReason?: string
          level?: number
        }
        // In the Emergency Department the readings come with a level.
        if (level !== undefined) {
          if (entry.department !== EMERGENCY)
            fail(409, "Only Emergency Department patients get a level.")
          if (![1, 2, 3, 4, 5].includes(Number(level)))
            fail(400, "Pick a level from 1 to 5.")
          if (!Object.values(cleanVitals(values)).some((v) => v !== undefined))
            fail(400, "Enter at least one reading.")
          setAcuity(entry, Number(level) as Acuity, staff.name)
        }
        entry.vitals = {
          ...cleanVitals(values),
          takenAt: now,
          takenBy: staff.name,
        }
        if (urgentReason?.trim() && entry.status === "waiting") {
          entry.priority = "urgent"
          entry.urgentReason = urgentReason.trim()
        }
        if (completing) {
          const complaint = String(input.complaint ?? "").trim()
          if (
            !complaint ||
            !Object.values(entry.vitals).some((v) => typeof v === "number")
          )
            fail(400, "Enter a complaint and a reading.")
          entry.priority = urgentReason?.trim() ? "urgent" : "normal"
          if (entry.priority === "normal") delete entry.urgentReason
          // The nurse decides where the patient goes next.
          const to = String(input.department ?? "")
          if (!db.departments.some((d) => d.name === to))
            fail(400, "Choose the department the patient goes to.")
          if (to !== entry.department) {
            entry.department = to
            entry.number = nextNumber(db, to)
            entry.ticket = ticketOf(to, entry.number)
          }
          if (to === EMERGENCY) entry.priority = "urgent"
          entry.triage = {
            complaint,
            readings: entry.vitals,
            priority: entry.priority,
          }
          delete entry.triageStarted
        }
        return done(encounterView(db, entry))
      }
    }
  }

  // A visit: the consultation of one queue ticket.
  if (parts[0] === "visits") {
    signedIn(db, ["administrator", "doctor", "nurse"])
    const entry =
      db.encounters.find((e) => e.id === parts[1]) ??
      fail(404, "This visit doesn't exist.")
    if (needsTriage(entry)) fail(409, "Complete triage first.")
    const patient = findPatient(db, entry.patientId)
    if (!parts[2] && method === "GET")
      return {
        ...encounterView(db, entry),
        patient,
        pharmacy: (() => {
          const rx = db.rxs.find(
            (x) => x.encounterId === entry.id && x.status !== "cancelled"
          )
          return rx && rxView(db, rx)
        })(),
        history: db.encounters
          .filter(
            (e) =>
              e.patientId === entry.patientId &&
              e.id !== entry.id &&
              e.status === "done"
          )
          .sort((a, b) => b.arrivedAt.localeCompare(a.arrivedAt))
          .slice(0, 10)
          .map((e) => encounterView(db, e)),
      }
    if (!parts[2] && method === "PATCH") {
      requireClinician(db, entry)
      if (!["with-doctor", "investigations"].includes(entry.status))
        fail(409, "Open an active consultation to make changes.")
      const draft = input as Partial<Consultation>
      entry.consultation = {
        diagnoses: [],
        prescriptions: [],
        ...entry.consultation,
        ...draft,
      }
      return done(encounterView(db, entry))
    }
    if (parts[2] === "finish") {
      requireClinician(db, entry)
      if (
        db.orders.some(
          (o) =>
            o.encounterId === entry.id &&
            (!DONE_STATUSES.includes(o.status) || !o.reviewedAt)
        )
      )
        fail(409, "Complete and review every investigation first.")
      if (entry.status !== "with-doctor")
        fail(409, "Only a visit in progress can be finished.")
      const c: Consultation = {
        diagnoses: [],
        prescriptions: [],
        ...entry.consultation,
        ...(input as Partial<Consultation>),
      }
      if (!c.diagnoses.length) fail(400, "Add at least one diagnosis.")
      if (!c.outcome) fail(400, "Choose what happens next.")
      const result: Record<string, unknown> = {}
      if (c.outcome === "follow-up") {
        const days = Math.max(1, Math.min(90, Number(input.followUpDays) || 7))
        const startsAt = firstFreeSlot(db, entry, days)
        if (!startsAt)
          fail(
            409,
            "No free time with this doctor in the month after that day."
          )
        const appointment: Appointment = {
          id: newId(),
          patientId: entry.patientId,
          department: entry.department,
          doctorId: entry.doctorId,
          reason: "Follow-up",
          startsAt: startsAt!,
          status: "scheduled",
        }
        db.appointments.push(appointment)
        c.followUpAt = startsAt!
        result.followUp = appointmentView(db, appointment)
      }
      if (c.outcome === "admit") {
        const ward = db.wards.find((w) => w.id === c.admitWard)
        if (!ward) fail(400, "Pick a ward.")
        if (!ward!.open)
          fail(409, `The ${ward!.name} isn't taking new patients.`)
        if (!c.admitReason?.trim()) fail(400, "Say why they need a bed.")
      }
      if (c.outcome === "refer" && !c.referTo)
        fail(400, "Pick the department to send them to.")
      // Only the Emergency Department ends a visit in theatre, with a
      // transfer, or with a death.
      if (
        ["theatre", "transfer", "died"].includes(c.outcome!) &&
        entry.department !== EMERGENCY
      )
        fail(400, "Only Emergency Department visits can end this way.")
      if (c.outcome === "theatre" && !c.theatreReason?.trim())
        fail(400, "Say what the operation is for.")
      if (
        c.outcome === "transfer" &&
        (!c.transferTo?.trim() || !c.transferReason?.trim())
      )
        fail(400, "Enter the receiving hospital and the reason.")
      if (c.outcome === "died") {
        if (!c.deathCause?.trim()) fail(400, "Enter the cause of death.")
        c.deathAt = new Date().toISOString()
        findPatient(db, entry.patientId).diedAt = c.deathAt
      }
      entry.consultation = c
      entry.status = "done"
      entry.startedAt ??= new Date().toISOString()
      entry.doneAt = new Date().toISOString()
      // Medicines go to the pharmacy; for a patient staying in, to the ward
      // chart instead, which the pharmacy supplies once they have a bed.
      if (c.outcome !== "admit" && c.outcome !== "died") {
        // Keep the original prescription, including the items bought elsewhere.
        // Handwritten lines have no catalogue ID and must not be fuzzy-matched.
        for (const line of c.prescriptions)
          line.outside = !line.medicineId || stockOf(db, line.medicineId) === 0
        const internal = c.prescriptions.filter((line) => !line.outside)
        result.outsideOnly = c.prescriptions.length > 0 && !internal.length
        sendToPharmacy(
          db,
          {
            patientId: entry.patientId,
            source: "opd",
            encounterId: entry.id,
            doctorName: doctorName(entry.doctorId) ?? signedIn(db).name,
          },
          internal
        )
      }
      if (c.outcome === "refer") {
        const next = enqueue(db, entry.patientId, c.referTo!)
        next.referredFrom = entry.department
        result.referral = encounterView(db, next)
      }
      if (c.outcome === "admit") {
        const admission: Admission = {
          id: newId(),
          patientId: entry.patientId,
          encounterId: entry.id,
          ward: c.admitWard!,
          status: "requested",
          reason: c.admitReason!.trim(),
          source: "OPD",
          requestedBy: entry.doctorId,
          doctorId: entry.doctorId,
          requestedAt: new Date().toISOString(),
          condition: "watch",
        }
        db.admissions.push(admission)
        result.admission = admissionView(db, admission)
      }
      return done({ ...encounterView(db, entry), ...result })
    }
  }

  // Wards and their beds
  if (route === "nurses" && method === "GET") {
    signedIn(db, ["administrator"])
    return NURSES
  }
  if (parts[0] === "wards") {
    if (!parts[1] && method === "GET") {
      signedIn(db, FRONT_DESK)
      return db.wards.map((w) => wardView(db, w))
    }
    if (!parts[1] && method === "POST") {
      signedIn(db, ["administrator"])
      const ward = cleanWard(db, input)
      db.wards.push(ward)
      return done(wardView(db, ward))
    }
    const ward =
      db.wards.find((w) => w.id === parts[1]) ??
      fail(404, "This ward doesn't exist.")
    if (!parts[2] && method === "GET") {
      signedIn(db, ["administrator", "doctor", "nurse"])
      return bedMap(db, ward!)
    }
    if (!parts[2] && method === "POST") {
      signedIn(db, ["administrator"])
      const changed = cleanWard(db, input, ward!)
      Object.assign(ward!, changed)
      // Beds taken away take their cleaning or closed marks with them.
      for (const key of Object.keys(db.bedStates))
        if (
          key.startsWith(`${ward!.id}:`) &&
          Number(key.split(":")[1]) > ward!.beds
        )
          delete db.bedStates[key]
      return done(wardView(db, ward!))
    }
    if (parts[2] === "beds" && parts[3] && method === "POST") {
      const staff = signedIn(db, ["administrator", "doctor", "nurse"])
      const n = Number(parts[3])
      if (!Number.isInteger(n) || n < 1 || n > ward!.beds)
        fail(404, "This bed doesn't exist.")
      if (takenBeds(db, ward!.id).includes(n))
        fail(409, `Bed ${n} has a patient in it.`)
      const key = `${ward!.id}:${n}`
      const held = db.bedStates[key]
      const at = new Date().toISOString()
      switch (input.action) {
        case "clean":
          if (held?.state !== "cleaning")
            fail(409, "This bed has changed. Refresh.")
          delete db.bedStates[key]
          break
        case "open":
          if (held?.state !== "closed")
            fail(409, "This bed has changed. Refresh.")
          delete db.bedStates[key]
          break
        case "close": {
          if (held) fail(409, "This bed has changed. Refresh.")
          const reason = String(input.reason ?? "").trim()
          if (!reason) fail(400, "Say why the bed is closed.")
          db.bedStates[key] = { state: "closed", reason, by: staff.name, at }
          break
        }
        default:
          fail(400, "Unknown bed action.")
      }
      return done(bedMap(db, ward!))
    }
  }

  // Tests: doctors order them, the lab and radiology do them
  if (route === "orders" && method === "POST") {
    const staff = signedIn(db, ["administrator", "doctor"])
    const patient = findPatient(db, String(input.patientId))
    const encounterId =
      !input.admissionId && input.encounterId
        ? String(input.encounterId)
        : undefined
    const admissionId = input.admissionId
      ? String(input.admissionId)
      : undefined
    if (
      encounterId &&
      !db.encounters.some(
        (e) => e.id === encounterId && e.patientId === patient.id
      )
    )
      fail(404, "This visit doesn't exist.")
    if (
      admissionId &&
      !db.admissions.some(
        (a) =>
          a.id === admissionId &&
          a.patientId === patient.id &&
          a.status === "admitted"
      )
    )
      fail(409, "This stay is closed.")
    const visit =
      encounterId && !admissionId
        ? db.encounters.find((e) => e.id === encounterId)
        : undefined
    if (visit) {
      requireClinician(db, visit)
      if (!["with-doctor", "investigations"].includes(visit.status))
        fail(409, "Order tests from an active consultation.")
    }
    const tests: string[] = Array.isArray(input.tests)
      ? input.tests.map(String)
      : []
    const lab = tests.filter((t) => labTest(t))
    const imaging = tests.filter((t) => imagingExam(t))
    if (!lab.length && !imaging.length) fail(400, "Pick at least one test.")
    const base = {
      patientId: patient.id,
      encounterId,
      admissionId,
      urgent:
        Boolean(input.urgent) ||
        visit?.priority === "urgent" ||
        visit?.department === EMERGENCY,
      note: String(input.note ?? "").trim() || undefined,
      orderedBy: staff.doctorId,
      orderedByName: doctorName(staff.doctorId) ?? staff.name,
      orderedAt: new Date().toISOString(),
      status: "ordered" as const,
    }
    const made: TestOrder[] = []
    if (lab.length) made.push({ ...base, id: newId(), kind: "lab", tests: lab })
    for (const exam of imaging)
      made.push({ ...base, id: newId(), kind: "imaging", tests: [exam] })
    if (visit) {
      visit.status = "investigations"
      visit.doctorId ??= staff.doctorId
      delete visit.returnedAt
    }
    db.orders.push(...made)
    return done(made.map((o) => orderView(db, o)))
  }
  if (route === "orders" && method === "GET") {
    signedIn(db, ["administrator", "doctor", "nurse"])
    const admissionId = params.get("admissionId")
    const encounterId = params.get("encounterId")
    const stay = admissionId
      ? db.admissions.find((a) => a.id === admissionId)
      : undefined
    return db.orders
      .filter((o) =>
        admissionId
          ? o.admissionId === admissionId ||
            (stay?.encounterId && o.encounterId === stay.encounterId)
          : encounterId
            ? o.encounterId === encounterId
            : o.patientId === params.get("patientId")
      )
      .sort((a, b) => b.orderedAt.localeCompare(a.orderedAt))
      .map((o) => orderView(db, o))
  }
  if (parts[0] === "orders" && parts[2] === "review" && method === "POST") {
    const order =
      db.orders.find((o) => o.id === parts[1]) ?? fail(404, "Order not found.")
    const visit =
      db.encounters.find((e) => e.id === order.encounterId) ??
      fail(404, "Visit not found.")
    requireClinician(db, visit)
    if (!DONE_STATUSES.includes(order.status) || visit.status === "done")
      fail(409, "Result unavailable for review.")
    order.reviewedAt = order.seenAt = new Date().toISOString()
    return done(orderView(db, order))
  }
  if (parts[0] === "orders" && parts[2] === "seen" && method === "POST") {
    const staff = signedIn(db, ["administrator", "doctor", "nurse"])
    const o =
      db.orders.find((x) => x.id === parts[1]) ??
      fail(404, "This order doesn't exist.")
    // Only a doctor opening it counts as seen.
    if (
      staff.role === "doctor" &&
      DONE_STATUSES.includes(o!.status) &&
      !o!.seenAt
    )
      o!.seenAt = new Date().toISOString()
    return done(orderView(db, o!))
  }
  if (route === "notifications" && method === "GET") {
    const staff = signedIn(db)
    if (staff.role !== "doctor") return []
    return db.orders
      .filter((o) => o.orderedBy === staff.doctorId)
      .map((o) => ({ o, v: orderView(db, o) }))
      .filter(({ v }) => v.alert)
      .sort((a, b) =>
        (b.o.checkedAt ?? b.o.reportedAt ?? "").localeCompare(
          a.o.checkedAt ?? a.o.reportedAt ?? ""
        )
      )
      .map(({ o, v }) => ({
        id: o.id,
        kind: o.kind,
        names: v.names,
        tests: o.tests,
        patientName: v.patientName,
        urgent: o.urgent,
        critical: v.critical || Boolean(o.urgentFinding),
        at: o.checkedAt ?? o.reportedAt,
        link: orderLink(o),
      }))
  }
  if (route === "alerts" && method === "GET") {
    signedIn(db, ["administrator", "doctor", "nurse"])
    return [...alertPatients(db)]
  }
  if (
    (parts[0] === "lab" || parts[0] === "radiology") &&
    parts[1] === "orders"
  ) {
    const staff = signedIn(db, ["administrator", "lab"])
    const kind = parts[0] === "lab" ? "lab" : "imaging"
    const today = kigaliDay(new Date().toISOString())
    if (!parts[2] && method === "GET")
      return db.orders
        .filter((o) => o.kind === kind)
        .filter(
          (o) =>
            !DONE_STATUSES.includes(o.status) ||
            kigaliDay(o.checkedAt ?? o.reportedAt ?? "") === today
        )
        .sort(
          (a, b) =>
            Number(b.urgent) - Number(a.urgent) ||
            a.orderedAt.localeCompare(b.orderedAt)
        )
        .map((o) => orderView(db, o))
    const o =
      db.orders.find((x) => x.id === parts[2] && x.kind === kind) ??
      fail(404, "This order doesn't exist.")
    const order = o!
    if (!parts[3] && method === "GET") return orderView(db, order)
    const now = new Date().toISOString()
    const expect = (...statuses: TestOrder["status"][]) => {
      if (!statuses.includes(order.status))
        fail(409, "This order has changed. Refresh.")
    }
    switch (parts[3]) {
      case "collect":
        expect("ordered")
        order.sampleNo = `L-${today.slice(0, 4)}-${String(db.nextSample++).padStart(4, "0")}`
        order.collectedAt = now
        order.collectedBy = staff.name
        order.status = "collected"
        return done(orderView(db, order))
      case "results": {
        expect("collected")
        const results: Results = {}
        for (const id of order.tests) {
          const values = (input.results ?? {})[id] ?? {}
          results[id] = {}
          for (const field of labTest(id)?.fields ?? [])
            if (values[field.id] !== undefined)
              results[id][field.id] = String(values[field.id]).trim()
        }
        order.results = results
        order.comment = String(input.comment ?? "").trim() || undefined
        order.savedAt = now
        if (input.send) {
          const missing = missingFields(order.tests, results)
          if (missing.length)
            fail(400, `Fill in every result first: ${missing.join(", ")}.`)
          order.status = "entered"
          order.enteredAt = now
          order.enteredBy = staff.name
          order.sentBack = undefined
        }
        return done(orderView(db, order))
      }
      case "check":
        expect("entered")
        if (input.action === "back") {
          const reason = String(input.reason ?? "").trim()
          if (!reason) fail(400, "Say what needs fixing.")
          order.status = "collected"
          order.sentBack = { reason, by: staff.name, at: now }
          return done(orderView(db, order))
        }
        if (order.enteredBy === staff.name)
          fail(409, "A second person has to check these results.")
        order.status = "checked"
        order.checkedAt = now
        order.checkedBy = staff.name
        return done(orderView(db, order))
      case "arrived":
        expect("ordered")
        order.status = "arrived"
        order.arrivedAt = now
        return done(orderView(db, order))
      case "imaged": {
        expect("ordered", "arrived")
        if (orderView(db, order).askPregnancy && !input.pregnancyAsked)
          fail(400, "Ask whether she may be pregnant first.")
        order.pregnancyAsked = Boolean(input.pregnancyAsked) || undefined
        order.arrivedAt ??= now
        order.status = "imaged"
        order.imagedAt = now
        order.imagedBy = staff.name
        return done(orderView(db, order))
      }
      case "report":
        expect("imaged")
        order.findings = String(input.findings ?? "").trim() || undefined
        order.conclusion = String(input.conclusion ?? "").trim() || undefined
        order.urgentFinding = Boolean(input.urgentFinding)
        order.savedAt = now
        if (input.send) {
          if (!order.conclusion) fail(400, "Write the conclusion first.")
          order.status = "reported"
          order.reportedAt = now
          order.reportedBy = staff.name
        }
        return done(orderView(db, order))
      case "correction": {
        expect("reported")
        const text = String(input.text ?? "").trim()
        if (!text) fail(400, "Write the correction first.")
        ;(order.corrections ??= []).push({ text, by: staff.name, at: now })
        // The doctor sees it again as new.
        order.seenAt = undefined
        order.reviewedAt = undefined
        return done(orderView(db, order))
      }
    }
  }

  // Admissions: requests for a bed, and who is in the hospital
  if (parts[0] === "admissions") {
    signedIn(db, ["administrator", "doctor", "nurse"])
    const id = parts[1]
    if (!id && method === "GET") {
      const status = params.get("status")
      return db.admissions
        .filter((a) =>
          status
            ? a.status === status
            : ["requested", "admitted"].includes(a.status)
        )
        .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt))
        .map((a) => admissionView(db, a))
    }
    /** The bed rules: a real, free bed, and the patient not in one yet. */
    const giveBed = (target: Admission, ward: string, bed: number) => {
      const w = db.wards.find((x) => x.id === ward) ?? fail(400, "Pick a ward.")
      if (!Number.isInteger(bed) || bed < 1 || bed > w!.beds)
        fail(400, "Pick a bed.")
      if (takenBeds(db, ward, target.id).includes(bed))
        fail(409, `Bed ${bed} in the ${w!.name} is taken.`)
      const held = db.bedStates[`${ward}:${bed}`]
      if (held)
        fail(
          409,
          held.state === "cleaning"
            ? `Bed ${bed} in the ${w!.name} is being cleaned.`
            : `Bed ${bed} in the ${w!.name} is closed.`
        )
      // A closed ward keeps its patients, but takes nobody new.
      if (!w!.open && (target.status !== "admitted" || target.ward !== ward))
        fail(409, `The ${w!.name} isn't taking new patients.`)
      if (
        db.admissions.some(
          (a) =>
            a.id !== target.id &&
            a.patientId === target.patientId &&
            a.status === "admitted"
        )
      )
        fail(409, "This patient is already in a ward bed.")
      const moving = target.status === "admitted"
      // The bed left behind goes to cleaning.
      if (moving && target.bed !== undefined)
        db.bedStates[`${target.ward}:${target.bed}`] = {
          state: "cleaning",
          reason: "Patient moved to another bed",
          by: signedIn(db).name,
          at: new Date().toISOString(),
        }
      target.ward = ward
      target.bed = bed
      if (moving) return
      target.status = "admitted"
      target.admittedAt = new Date().toISOString()
      // The chart starts from the visit: its medicines and its vitals.
      const visit = target.encounterId
        ? db.encounters.find((e) => e.id === target.encounterId)
        : undefined
      const staff = signedIn(db)
      target.orders = (visit?.consultation?.prescriptions ?? [])
        .filter((m) => m.medicine.trim())
        .map((m) => ({
          id: newId(),
          medicine: m.medicine.trim(),
          dose: m.dose.trim(),
          often: m.often.trim(),
          times: timesFor(m.often),
          startedAt: target.admittedAt!,
          by:
            doctorName(visit?.doctorId)?.replace(/^.*Dr\. /, "") ?? staff.name,
        }))
      target.observations = visit?.vitals ? [visit.vitals] : []
      sendToPharmacy(
        db,
        {
          patientId: target.patientId,
          source: "ward",
          admissionId: target.id,
          doctorName: doctorName(visit?.doctorId) ?? staff.name,
        },
        target.orders.map((o, i) => ({
          medicineId: visit?.consultation?.prescriptions.filter((m) =>
            m.medicine.trim()
          )[i]?.medicineId,
          medicine: o.medicine,
          dose: o.dose,
          often: o.often,
          orderId: o.id,
        }))
      )
      target.doses = []
      target.notes = [
        {
          id: newId(),
          kind: "admission",
          text: target.reason,
          by: staff.name,
          role: staff.role,
          at: target.admittedAt,
        },
      ]
      if (input.doctorId) target.doctorId = Number(input.doctorId)
      if (input.expectedDays) {
        const days = Number(input.expectedDays)
        if (!Number.isInteger(days) || days < 1 || days > 365)
          fail(400, "Enter an expected stay between 1 and 365 days.")
        target.expectedDays = days
      }
      if (input.note !== undefined)
        target.note = String(input.note).trim() || undefined
    }
    if (!id && method === "POST") {
      const { patientId, ward, bed, reason } = input as {
        patientId: string
        ward: string
        bed: number
        reason?: string
      }
      findPatient(db, patientId)
      if (!reason?.trim()) fail(400, "Say why they need a bed.")
      const admission: Admission = {
        id: newId(),
        patientId,
        ward,
        status: "requested",
        reason: reason!.trim(),
        source: "Front desk",
        requestedAt: new Date().toISOString(),
        condition: "stable",
      }
      giveBed(admission, ward, Number(bed))
      db.admissions.push(admission)
      return done(admissionView(db, admission))
    }
    const admission =
      db.admissions.find((a) => a.id === id) ??
      fail(404, "This admission doesn't exist.")
    const expect = (status: Admission["status"]) => {
      if (admission.status !== status)
        fail(409, "This admission has changed. Refresh.")
    }
    if (!parts[2] && method === "GET") return stayView(db, admission)
    const staff = signedIn(db)
    switch (parts[2]) {
      case "notes": {
        expect("admitted")
        const text = String(input.text ?? "").trim()
        if (!text) fail(400, "Write the note first.")
        const kind = ["round", "nursing"].includes(input.kind)
          ? input.kind
          : staff.role === "doctor"
            ? "round"
            : "nursing"
        ;(admission.notes ??= []).push({
          id: newId(),
          kind,
          text,
          by: staff.name,
          role: staff.role,
          at: new Date().toISOString(),
        })
        return done(stayView(db, admission))
      }
      case "vitals": {
        expect("admitted")
        const values = cleanVitals(input)
        if (!Object.keys(values).some((k) => k !== "note"))
          fail(400, "Enter at least one reading.")
        ;(admission.observations ??= []).push({
          takenAt: new Date().toISOString(),
          takenBy: staff.name,
          ...values,
        })
        return done(stayView(db, admission))
      }
      case "doses": {
        expect("admitted")
        const order =
          admission.orders?.find(
            (o) => o.id === input.orderId && !o.stoppedAt
          ) ?? fail(404, "This medicine is no longer on the chart.")
        const time = String(input.time ?? "")
        if (order!.times.length && !order!.times.includes(time))
          fail(400, "Pick a dose time.")
        const status = input.status === "missed" ? "missed" : "given"
        const reason = String(input.reason ?? "").trim()
        if (status === "missed" && !reason)
          fail(400, "Say why the dose was not given.")
        const day = kigaliDay(new Date().toISOString())
        const at = new Date().toISOString()
        // A when-needed dose is logged at the time it is given.
        const slot = order!.times.length ? time : kigaliTime(at)
        admission.doses = (admission.doses ?? []).filter(
          (d) =>
            !(
              order!.times.length &&
              d.orderId === order!.id &&
              d.day === day &&
              d.time === slot
            )
        )
        admission.doses.push({
          orderId: order!.id,
          day,
          time: slot,
          status,
          reason: reason || undefined,
          by: staff.name,
          at,
        })
        return done(stayView(db, admission))
      }
      case "orders": {
        expect("admitted")
        if (!["administrator", "doctor"].includes(staff.role))
          fail(403, "Only a doctor can change the medicines.")
        if (parts[3]) {
          const order =
            admission.orders?.find((o) => o.id === parts[3]) ??
            fail(404, "This medicine is no longer on the chart.")
          order!.stoppedAt = new Date().toISOString()
          // Not prepared yet: the pharmacy no longer needs to send it.
          for (const rx of db.rxs)
            if (rx.admissionId === admission.id && rx.status === "waiting") {
              rx.lines = rx.lines.filter((l) => l.orderId !== order!.id)
              if (!rx.lines.length) rx.status = "cancelled"
            }
          return done(stayView(db, admission))
        }
        const medicine = String(input.medicine ?? "").trim()
        if (!medicine) fail(400, "Name the medicine.")
        const often = String(input.often ?? "").trim()
        const added: Order = {
          id: newId(),
          medicine,
          dose: String(input.dose ?? "").trim(),
          often,
          times: timesFor(often),
          startedAt: new Date().toISOString(),
          by: staff.name,
        }
        ;(admission.orders ??= []).push(added)
        sendToPharmacy(
          db,
          {
            patientId: admission.patientId,
            source: "ward",
            admissionId: admission.id,
            doctorName: doctorName(staff.doctorId) ?? `Dr. ${staff.name}`,
          },
          [{ ...added, medicineId: input.medicineId, orderId: added.id }]
        )
        return done(stayView(db, admission))
      }
      case "move":
        expect("admitted")
        if (
          input.ward === admission.ward &&
          Number(input.bed) === admission.bed
        )
          fail(400, "Pick a different bed.")
        giveBed(admission, String(input.ward), Number(input.bed))
        return done(stayView(db, admission))
      case "admit":
        expect("requested")
        giveBed(admission, String(input.ward), Number(input.bed))
        return done(admissionView(db, admission))
      case "condition":
        expect("admitted")
        if (!["stable", "watch", "ready"].includes(input.condition))
          fail(400, "Unknown condition.")
        admission.condition = input.condition
        return done(undefined)
      case "discharge":
        expect("admitted")
        if (!String(input.summary ?? "").trim())
          fail(400, "Write a short discharge summary.")
        if (input.followUpDays) {
          const doctor = doctors(db).find((d) => d.id === admission.doctorId)
          const department = doctor?.schedule?.departments[0]
          if (!doctor || !department)
            fail(400, "Pick the doctor in charge before booking a follow-up.")
          const days = Math.max(
            1,
            Math.min(90, Number(input.followUpDays) || 7)
          )
          const startsAt = firstFreeSlot(
            db,
            {
              department: department!,
              doctorId: doctor!.id,
              patientId: admission.patientId,
            },
            days
          )
          if (!startsAt)
            fail(
              409,
              "No free time with this doctor in the month after that day."
            )
          db.appointments.push({
            id: newId(),
            patientId: admission.patientId,
            department: department!,
            doctorId: doctor!.id,
            reason: "Follow-up after discharge",
            startsAt: startsAt!,
            status: "scheduled",
          })
          admission.followUpAt = startsAt
        }
        admission.status = "discharged"
        admission.dischargedAt = new Date().toISOString()
        if (admission.bed !== undefined)
          db.bedStates[`${admission.ward}:${admission.bed}`] = {
            state: "cleaning",
            reason: "Patient went home",
            by: staff.name,
            at: admission.dischargedAt,
          }
        admission.dischargeSummary = String(input.summary).trim()
        admission.homeMedicines =
          (input.homeMeds ?? [])
            .map((m: { medicine: string }) => m.medicine.trim())
            .filter(Boolean)
            .join(", ") ||
          String(input.homeMedicines ?? "").trim() ||
          undefined
        // The ward supply is no longer needed once the patient has left.
        for (const rx of db.rxs)
          if (
            rx.admissionId === admission.id &&
            rx.source === "ward" &&
            rx.status === "waiting"
          )
            rx.status = "cancelled"
        sendToPharmacy(
          db,
          {
            patientId: admission.patientId,
            source: "discharge",
            admissionId: admission.id,
            doctorName:
              doctorName(admission.doctorId) ??
              doctorName(staff.doctorId) ??
              staff.name,
          },
          input.homeMeds ?? []
        )
        return done({ followUpAt: admission.followUpAt })
      case "cancel":
        expect("requested")
        admission.status = "cancelled"
        return done(undefined)
    }
  }

  // Pharmacy: the list, stock, deliveries and ward supplies
  if (route === "medicines" && method === "GET") {
    signedIn(db, ["administrator", "doctor", "nurse", "pharmacist"])
    return db.medicines
      .map((m) => medicineView(db, m))
      .sort((a, b) => a.name.localeCompare(b.name))
  }
  if (route === "medicines" && method === "POST") {
    signedIn(db, PHARMACY)
    const nameText = String(input.name ?? "").trim()
    if (!nameText) fail(400, "Give the medicine's name and strength.")
    if (
      db.medicines.some((m) => m.name.toLowerCase() === nameText.toLowerCase())
    )
      fail(409, `${nameText} is already on the list.`)
    const min = Number(input.min)
    if (!Number.isInteger(min) || min < 0)
      fail(400, "The minimum is a whole number.")
    const perDose = Number(input.perDose ?? 0)
    if (!Number.isInteger(perDose) || perDose < 0)
      fail(400, "Units a dose is a whole number.")
    const medicine: Medicine = {
      id: newId(),
      name: nameText,
      form: input.form,
      perDose,
      dose: String(input.dose ?? "").trim(),
      min,
      group: input.group ?? "other",
    }
    db.medicines.push(medicine)
    return done(medicineView(db, medicine))
  }
  if (parts[0] === "medicines" && parts[1]) {
    const staff = signedIn(db, PHARMACY)
    const m =
      db.medicines.find((x) => x.id === parts[1]) ??
      fail(404, "This medicine isn't on the list.")
    if (!parts[2] && method === "GET")
      return {
        ...medicineView(db, m!),
        batches: batchesOf(db, m!.id),
        movements: db.movements
          .filter((x) => x.itemId === m!.id)
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, 12),
      }
    if (!parts[2] && method === "PATCH") {
      const min = Number(input.min)
      if (!Number.isInteger(min) || min < 0)
        fail(400, "The minimum is a whole number.")
      m!.min = min
      return done(medicineView(db, m!))
    }
    if (parts[2] === "adjust") {
      const batch =
        db.batches.find(
          (b) => b.id === input.batchId && b.medicineId === m!.id
        ) ?? fail(400, "Pick the batch.")
      const counted = Number(input.counted)
      if (input.counted === "" || !Number.isInteger(counted) || counted < 0)
        fail(400, "Enter how many there are.")
      if (!["count", "damaged", "expired", "returned"].includes(input.reason))
        fail(400, "Pick a reason.")
      const change = counted - batch!.left
      if (change === 0) fail(400, "That is what the system shows already.")
      batch!.left = counted
      db.movements.push({
        id: newId(),
        itemId: m!.id,
        change,
        kind: input.reason,
        text: String(input.note ?? "").trim(),
        batchNo: batch!.batchNo,
        by: staff!.name,
        at: new Date().toISOString(),
      })
      return done(medicineView(db, m!))
    }
  }
  if (route === "deliveries" && method === "GET") {
    const store = params.get("store")
    if (params.get("kind") === "supply") managerOf(db, store)
    else signedIn(db, PHARMACY)
    return [...db.deliveries]
      .filter((d) => !params.get("kind") || d.kind === params.get("kind"))
      .filter((d) => !store || d.store === store)
      .sort((a, b) => b.at.localeCompare(a.at))
  }
  if (route === "deliveries" && method === "POST") {
    const kind = input.kind === "supply" ? "supply" : "medicine"
    const store = kind === "supply" ? input.store : undefined
    const staff =
      kind === "supply" ? managerOf(db, store) : signedIn(db, PHARMACY)
    if (!SUPPLIERS.includes(input.supplier)) fail(400, "Pick the supplier.")
    const note = String(input.note ?? "").trim()
    if (!note) fail(400, "Enter the delivery note number.")
    const lines = (input.lines ?? []) as {
      itemId: string
      batchNo?: string
      expiry?: string
      qty: number | string
    }[]
    if (!lines.length) fail(400, "Add at least one line.")
    lines.forEach((l, i) => {
      const row = `Line ${i + 1}`
      const item =
        kind === "medicine"
          ? db.medicines.find((m) => m.id === l.itemId)
          : db.supplies.find((x) => x.id === l.itemId && x.store === store)
      if (!item) fail(400, `${row}: pick what came.`)
      const qty = Number(l.qty)
      if (!Number.isInteger(qty) || qty < 1)
        fail(400, `${row}: enter how many came.`)
      if (kind === "medicine") {
        if (!String(l.batchNo ?? "").trim())
          fail(400, `${row}: enter the batch number.`)
        if (!/^\d{4}-\d{2}$/.test(String(l.expiry ?? "")))
          fail(400, `${row}: enter the expiry month.`)
        if (daysToExpiry(l.expiry!) < 0)
          fail(400, `${row}: this batch has already expired.`)
      }
    })
    const at = input.date
      ? `${input.date}T${new Date().toISOString().slice(11)}`
      : new Date().toISOString()
    const supplierName = {
      kemsa: "KEMSA",
      army: "Army medical stores",
      other: "Other supplier",
    }[input.supplier as string]
    for (const l of lines) {
      const qty = Number(l.qty)
      if (kind === "medicine") {
        const batchNo = l.batchNo!.trim().toUpperCase()
        const same = db.batches.find(
          (b) => b.medicineId === l.itemId && b.batchNo === batchNo
        )
        if (same) same.left += qty
        else
          db.batches.push({
            id: newId(),
            medicineId: l.itemId,
            batchNo,
            expiry: l.expiry!,
            left: qty,
            receivedAt: at,
          })
        db.movements.push({
          id: newId(),
          itemId: l.itemId,
          change: qty,
          kind: "delivery",
          text: `${supplierName} · ${note}`,
          batchNo,
          by: staff!.name,
          at,
        })
      } else {
        db.supplies.find((x) => x.id === l.itemId)!.onHand += qty
        db.movements.push({
          id: newId(),
          itemId: l.itemId,
          change: qty,
          kind: "delivery",
          text: `${supplierName} · ${note}`,
          by: staff!.name,
          at,
        })
      }
    }
    db.deliveries.push({
      id: newId(),
      kind,
      store,
      supplier: input.supplier,
      note,
      lines: lines.length,
      at,
      by: staff!.name,
    })
    return done({
      lines: lines.length,
      units: lines.reduce((n, l) => n + Number(l.qty), 0),
    })
  }

  if (route === "prescriptions" && method === "GET") {
    signedIn(db, PHARMACY)
    const today = kigaliDay(new Date().toISOString())
    return db.rxs
      .filter(
        (rx) =>
          rx.status === "waiting" ||
          rx.status === "ready" ||
          (rx.status === "given" && kigaliDay(rx.givenAt!) === today)
      )
      .map((rx) => rxView(db, rx))
  }
  if (parts[0] === "prescriptions" && parts[1]) {
    const rx =
      db.rxs.find((x) => x.id === parts[1]) ??
      fail(404, "This prescription doesn't exist.")
    if (!parts[2] && method === "GET") {
      signedIn(db, PHARMACY)
      return rxView(db, rx!, true)
    }
    // The doctor changes it while the pharmacy has not started on it.
    if (!parts[2] && method === "PATCH") {
      signedIn(db, ["administrator", "doctor"])
      if (rx!.status !== "waiting")
        fail(409, "The pharmacy has prepared it already; it can't be changed.")
      if (input.remove)
        rx!.lines = rx!.lines.filter((l) => l.id !== input.remove)
      if (input.add) {
        if (!String(input.add.medicine ?? "").trim())
          fail(400, "Name the medicine.")
        rx!.lines.push(rxLine(db, input.add, rx!.source))
      }
      if (!rx!.lines.length) rx!.status = "cancelled"
      // The visit keeps the same list as the pharmacy.
      const visit = rx!.encounterId
        ? db.encounters.find((e) => e.id === rx!.encounterId)
        : undefined
      if (visit?.consultation)
        visit.consultation.prescriptions = rx!.lines.map((l) => ({
          medicineId: l.medicineId,
          medicine: l.medicine,
          dose: l.dose,
          often: l.often,
          days: l.days,
        }))
      return done(rxView(db, rx!))
    }
    const staff = signedIn(db, PHARMACY)
    const now = new Date().toISOString()
    if (parts[2] === "ready") {
      if (rx!.status !== "waiting")
        fail(409, "This prescription has changed. Refresh.")
      const choices = (input.lines ?? []) as {
        id: string
        outcome: RxLine["outcome"]
        given?: number | string
        batchId?: string
        swapTo?: string
      }[]
      const planned = rx!.lines.map((l) => {
        const c = choices.find((x) => x.id === l.id)
        if (!c?.outcome || !["give", "part", "out", "swap"].includes(c.outcome))
          fail(400, `Choose what to do with ${l.medicine}.`)
        if (c!.outcome === "out") return { line: l, c: c! }
        const medicineId = c!.outcome === "swap" ? c!.swapTo : l.medicineId
        const target = db.medicines.find((m) => m.id === medicineId)
        if (!target) fail(400, `Pick what to give instead of ${l.medicine}.`)
        const given = Number(c!.given)
        if (!Number.isInteger(given) || given < 1)
          fail(400, `Enter how many ${l.medicine} to give.`)
        if (c!.outcome === "part" && given >= l.qty)
          fail(400, `For part of ${l.medicine}, give fewer than ${l.qty}.`)
        const batch = db.batches.find(
          (b) => b.id === c!.batchId && b.medicineId === medicineId
        )
        if (!batch) fail(400, `Pick the batch of ${target!.name}.`)
        if (batch!.left < given)
          fail(
            409,
            `Only ${batch!.left} left in batch ${batch!.batchNo} of ${target!.name}.`
          )
        return { line: l, c: c!, batch: batch!, given }
      })
      for (const { line, c, batch, given } of planned) {
        line.outcome = c.outcome
        line.swapTo = c.outcome === "swap" ? c.swapTo : undefined
        line.given = given
        line.batchId = batch?.id
        line.batchNo = batch?.batchNo
        if (batch && given) {
          batch.left -= given
          db.movements.push({
            id: newId(),
            itemId: batch.medicineId,
            change: -given,
            kind: rx!.source === "ward" ? "ward" : "given",
            text: rxPlace(db, rx!),
            batchNo: batch.batchNo,
            by: staff!.name,
            at: now,
          })
        }
      }
      rx!.status = "ready"
      rx!.readyAt = now
      rx!.readyBy = staff!.name
      return done(rxView(db, rx!, true))
    }
    if (parts[2] === "give") {
      if (rx!.status !== "ready")
        fail(409, "This prescription has changed. Refresh.")
      if (rx!.source !== "ward") {
        if (!input.explained)
          fail(400, "Tick that you explained how to take it.")
        const outside = rx!.lines.some(
          (l) => l.outcome === "out" || l.outcome === "part"
        )
        if (outside && !input.toldOutside)
          fail(400, "Tick that you told them what to buy outside.")
      }
      rx!.status = "given"
      rx!.givenAt = now
      rx!.givenBy = staff!.name
      return done(rxView(db, rx!, true))
    }
    if (parts[2] === "put-back") {
      if (rx!.status !== "ready")
        fail(409, "This prescription has changed. Refresh.")
      for (const l of rx!.lines) {
        const batch = db.batches.find((b) => b.id === l.batchId)
        if (batch && l.given) {
          batch.left += l.given
          db.movements.push({
            id: newId(),
            itemId: batch.medicineId,
            change: l.given,
            kind: "putBack",
            text: `${rxPlace(db, rx!)} · not collected`,
            batchNo: batch.batchNo,
            by: staff!.name,
            at: now,
          })
        }
      }
      rx!.status = "returned"
      rx!.returnedAt = now
      return done(rxView(db, rx!, true))
    }
  }

  // Stores: supplies that aren't medicines, each store run by its manager
  if (route === "supplies" && method === "GET") {
    // Everyone signed in may see what the stores hold, to ask for it.
    signedIn(db)
    const store = params.get("store")
    return db.supplies
      .filter((x) => !store || x.store === store)
      .map((x) => supplyView(db, x))
      .sort((a, b) => a.name.localeCompare(b.name))
  }
  if (route === "supplies" && method === "POST") {
    const store = input.store
    managerOf(db, store)
    const nameText = String(input.name ?? "").trim()
    if (!nameText) fail(400, "Name the item.")
    if (
      db.supplies.some((x) => x.name.toLowerCase() === nameText.toLowerCase())
    )
      fail(409, `${nameText} is already on the list.`)
    const min = Number(input.min)
    if (!Number.isInteger(min) || min < 0)
      fail(400, "The minimum is a whole number.")
    const item = {
      id: newId(),
      name: nameText,
      unit: input.unit ?? "piece",
      min,
      store,
      onHand: 0,
    }
    db.supplies.push(item)
    return done(supplyView(db, item))
  }
  if (parts[0] === "supplies" && parts[2] === "adjust") {
    const item =
      db.supplies.find((x) => x.id === parts[1]) ??
      fail(404, "This item isn't on the list.")
    const staff = managerOf(db, item!.store)
    const counted = Number(input.counted)
    if (input.counted === "" || !Number.isInteger(counted) || counted < 0)
      fail(400, "Enter how many there are.")
    if (!["count", "damaged", "expired", "returned"].includes(input.reason))
      fail(400, "Pick a reason.")
    const change = counted - item!.onHand
    if (change === 0) fail(400, "That is what the system shows already.")
    item!.onHand = counted
    db.movements.push({
      id: newId(),
      itemId: item!.id,
      change,
      kind: input.reason,
      text: String(input.note ?? "").trim(),
      by: staff!.name,
      at: new Date().toISOString(),
    })
    return done(supplyView(db, item!))
  }
  if (route === "stores" && method === "GET") {
    // The stores this person runs, with what needs them today.
    const staff = signedIn(db, ["administrator", "storekeeper"])
    return storesOf(staff).map((store) => {
      const items = db.supplies
        .filter((x) => x.store === store)
        .map((x) => supplyView(db, x))
      const waiting = db.supplyRequests.filter(
        (r) => r.store === store && r.status === "waiting"
      )
      return {
        id: store,
        items: items.length,
        low: items.filter((x) => x.status === "low").length,
        out: items.filter((x) => x.status === "out").length,
        waiting: waiting.length,
        oldest: waiting.map((r) => r.at).sort()[0],
      }
    })
  }
  if (route === "supply-requests" && method === "GET") {
    const fromWhere = (r: SupplyRequest) => ({
      wardName: r.ward
        ? (db.wards.find((w) => w.id === r.ward)?.name ?? r.ward)
        : undefined,
    })
    // ?mine=1: what the signed-in person sent, this week, newest first.
    if (params.get("mine")) {
      const me = signedIn(db)
      const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString()
      return db.supplyRequests
        .filter((r) => r.byId === me!.id && r.at >= weekAgo)
        .sort((a, b) => b.at.localeCompare(a.at))
        .map((r) => ({
          ...r,
          ...fromWhere(r),
          items: r.items.map((i) => {
            const item = db.supplies.find((x) => x.id === i.supplyId)
            return { ...i, name: item?.name ?? i.supplyId, unit: item?.unit }
          }),
        }))
    }
    const store = params.get("store")
    const staff = signedIn(db, ["administrator", "storekeeper"])
    const mine = storesOf(staff)
    if (store && !mine.includes(store as StoreId))
      fail(403, "Only this store's manager sees its requests.")
    const today = kigaliDay(new Date().toISOString())
    return db.supplyRequests
      .filter((r) => (store ? r.store === store : mine.includes(r.store)))
      .filter(
        (r) => r.status === "waiting" || kigaliDay(r.doneAt ?? r.at) === today
      )
      .sort((a, b) => a.at.localeCompare(b.at))
      .map((r) => ({
        ...r,
        ...fromWhere(r),
        items: r.items.map((i) => {
          const item = db.supplies.find((x) => x.id === i.supplyId)
          return {
            ...i,
            name: item?.name ?? i.supplyId,
            unit: item?.unit,
            onHand: item?.onHand ?? 0,
          }
        }),
      }))
  }
  if (route === "supply-requests" && method === "POST") {
    const staff = signedIn(db)
    if (!isStore(input.store)) fail(400, "Choose the store.")
    const ward = db.wards.some((w) => w.id === input.ward) ? input.ward : ""
    const department = isDepartment(input.department)
      ? input.department
      : undefined
    if (!ward === !department)
      fail(400, "Choose the ward or department the request is for.")
    const items = (
      (input.items ?? []) as { supplyId: string; asked: number | string }[]
    )
      .map((i) => ({ supplyId: i.supplyId, asked: Number(i.asked) }))
      .filter((i) => i.asked > 0)
    if (!items.length) fail(400, "Ask for at least one item.")
    for (const i of items) {
      if (
        !db.supplies.some((x) => x.id === i.supplyId && x.store === input.store)
      )
        fail(400, "Pick an item from this store's list.")
      if (!Number.isInteger(i.asked)) fail(400, "Amounts are whole numbers.")
    }
    const r: SupplyRequest = {
      id: newId(),
      store: input.store,
      ward,
      department,
      by: staff!.name,
      byId: staff!.id,
      at: new Date().toISOString(),
      items,
      status: "waiting",
    }
    db.supplyRequests.push(r)
    return done(r)
  }
  if (parts[0] === "supply-requests" && parts[1]) {
    const r =
      db.supplyRequests.find((x) => x.id === parts[1]) ??
      fail(404, "This request doesn't exist.")
    const staff = managerOf(db, r!.store)
    if (r!.status !== "waiting") fail(409, "This request has changed. Refresh.")
    const now = new Date().toISOString()
    if (parts[2] === "issue") {
      const given = (input.items ?? []) as {
        supplyId: string
        given: number | string
      }[]
      const plan = r!.items.map((i) => {
        const g = Number(
          given.find((x) => x.supplyId === i.supplyId)?.given ?? 0
        )
        const item = db.supplies.find((x) => x.id === i.supplyId)!
        if (!Number.isInteger(g) || g < 0)
          fail(400, `Enter how many ${item.name} to give.`)
        if (g > item.onHand)
          fail(409, `Only ${item.onHand} ${item.name} in the store.`)
        return { i, item, g }
      })
      if (!plan.some((x) => x.g > 0))
        fail(400, "Give at least one item, or decline the request.")
      const wardName = r!.department
        ? DEPARTMENT_NAME[r!.department]
        : (db.wards.find((w) => w.id === r!.ward)?.name ?? r!.ward)
      for (const { i, item, g } of plan) {
        i.given = g
        if (!g) continue
        item.onHand -= g
        db.movements.push({
          id: newId(),
          itemId: item.id,
          change: -g,
          kind: "issued",
          text: wardName,
          by: staff!.name,
          at: now,
        })
      }
      r!.status = "issued"
      r!.doneAt = now
      r!.doneBy = staff!.name
      return done(r)
    }
    if (parts[2] === "decline") {
      const reason = String(input.reason ?? "").trim()
      if (!reason) fail(400, "Enter the reason for declining.")
      r!.status = "declined"
      r!.reason = reason
      r!.doneAt = now
      r!.doneBy = staff!.name
      return done(r)
    }
  }

  // Equipment: tracked one by one, each group run by its manager
  if (route === "equipment-groups" && method === "GET") {
    const staff = signedIn(db, ["administrator", "storekeeper"])
    return equipmentOf(staff).map((group) => {
      const items = db.equipment.filter((e) => e.group === group)
      return {
        id: group,
        total: items.length,
        working: items.filter((e) => e.condition === "working").length,
        repair: items.filter((e) => e.condition === "repair").length,
        out: items.filter((e) => e.condition === "out").length,
      }
    })
  }
  if (route === "equipment" && method === "GET") {
    const group = params.get("group")
    equipmentManager(db, group)
    return db.equipment
      .filter((e) => e.group === group)
      .sort((a, b) => a.code.localeCompare(b.code))
  }
  if (route === "equipment" && method === "POST") {
    const staff = equipmentManager(db, input.group)
    const nameText = String(input.name ?? "").trim()
    if (!nameText) fail(400, "Name the equipment.")
    if (!PLACES.includes(input.place)) fail(400, "Pick where it is.")
    const now = new Date().toISOString()
    const item: Equipment = {
      id: newId(),
      code: nextEquipmentCode(db, input.group),
      group: input.group,
      name: nameText,
      serial: String(input.serial ?? "").trim() || undefined,
      place: input.place,
      condition: "working",
      changedAt: now,
      changedBy: staff!.name,
      addedAt: now,
    }
    db.equipment.push(item)
    return done(item)
  }
  if (parts[0] === "equipment" && parts[1] && method === "PATCH") {
    const item =
      db.equipment.find((e) => e.id === parts[1]) ??
      fail(404, "This equipment isn't on the list.")
    const staff = equipmentManager(db, item!.group)
    if (input.name !== undefined) {
      const nameText = String(input.name).trim()
      if (!nameText) fail(400, "Name the equipment.")
      item!.name = nameText
    }
    if (input.serial !== undefined)
      item!.serial = String(input.serial).trim() || undefined
    if (input.place !== undefined) {
      if (!PLACES.includes(input.place)) fail(400, "Pick where it is.")
      item!.place = input.place
    }
    if (input.condition !== undefined && input.condition !== item!.condition) {
      if (!CONDITIONS.includes(input.condition))
        fail(400, "Pick its condition.")
      item!.condition = input.condition
      item!.changedAt = new Date().toISOString()
      item!.changedBy = staff!.name
    }
    return done(item)
  }

  fail(404, `No mock for ${method} /api/${path}`)
}
