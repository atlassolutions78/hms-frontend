// What things cost, in CDF, before anyone changes a price in the Price
// list. Bills look prices up by key: "consult:General Medicine",
// "lab:fbc", "img:xr-chest", "med:amox", "svc:dressing". Ward nights are
// the ward's own price, set in Wards & beds.

import { DEPARTMENTS } from "@/pages/intake/departments"
import { IMAGING_EXAMS, LAB_TESTS } from "@/lib/tests"
import { MEDICINES } from "@/lib/medicines"

export const PRICE_GROUPS = [
  "consult",
  "lab",
  "img",
  "med",
  "ward",
  "svc",
] as const
export type PriceGroup = (typeof PRICE_GROUPS)[number]

/** When the sample prices were set. */
export const PRICES_SINCE = "2026-09-01T06:00:00.000Z"

const SPECIALIST = 14000
const CONSULT: Record<string, number> = {
  "General Consultation": 10000,
  "General Medicine": 10000,
  "Internal Medicine": 12000,
  Pediatrics: 10000,
  "Emergency Department": 12000,
  "Preventive Medicine": 6000,
  "Nutrition & Dietetics": 6000,
  "Physiotherapy & Rehabilitation": 8000,
}

const LAB: Record<string, number> = {
  fbc: 8000,
  "malaria-smear": 5000,
  "malaria-rdt": 4000,
  "sugar-random": 3000,
  "sugar-fasting": 3000,
  hba1c: 16000,
  kidney: 12000,
  liver: 14000,
  electrolytes: 12000,
  crp: 7000,
  troponin: 24000,
  "blood-group": 4000,
  urinalysis: 4000,
  pregnancy: 3000,
  stool: 4000,
  // Free: paid for by the national program.
  hiv: 0,
  "hepatitis-b": 8000,
  widal: 6000,
  "blood-culture": 20000,
}

const IMAGING: Record<string, number> = {
  "xr-spine": 30000,
  "us-abdomen": 30000,
  "us-pelvis": 30000,
  "us-pregnancy": 24000,
  "ct-head": 120000,
  "ct-chest": 140000,
  "ct-abdomen": 160000,
}

/** One tablet, capsule, vial, bag, bottle, inhaler, pen, sachet or tube. */
const MEDICINE: Record<string, number> = {
  amox: 200,
  "amox-syr": 3000,
  amcl: 600,
  cef: 3000,
  cipro: 300,
  metro: 100,
  artl: 300,
  artes: 5000,
  para: 100,
  ibu: 200,
  salb: 9000,
  pred: 100,
  metf: 120,
  "ins-glar": 18000,
  "ins-reg": 8000,
  amlo: 160,
  furo: 120,
  omep: 200,
  ors: 400,
  ringer: 2400,
  zinc: 100,
  ferr: 60,
  oxy: 1600,
}

/** Procedures and services the cashier adds by hand. */
export const SERVICES = [
  { id: "dressing", group: "procedure", price: 6000 },
  { id: "dressing-large", group: "procedure", price: 12000 },
  { id: "stitches-out", group: "procedure", price: 5000 },
  { id: "injection", group: "procedure", price: 2000 },
  { id: "certificate", group: "papers", price: 4000 },
  { id: "ambulance", group: "transport", price: 40000 },
] as const

/** Who pays a share of a bill. The rest is the patient part. */
export const INSURERS = [
  { id: "mmi", share: 85, needs: "serviceNumber" },
  { id: "mutuelle", share: 90, needs: "card" },
  { id: "privateIns", share: 85, needs: "card" },
  { id: "private", share: 0, needs: "" },
] as const
export type InsurerId = (typeof INSURERS)[number]["id"]

/** Discounts above this need a manager. */
export const DISCOUNT_LIMIT = 10000

/** The sample price for a key, before any change. */
export function basePrice(key: string) {
  const [group, id] = splitKey(key)
  if (group === "consult") return CONSULT[id] ?? SPECIALIST
  if (group === "lab") return LAB[id] ?? 6000
  if (group === "img") return IMAGING[id] ?? 24000
  if (group === "med") return MEDICINE[id] ?? 0
  if (group === "svc") return SERVICES.find((s) => s.id === id)?.price ?? 0
  return 0
}

export function splitKey(key: string): [string, string] {
  const at = key.indexOf(":")
  return [key.slice(0, at), key.slice(at + 1)]
}

/** Every key on the price list except ward nights, in order. */
export function priceKeys(medicineIds: string[] = MEDICINES.map((m) => m.id)) {
  return [
    ...DEPARTMENTS.map((d) => `consult:${d}`),
    ...LAB_TESTS.map((x) => `lab:${x.id}`),
    ...IMAGING_EXAMS.map((x) => `img:${x.id}`),
    ...medicineIds.map((id) => `med:${id}`),
    ...SERVICES.map((s) => `svc:${s.id}`),
  ]
}
