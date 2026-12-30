import { expect, it, vi } from "vitest"
import type { Patient } from "@/lib/hms-api"
import { mockApi } from "@/lib/mock-api"
import type { QueueEntry } from "../queue/queue"

const stub = () => {
  const storage = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  })
}
const post = (path: string, body = {}) => mockApi(path, "POST", body)
const admin = () =>
  post("session", { email: "admin@hms.test", password: "demo1234" })
const unknown = async () =>
  (await post("patients", {
    unidentified: true,
    gender: "Male",
    approximateAge: 40,
  })) as Patient
const toEmergency = async (patientId: string) =>
  (await post("queue", {
    patientId,
    department: "Emergency Department",
    urgentReason: "Test",
  })) as QueueEntry

it("records a death in the Emergency Department and blocks new visits", async () => {
  stub()
  try {
    await admin()
    const patient = await unknown()
    const ticket = await toEmergency(patient.id)
    await post(`queue/${ticket.id}/call`, { doctorId: 118 })
    await post(`queue/${ticket.id}/start`)
    const finish = (body: object) =>
      post(`visits/${ticket.id}/finish`, {
        diagnoses: [{ code: "R99", label: "Unknown cause" }],
        ...body,
      })
    await expect(finish({ outcome: "died" })).rejects.toThrow()
    await finish({ outcome: "died", deathCause: "Cardiac arrest" })
    const after = (await mockApi(`patients/${patient.id}`, "GET")) as Patient
    expect(after.diedAt).toBeTruthy()
    await expect(toEmergency(patient.id)).rejects.toThrow()
  } finally {
    vi.unstubAllGlobals()
  }
})

it("keeps theatre, transfer and death for Emergency visits only", async () => {
  stub()
  try {
    await admin()
    const patient = await unknown()
    const ticket = (await post("queue", {
      patientId: patient.id,
      department: "Triage",
    })) as QueueEntry
    await post(`queue/${ticket.id}/begin-triage`)
    await post(`queue/${ticket.id}/complete-triage`, {
      pulse: 80,
      complaint: "Demo",
      department: "Internal Medicine",
    })
    await post(`queue/${ticket.id}/call`, { doctorId: 118 })
    await post(`queue/${ticket.id}/start`)
    await expect(
      post(`visits/${ticket.id}/finish`, {
        diagnoses: [{ code: "R51", label: "Headache" }],
        outcome: "transfer",
        transferTo: "Hôpital du Cinquantenaire",
        transferReason: "Scanner",
      })
    ).rejects.toThrow()
  } finally {
    vi.unstubAllGlobals()
  }
})

it("merges an unidentified patient into an existing record", async () => {
  stub()
  try {
    await admin()
    const existing = ((await mockApi("patients", "GET")) as Patient[]).find(
      (p) => !p.unidentified
    )!
    const temp = await unknown()
    const ticket = await toEmergency(temp.id)
    // Only an unidentified record can be merged away.
    await expect(
      post(`patients/${existing.id}/merge`, { intoId: temp.id })
    ).rejects.toThrow()
    await post(`patients/${temp.id}/merge`, { intoId: existing.id })
    await expect(mockApi(`patients/${temp.id}`, "GET")).rejects.toThrow()
    const queue = (await mockApi("queue", "GET")) as QueueEntry[]
    expect(queue.find((e) => e.id === ticket.id)?.patientId).toBe(existing.id)
  } finally {
    vi.unstubAllGlobals()
  }
})
