import { expect, it, vi } from "vitest"
import { mockApi } from "@/lib/mock-api"
import type { QueueEntry } from "@/pages/queue/queue"
import { needsTriage } from "./triage"

it("routes a demo ticket through nurse triage before the doctor can call it", async () => {
  const storage = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  })
  const post = (path: string, body = {}) => mockApi(path, "POST", body)
  const login = (role: string) =>
    post("session", { email: role + "@hms.test", password: "demo1234" })
  try {
    await login("reception")
    const patients = (await mockApi("patients", "GET")) as { id: string }[]
    const queue = (await mockApi("queue", "GET")) as QueueEntry[]
    const patientId = patients.find(
      (p) => !queue.some((e) => e.patientId === p.id)
    )!.id
    const ticket = (await post("queue", {
      patientId,
      department: "General Consultation",
    })) as QueueEntry
    const action = (name: string, body = {}) =>
      post("queue/" + ticket.id + "/" + name, body)
    expect(needsTriage(ticket)).toBe(true)
    await expect(action("call")).rejects.toThrow()
    await expect(action("begin-triage")).rejects.toThrow()
    await expect(action("vitals", { pulse: 75 })).rejects.toThrow()
    await login("nurse")
    await action("begin-triage")
    await expect(action("call")).rejects.toThrow()
    const result = (await action("complete-triage", {
      pulse: 75,
      complaint: "Headache",
      note: "Demo note",
      urgentReason: "Demo reason",
    })) as QueueEntry
    expect(needsTriage(result)).toBe(false)
    expect(result.priority).toBe("urgent")
    await login("doctor")
    await action("call")
    await action("start")
    const visit = (await mockApi("visits/" + ticket.id, "GET")) as QueueEntry
    expect(visit.triage).toMatchObject({
      complaint: "Headache",
      readings: { pulse: 75, note: "Demo note", takenBy: expect.any(String) },
    })
  } finally {
    vi.unstubAllGlobals()
  }
}, 15000)

it("bypasses routine triage for direct departments", () => {
  for (const department of [
    "Emergency Department",
    "Physiotherapy & Rehabilitation",
  ])
    expect(needsTriage({ department, status: "waiting" })).toBe(false)
})
