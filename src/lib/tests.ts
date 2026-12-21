/**
 * The tests a doctor can order: laboratory tests with the results the lab
 * enters, and imaging exams. Shared by the fake API and the screens, so
 * a value is flagged the same way while it is typed and once it is sent.
 *
 * Normal ranges are for adults. Hb has its own range for women.
 */

export type ResultField = {
  id: string
  /** Shown as the field's name when a test has more than one field. */
  label: string
  unit?: string
  /** A number checked against lo–hi. */
  lo?: number
  hi?: number
  /** Women's range, when it differs. */
  loWoman?: number
  hiWoman?: number
  /** Outside these the doctor is told at once. */
  criticalLo?: number
  criticalHi?: number
  /** A pick from a list instead of a number. */
  choices?: string[]
  /** Choices that are out of range. */
  abnormal?: string[]
  /** Choices that tell the doctor at once. */
  critical?: string[]
  /** Free text, such as the organism grown. */
  text?: boolean
  /** Asked only when another field has one of these values. */
  when?: { field: string; is: string[] }
}

export type LabTest = {
  id: string
  name: string
  group: "blood" | "urine" | "infection"
  sample: "blood" | "urine" | "stool"
  fields: ResultField[]
}

export type ImagingExam = {
  id: string
  name: string
  group: "xray" | "ultrasound" | "ct"
}

const POS_NEG = ["negative", "positive"]
const URINE_LEVELS = ["negative", "trace", "1+", "2+", "3+"]

export const LAB_TESTS: LabTest[] = [
  {
    id: "fbc",
    name: "Full blood count",
    group: "blood",
    sample: "blood",
    fields: [
      {
        id: "hb",
        label: "Haemoglobin",
        unit: "g/dL",
        lo: 13,
        hi: 17,
        loWoman: 12,
        hiWoman: 15,
        criticalLo: 7,
      },
      {
        id: "wbc",
        label: "White cells",
        unit: "×10⁹/L",
        lo: 4,
        hi: 11,
        criticalHi: 30,
      },
      {
        id: "plt",
        label: "Platelets",
        unit: "×10⁹/L",
        lo: 150,
        hi: 400,
        criticalLo: 100,
      },
      { id: "neu", label: "Neutrophils", unit: "%", lo: 40, hi: 75 },
      { id: "lym", label: "Lymphocytes", unit: "%", lo: 20, hi: 45 },
    ],
  },
  {
    id: "malaria-smear",
    name: "Malaria smear",
    group: "blood",
    sample: "blood",
    fields: [
      {
        id: "result",
        label: "Result",
        choices: POS_NEG,
        abnormal: ["positive"],
        critical: ["positive"],
      },
      {
        id: "species",
        label: "Species",
        choices: [
          "P. falciparum",
          "P. vivax",
          "P. malariae",
          "P. ovale",
          "Mixed",
        ],
        when: { field: "result", is: ["positive"] },
      },
      {
        id: "density",
        label: "Parasites per µL",
        unit: "/µL",
        lo: 0,
        hi: 0,
        when: { field: "result", is: ["positive"] },
      },
    ],
  },
  {
    id: "malaria-rdt",
    name: "Malaria rapid test",
    group: "blood",
    sample: "blood",
    fields: [
      {
        id: "result",
        label: "Result",
        choices: POS_NEG,
        abnormal: ["positive"],
        critical: ["positive"],
      },
    ],
  },
  {
    id: "sugar-random",
    name: "Blood sugar (random)",
    group: "blood",
    sample: "blood",
    fields: [
      {
        id: "value",
        label: "Blood sugar",
        unit: "mmol/L",
        lo: 3.9,
        hi: 7.8,
        criticalLo: 3,
        criticalHi: 20,
      },
    ],
  },
  {
    id: "sugar-fasting",
    name: "Blood sugar (fasting)",
    group: "blood",
    sample: "blood",
    fields: [
      {
        id: "value",
        label: "Blood sugar",
        unit: "mmol/L",
        lo: 3.9,
        hi: 5.6,
        criticalLo: 3,
        criticalHi: 20,
      },
    ],
  },
  {
    id: "hba1c",
    name: "HbA1c",
    group: "blood",
    sample: "blood",
    fields: [{ id: "value", label: "HbA1c", unit: "%", lo: 4, hi: 5.6 }],
  },
  {
    id: "kidney",
    name: "Kidney function",
    group: "blood",
    sample: "blood",
    fields: [
      { id: "urea", label: "Urea", unit: "mmol/L", lo: 2.5, hi: 7.8 },
      {
        id: "creatinine",
        label: "Creatinine",
        unit: "µmol/L",
        lo: 60,
        hi: 110,
        criticalHi: 400,
      },
    ],
  },
  {
    id: "liver",
    name: "Liver function",
    group: "blood",
    sample: "blood",
    fields: [
      { id: "alt", label: "ALT", unit: "U/L", lo: 7, hi: 56 },
      { id: "ast", label: "AST", unit: "U/L", lo: 10, hi: 40 },
      { id: "bilirubin", label: "Bilirubin", unit: "µmol/L", lo: 5, hi: 21 },
    ],
  },
  {
    id: "electrolytes",
    name: "Electrolytes",
    group: "blood",
    sample: "blood",
    fields: [
      {
        id: "sodium",
        label: "Sodium",
        unit: "mmol/L",
        lo: 135,
        hi: 145,
        criticalLo: 120,
        criticalHi: 160,
      },
      {
        id: "potassium",
        label: "Potassium",
        unit: "mmol/L",
        lo: 3.5,
        hi: 5.1,
        criticalLo: 3,
        criticalHi: 6,
      },
      { id: "chloride", label: "Chloride", unit: "mmol/L", lo: 98, hi: 107 },
    ],
  },
  {
    id: "crp",
    name: "CRP",
    group: "blood",
    sample: "blood",
    fields: [{ id: "value", label: "CRP", unit: "mg/L", lo: 0, hi: 5 }],
  },
  {
    id: "troponin",
    name: "Troponin",
    group: "blood",
    sample: "blood",
    fields: [
      {
        id: "value",
        label: "Troponin",
        unit: "ng/L",
        lo: 0,
        hi: 14,
        criticalHi: 14,
      },
    ],
  },
  {
    id: "blood-group",
    name: "Blood group",
    group: "blood",
    sample: "blood",
    fields: [
      {
        id: "group",
        label: "Blood group",
        choices: ["A+", "A−", "B+", "B−", "AB+", "AB−", "O+", "O−"],
      },
    ],
  },
  {
    id: "urinalysis",
    name: "Urinalysis",
    group: "urine",
    sample: "urine",
    fields: [
      {
        id: "protein",
        label: "Protein",
        choices: URINE_LEVELS,
        abnormal: URINE_LEVELS.slice(1),
      },
      {
        id: "glucose",
        label: "Glucose",
        choices: URINE_LEVELS,
        abnormal: URINE_LEVELS.slice(1),
      },
      {
        id: "blood",
        label: "Blood",
        choices: URINE_LEVELS,
        abnormal: URINE_LEVELS.slice(1),
      },
      {
        id: "leukocytes",
        label: "White cells",
        choices: URINE_LEVELS,
        abnormal: URINE_LEVELS.slice(1),
      },
    ],
  },
  {
    id: "pregnancy",
    name: "Pregnancy test",
    group: "urine",
    sample: "urine",
    fields: [{ id: "result", label: "Result", choices: POS_NEG }],
  },
  {
    id: "stool",
    name: "Stool exam",
    group: "urine",
    sample: "stool",
    fields: [
      {
        id: "result",
        label: "Result",
        choices: ["no parasites seen", "parasites seen"],
        abnormal: ["parasites seen"],
      },
      {
        id: "found",
        label: "What was seen",
        text: true,
        when: { field: "result", is: ["parasites seen"] },
      },
    ],
  },
  {
    id: "hiv",
    name: "HIV test",
    group: "infection",
    sample: "blood",
    fields: [
      {
        id: "result",
        label: "Result",
        choices: ["negative", "positive", "unclear"],
        abnormal: ["positive", "unclear"],
      },
    ],
  },
  {
    id: "hepatitis-b",
    name: "Hepatitis B",
    group: "infection",
    sample: "blood",
    fields: [
      {
        id: "result",
        label: "Result",
        choices: ["negative", "positive", "unclear"],
        abnormal: ["positive", "unclear"],
      },
    ],
  },
  {
    id: "widal",
    name: "Widal (typhoid)",
    group: "infection",
    sample: "blood",
    fields: [
      {
        id: "o",
        label: "O titre",
        choices: ["below 1:80", "1:80", "1:160", "1:320"],
        abnormal: ["1:160", "1:320"],
      },
      {
        id: "h",
        label: "H titre",
        choices: ["below 1:80", "1:80", "1:160", "1:320"],
        abnormal: ["1:160", "1:320"],
      },
    ],
  },
  {
    id: "blood-culture",
    name: "Blood culture",
    group: "infection",
    sample: "blood",
    fields: [
      {
        id: "result",
        label: "Result",
        choices: ["no growth", "growth"],
        abnormal: ["growth"],
        critical: ["growth"],
      },
      {
        id: "organism",
        label: "Organism",
        text: true,
        when: { field: "result", is: ["growth"] },
      },
    ],
  },
]

export const IMAGING_EXAMS: ImagingExam[] = [
  { id: "xr-chest", name: "Chest X-ray", group: "xray" },
  { id: "xr-abdomen", name: "Abdomen X-ray", group: "xray" },
  { id: "xr-hip", name: "Hip or pelvis X-ray", group: "xray" },
  { id: "xr-arm", name: "Arm or hand X-ray", group: "xray" },
  { id: "xr-leg", name: "Leg or foot X-ray", group: "xray" },
  { id: "xr-spine", name: "Spine X-ray", group: "xray" },
  { id: "us-abdomen", name: "Abdominal ultrasound", group: "ultrasound" },
  { id: "us-pelvis", name: "Pelvic ultrasound", group: "ultrasound" },
  { id: "us-pregnancy", name: "Pregnancy ultrasound", group: "ultrasound" },
  { id: "ct-head", name: "CT head", group: "ct" },
  { id: "ct-chest", name: "CT chest", group: "ct" },
  { id: "ct-abdomen", name: "CT abdomen", group: "ct" },
]

export const labTest = (id: string) => LAB_TESTS.find((t) => t.id === id)
export const imagingExam = (id: string) =>
  IMAGING_EXAMS.find((t) => t.id === id)

/** X-ray and CT use radiation: women who may be pregnant are asked first. */
export const usesRadiation = (id: string) =>
  ["xray", "ct"].includes(imagingExam(id)?.group ?? "")

export type Flag = "low" | "high" | "abnormal" | "normal" | undefined

/** Is this field asked, given the other answers? */
export function fieldShown(field: ResultField, values: Record<string, string>) {
  return !field.when || field.when.is.includes(values[field.when.field] ?? "")
}

/** The range shown next to a number, for this patient's sex. */
export function rangeOf(field: ResultField, woman: boolean) {
  const lo = woman ? (field.loWoman ?? field.lo) : field.lo
  const hi = woman ? (field.hiWoman ?? field.hi) : field.hi
  return { lo, hi }
}

/** How a value compares with the normal range. Empty: no flag. */
export function flagOf(
  field: ResultField,
  value: string | undefined,
  woman: boolean
): Flag {
  if (value === undefined || value.trim() === "") return undefined
  if (field.choices) {
    if (!field.abnormal) return undefined
    return field.abnormal.includes(value) ? "abnormal" : "normal"
  }
  if (field.text) return undefined
  const n = Number(value.replace(/,/g, ""))
  if (Number.isNaN(n)) return undefined
  const { lo, hi } = rangeOf(field, woman)
  // A parasite count is "abnormal" as soon as there is one.
  if (lo === 0 && hi === 0) return n > 0 ? "abnormal" : "normal"
  if (lo !== undefined && n < lo) return "low"
  if (hi !== undefined && n > hi) return "high"
  return "normal"
}

/** Values the doctor must hear about at once. */
export function isCritical(field: ResultField, value: string | undefined) {
  if (!value?.trim()) return false
  if (field.choices) return Boolean(field.critical?.includes(value))
  const n = Number(value.replace(/,/g, ""))
  if (Number.isNaN(n)) return false
  return (
    (field.criticalLo !== undefined && n < field.criticalLo) ||
    (field.criticalHi !== undefined && n > field.criticalHi)
  )
}

export type Results = Record<string, Record<string, string>>

/** Counts the values out of range across an order's tests. */
export function countAbnormal(
  testIds: string[],
  results: Results,
  woman: boolean
) {
  let count = 0
  let critical = false
  for (const id of testIds) {
    const test = labTest(id)
    const values = results[id] ?? {}
    for (const field of test?.fields ?? []) {
      if (!fieldShown(field, values)) continue
      // A detail of another answer (the parasite count of a positive
      // smear) is part of that answer, not one more abnormal result.
      const detail = Boolean(field.when)
      const flag = flagOf(field, values[field.id], woman)
      if (flag && flag !== "normal" && !detail) count++
      if (isCritical(field, values[field.id])) critical = true
    }
  }
  return { count, critical }
}

/** The fields still empty, so results can't be sent yet. */
export function missingFields(testIds: string[], results: Results) {
  const missing: string[] = []
  for (const id of testIds) {
    const test = labTest(id)
    const values = results[id] ?? {}
    for (const field of test?.fields ?? [])
      if (fieldShown(field, values) && !values[field.id]?.trim())
        missing.push(`${test!.name}: ${field.label}`)
  }
  return missing
}

/** The container a test's sample goes in. Tests that share one share a
 *  label. */
export type Tube = "purple" | "grey" | "gold" | "culture" | "urine" | "stool"

const TUBES: Record<string, Tube> = {
  fbc: "purple",
  "malaria-smear": "purple",
  "malaria-rdt": "purple",
  hba1c: "purple",
  "blood-group": "purple",
  "sugar-random": "grey",
  "sugar-fasting": "grey",
  "blood-culture": "culture",
}

export function tubeOf(id: string): Tube {
  const test = labTest(id)
  if (test?.sample === "urine") return "urine"
  if (test?.sample === "stool") return "stool"
  return TUBES[id] ?? "gold"
}

/** One label per tube: the tubes an order needs, with their tests. */
export function tubesFor(testIds: string[]) {
  const tubes = new Map<Tube, string[]>()
  for (const id of testIds)
    tubes.set(tubeOf(id), [...(tubes.get(tubeOf(id)) ?? []), id])
  return [...tubes.entries()].map(([tube, tests]) => ({ tube, tests }))
}

/* Code 39: each character is 5 bars and 4 spaces, 3 of them wide. Bars
 * repeat every ten characters; the wide space says which ten. */
const C39_BARS = [
  "00110",
  "10001",
  "01001",
  "11000",
  "00101",
  "10100",
  "01100",
  "00011",
  "10010",
  "01010",
]
/** Each row lists its characters in bar order: the character at place n
 *  has bars n. */
const C39_ROWS = ["0123456789", "JABCDEFGHI", "TKLMNOPQRS", "*UVWXYZ-. "]
const C39_SPACES = ["0100", "0010", "0001", "1000"]

/** The bars of a Code 39 barcode, as widths (narrow 1, wide 3), starting
 *  with a bar and alternating bar, space. */
export function code39(text: string) {
  const widths: number[] = []
  for (const ch of `*${text.toUpperCase()}*`) {
    const row = C39_ROWS.findIndex((r) => r.includes(ch))
    if (row < 0) continue
    const bars = C39_BARS[C39_ROWS[row].indexOf(ch)]
    const spaces = C39_SPACES[row]
    if (widths.length) widths.push(1)
    for (let i = 0; i < 5; i++) {
      widths.push(bars[i] === "1" ? 3 : 1)
      if (i < 4) widths.push(spaces[i] === "1" ? 3 : 1)
    }
  }
  return widths
}
