import type { Diagnosis } from "./care"

/** Common outpatient diagnoses with their ICD-10 codes, for the search.
 *  A starter list until the full ICD-10 catalogue is loaded; anything
 *  missing can still be typed in as free text. */
export const DIAGNOSES: Diagnosis[] = [
  { code: "A09", label: "Gastroenteritis (diarrhoea)" },
  { code: "A15.0", label: "Tuberculosis of lung" },
  { code: "B50.9", label: "Malaria, falciparum" },
  { code: "B54", label: "Malaria, unspecified" },
  { code: "B82.9", label: "Intestinal worms" },
  { code: "D64.9", label: "Anaemia" },
  { code: "E11.9", label: "Type 2 diabetes" },
  { code: "E86", label: "Dehydration" },
  { code: "F32.9", label: "Depression" },
  { code: "F41.1", label: "Anxiety" },
  { code: "F43.1", label: "Post-traumatic stress disorder" },
  { code: "G43.9", label: "Migraine" },
  { code: "G44.2", label: "Tension headache" },
  { code: "H10.9", label: "Conjunctivitis" },
  { code: "H66.9", label: "Middle ear infection (otitis media)" },
  { code: "I10", label: "Essential hypertension" },
  { code: "I20.9", label: "Angina" },
  { code: "I21.9", label: "Heart attack (myocardial infarction)" },
  { code: "J02.9", label: "Sore throat (pharyngitis)" },
  { code: "J03.9", label: "Tonsillitis" },
  { code: "J06.9", label: "Upper respiratory infection" },
  { code: "J11.1", label: "Influenza" },
  { code: "J18.9", label: "Pneumonia" },
  { code: "J20.9", label: "Acute bronchitis" },
  { code: "J45.9", label: "Asthma" },
  { code: "K21.9", label: "Acid reflux (GERD)" },
  { code: "K29.7", label: "Gastritis" },
  { code: "K35.8", label: "Acute appendicitis" },
  { code: "K59.0", label: "Constipation" },
  { code: "L02.9", label: "Abscess" },
  { code: "L08.9", label: "Skin infection" },
  { code: "L30.9", label: "Dermatitis (eczema)" },
  { code: "M25.56", label: "Knee pain" },
  { code: "M54.5", label: "Low back pain" },
  { code: "M79.1", label: "Muscle pain (myalgia)" },
  { code: "N39.0", label: "Urinary tract infection" },
  { code: "O80", label: "Normal delivery" },
  { code: "R05", label: "Cough" },
  { code: "R07.4", label: "Chest pain" },
  { code: "R10.4", label: "Abdominal pain" },
  { code: "R11", label: "Nausea and vomiting" },
  { code: "R50.9", label: "Fever" },
  { code: "R51", label: "Headache" },
  { code: "S06.0", label: "Concussion" },
  { code: "S52.5", label: "Fractured wrist" },
  { code: "S72.0", label: "Fractured hip" },
  { code: "S93.4", label: "Ankle sprain" },
  { code: "T14.1", label: "Open wound" },
  { code: "T78.4", label: "Allergic reaction" },
  { code: "Z00.0", label: "Routine medical check-up" },
]

/** Up to 8 matches for what was typed, by code or by words. */
export function searchDiagnoses(query: string, skip: Diagnosis[] = []) {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  return DIAGNOSES.filter(
    (d) =>
      !skip.some((s) => s.code === d.code) &&
      (d.code.toLowerCase().startsWith(needle) ||
        d.label.toLowerCase().includes(needle))
  ).slice(0, 8)
}
