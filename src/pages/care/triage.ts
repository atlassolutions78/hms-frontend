import { requiresTriage } from "@/pages/intake/departments"
import type { Vitals } from "./care"

export type Assessment = {
  triageStarted?: boolean
  triage?: {
    complaint: string
    readings: Vitals
    priority: "normal" | "urgent"
  }
}

export function needsTriage(
  entry: Assessment & { department: string; status: string }
) {
  return (
    entry.status === "waiting" &&
    requiresTriage(entry.department) &&
    !entry.triage
  )
}
