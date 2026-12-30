/** What a health-history line is about. */
export const HEALTH_KINDS = ["allergy", "condition", "operation"] as const
export type HealthKind = (typeof HEALTH_KINDS)[number]

/**
 * One line of a patient's health history, written in HMS. A soldier's lines
 * carry their service number so a later exchange with mms can match them.
 */
export type HealthItem = {
  id: string
  kind: HealthKind
  /** "Penicillin", "Hypertension", "Appendix removed". */
  name: string
  /** The reaction, the year it started, or the year of the operation. */
  note?: string
  by: string
  at: string
  /** Where the line was written; only "hms" for now. */
  source: "hms"
  serviceNumber?: string
}

/** Roles that may add or remove lines. Others only read. */
export const HEALTH_EDITORS = ["doctor", "nurse"] as const
