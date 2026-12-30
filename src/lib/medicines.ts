/**
 * The pharmacy's list: medicines and ward supplies, with the rules the
 * doctor's picker and the pharmacy share (how much to give, what the label
 * says). The fake API seeds its stock from here.
 */
import type { StoreId } from "./stores"

/** How a medicine is counted out. */
export const FORMS = [
  "tablet",
  "capsule",
  "syrup",
  "injection",
  "infusion",
  "inhaler",
  "pen",
  "sachet",
  "cream",
] as const
export type Form = (typeof FORMS)[number]

/** How a medicine is given, for grouping at the pharmacy. */
export const ROUTES = ["injectable", "oral", "cream", "other"] as const
export type Route = (typeof ROUTES)[number]

const ROUTE_OF: Record<Form, Route> = {
  injection: "injectable",
  infusion: "injectable",
  pen: "injectable",
  tablet: "oral",
  capsule: "oral",
  syrup: "oral",
  sachet: "oral",
  cream: "cream",
  inhaler: "other",
}

/** Injectable, per os (by mouth) or cream; "other" when the form is unknown. */
export const routeOf = (form?: Form): Route => (form ? ROUTE_OF[form] : "other")

/** Items in route order: injectable first, then per os, cream, other. */
export function byRoute<T>(items: T[], formOf: (item: T) => Form | undefined) {
  return ROUTES.map((route) => ({
    route,
    items: items.filter((item) => routeOf(formOf(item)) === route),
  })).filter((group) => group.items.length > 0)
}

/** Forms given whole: one bottle, one inhaler, one tube. */
export const PACK_FORMS: Form[] = ["syrup", "inhaler", "pen", "cream"]

/** Medicines that do the same job, for swapping one that is out. */
export const GROUPS = [
  "antibiotic",
  "antimalarial",
  "pain",
  "asthma",
  "diabetes",
  "heart",
  "stomach",
  "fluids",
  "vitamins",
  "other",
] as const
export type Group = (typeof GROUPS)[number]

export type Medicine = {
  id: string
  /** Name and strength: "Amoxicillin 500 mg". */
  name: string
  form: Form
  /** Units in one usual dose; 0 for forms given whole. */
  perDose: number
  /** The usual dose, filled in when the doctor picks it. */
  dose: string
  /** Below this, it shows as "Below minimum". */
  min: number
  group: Group
}

export const MEDICINES: Medicine[] = [
  {
    id: "amox",
    name: "Amoxicillin 500 mg",
    form: "capsule",
    perDose: 1,
    dose: "500 mg",
    min: 200,
    group: "antibiotic",
  },
  {
    id: "amox-syr",
    name: "Amoxicillin 250 mg/5 ml",
    form: "syrup",
    perDose: 0,
    dose: "5 ml",
    min: 10,
    group: "antibiotic",
  },
  {
    id: "amcl",
    name: "Co-amoxiclav 625 mg",
    form: "tablet",
    perDose: 1,
    dose: "625 mg",
    min: 100,
    group: "antibiotic",
  },
  {
    id: "cef",
    name: "Ceftriaxone 1 g",
    form: "injection",
    perDose: 1,
    dose: "1 g IV",
    min: 60,
    group: "antibiotic",
  },
  {
    id: "cipro",
    name: "Ciprofloxacin 500 mg",
    form: "tablet",
    perDose: 1,
    dose: "500 mg",
    min: 100,
    group: "antibiotic",
  },
  {
    id: "metro",
    name: "Metronidazole 400 mg",
    form: "tablet",
    perDose: 1,
    dose: "400 mg",
    min: 100,
    group: "antibiotic",
  },
  {
    id: "artl",
    name: "Artemether-lumefantrine 20/120 mg",
    form: "tablet",
    perDose: 4,
    dose: "4 tablets",
    min: 240,
    group: "antimalarial",
  },
  {
    id: "artes",
    name: "Artesunate 60 mg",
    form: "injection",
    perDose: 3,
    dose: "170 mg IV",
    min: 30,
    group: "antimalarial",
  },
  {
    id: "para",
    name: "Paracetamol 500 mg",
    form: "tablet",
    perDose: 2,
    dose: "1 g",
    min: 1000,
    group: "pain",
  },
  {
    id: "ibu",
    name: "Ibuprofen 400 mg",
    form: "tablet",
    perDose: 1,
    dose: "400 mg",
    min: 200,
    group: "pain",
  },
  {
    id: "salb",
    name: "Salbutamol inhaler",
    form: "inhaler",
    perDose: 0,
    dose: "2 puffs",
    min: 20,
    group: "asthma",
  },
  {
    id: "pred",
    name: "Prednisolone 5 mg",
    form: "tablet",
    perDose: 8,
    dose: "40 mg",
    min: 200,
    group: "asthma",
  },
  {
    id: "metf",
    name: "Metformin 500 mg",
    form: "tablet",
    perDose: 1,
    dose: "500 mg",
    min: 180,
    group: "diabetes",
  },
  {
    id: "ins-glar",
    name: "Insulin glargine 100 units/ml",
    form: "pen",
    perDose: 0,
    dose: "10 units",
    min: 10,
    group: "diabetes",
  },
  {
    id: "ins-reg",
    name: "Insulin regular 100 units/ml",
    form: "injection",
    perDose: 1,
    dose: "8 units",
    min: 10,
    group: "diabetes",
  },
  {
    id: "amlo",
    name: "Amlodipine 5 mg",
    form: "tablet",
    perDose: 1,
    dose: "5 mg",
    min: 150,
    group: "heart",
  },
  {
    id: "furo",
    name: "Furosemide 40 mg",
    form: "tablet",
    perDose: 1,
    dose: "40 mg",
    min: 100,
    group: "heart",
  },
  {
    id: "omep",
    name: "Omeprazole 20 mg",
    form: "capsule",
    perDose: 1,
    dose: "20 mg",
    min: 200,
    group: "stomach",
  },
  {
    id: "ors",
    name: "ORS",
    form: "sachet",
    perDose: 1,
    dose: "200 ml",
    min: 100,
    group: "fluids",
  },
  {
    id: "ringer",
    name: "Ringer's lactate 1 L",
    form: "infusion",
    perDose: 1,
    dose: "1 L IV",
    min: 40,
    group: "fluids",
  },
  {
    id: "zinc",
    name: "Zinc 20 mg",
    form: "tablet",
    perDose: 1,
    dose: "20 mg",
    min: 100,
    group: "vitamins",
  },
  {
    id: "ferr",
    name: "Ferrous sulfate 200 mg",
    form: "tablet",
    perDose: 1,
    dose: "200 mg",
    min: 300,
    group: "vitamins",
  },
  {
    id: "oxy",
    name: "Oxytocin 10 units",
    form: "injection",
    perDose: 1,
    dose: "10 units IM",
    min: 20,
    group: "other",
  },
]

/** How often, as the doctor picks it. Stored in English, shown translated. */
export const OFTEN = [
  "Once a day",
  "Twice a day",
  "3 times a day",
  "4 times a day",
  "Every 6 h",
  "Every 8 h",
  "Every 12 h",
  "When needed",
] as const

/** Doses in a day, read from the words. When needed counts as 3. */
export function timesPerDay(often: string) {
  const text = often.toLowerCase()
  if (/every\s*4/.test(text)) return 6
  if (/every\s*6|4 times|four times|qid/.test(text)) return 4
  if (/every\s*8|3 times|three times|tds|tid/.test(text)) return 3
  if (/every\s*12|2 times|twice|bd|bid/.test(text)) return 2
  if (/when|needed|prn/.test(text)) return 3
  return 1
}

/** How many to give: units a dose × doses a day × days, or one pack. */
export function quantityFor(
  medicine: Pick<Medicine, "form" | "perDose">,
  often: string,
  days: number
) {
  if (PACK_FORMS.includes(medicine.form) || !medicine.perDose) return 1
  return medicine.perDose * timesPerDay(often) * Math.max(1, days || 1)
}

/** The list entry a free-text name means, when it is on the list. */
export function matchMedicine(text: string, list: Medicine[] = MEDICINES) {
  const plain = (s: string) =>
    s.toLowerCase().replace(/[()]/g, " ").replace(/\s+/g, " ").trim()
  const want = plain(text)
  if (!want) return undefined
  const exact = list.find((m) => plain(m.name) === want)
  if (exact) return exact
  // "Paracetamol" or "Insulin (regular)": the name without its strength.
  return list.find((m) => {
    const base = plain(
      m.name.replace(/\s[\d/.,]+\s?(mg|g|ml|units|l)\b.*$/i, "")
    )
    return want.startsWith(base) || base.startsWith(want)
  })
}

/** Things that are not medicines, kept in the stores for the wards
 *  (see src/lib/stores.ts). */
export const SUPPLY_UNITS = [
  "piece",
  "box100",
  "pack100",
  "roll",
  "bottle",
  "pack",
  "ream",
  "box",
] as const
export type SupplyUnit = (typeof SUPPLY_UNITS)[number]

export type Supply = {
  id: string
  name: string
  unit: SupplyUnit
  min: number
  store: StoreId
}

const item = (
  store: StoreId,
  id: string,
  name: string,
  unit: SupplyUnit,
  min: number
): Supply => ({ id, name, unit, min, store })

export const SUPPLIES: Supply[] = [
  // Medical consumables
  item("consumables", "gloves-m", "Examination gloves, medium", "box100", 20),
  item("consumables", "syringe-5", "Syringe 5 ml", "piece", 800),
  item("consumables", "cannula-20", "IV cannula 20G", "piece", 100),
  item("consumables", "gauze", "Gauze swabs 10×10 cm", "pack100", 30),
  item("consumables", "giving-set", "Giving set (IV line)", "piece", 50),
  item("consumables", "catheter-16", "Urinary catheter 16Fr", "piece", 10),
  item("consumables", "tape", "Adhesive tape 2.5 cm", "roll", 40),
  // Hygiene and cleaning
  item("hygiene", "bleach", "Bleach 1 L", "bottle", 40),
  item("hygiene", "soap", "Liquid hand soap 5 L", "bottle", 12),
  item("hygiene", "floor-cleaner", "Floor cleaner 5 L", "bottle", 8),
  item("hygiene", "bin-bags", "Rubbish bags, large (50)", "pack", 20),
  item("hygiene", "mop", "Mop head", "piece", 10),
  item("hygiene", "broom", "Broom", "piece", 6),
  item("hygiene", "bucket", "Bucket 10 L", "piece", 6),
  // Office supplies
  item("office", "paper-a4", "Paper A4 (500 sheets)", "ream", 30),
  item("office", "pens", "Ballpoint pens, blue (50)", "box", 5),
  item("office", "register", "Register book, 200 pages", "piece", 10),
  item("office", "binder", "Lever arch file", "piece", 15),
  item("office", "toner", "Printer toner, black", "piece", 4),
  item("office", "forms", "Patient form pads (100)", "pack", 20),
]

export const SUPPLIERS = ["kemsa", "army", "other"] as const

/** The months left before a batch's expiry month ends. */
export function daysToExpiry(expiry: string, now = new Date()) {
  const [y, m] = expiry.split("-").map(Number)
  if (!y || !m) return Infinity
  const end = Date.UTC(y, m, 0, 23, 59)
  return Math.floor((end - now.getTime()) / 86_400_000)
}

/** "2027-03" → "Mar 2027". */
export function expiryLabel(expiry: string, language: string) {
  const [y, m] = expiry.split("-").map(Number)
  if (!y || !m) return expiry
  return new Intl.DateTimeFormat(language, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 15)))
}
