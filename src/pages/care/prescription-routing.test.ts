import { expect, it, vi } from "vitest"
import { mockApi } from "@/lib/mock-api"
import type { QueueEntry } from "../queue/queue"
import type { BillsResponse } from "../billing/billing"
import type { Rx, MedicineRow } from "../pharmacy/pharmacy"

it("sends outside-only prescriptions to billing and queues only supplied items for mixed prescriptions", async () => {
  const storage = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  })
  const post = (path: string, body = {}) => mockApi(path, "POST", body)
  try {
    await post("session", { email: "admin@hms.test", password: "demo1234" })
    const medicines = (await mockApi("medicines", "GET")) as MedicineRow[]
    const out = medicines.find((m) => m.onHand === 0)!
    const stocked = medicines.find((m) => m.onHand > 10)!
    const patients = (await mockApi("patients", "GET")) as { id: string }[]
    const queue = (await mockApi("queue", "GET")) as QueueEntry[]
    const patientId = patients.find(
      (p) => !queue.some((e) => e.patientId === p.id)
    )!.id
    const outside = [
      { medicineId: out.id, medicine: out.name },
      { medicine: "Unlisted demo item" },
    ]
    async function finish(prescriptions: typeof outside) {
      const ticket = (await post("queue", {
        patientId,
        department: "Internal Medicine",
      })) as QueueEntry
      const action = (name: string, body = {}) =>
        post("queue/" + ticket.id + "/" + name, body)
      await action("begin-triage")
      await action("complete-triage", {
        pulse: 75,
        complaint: "Demo",
        department: "Internal Medicine",
      })
      await action("call", { doctorId: 118 })
      await action("start")
      await post("visits/" + ticket.id + "/finish", {
        outcome: "home",
        diagnoses: [{ code: "R51", label: "Headache" }],
        prescriptions: prescriptions.map((p) => ({
          ...p,
          dose: "1",
          often: "daily",
          days: "1",
        })),
      })
      return ticket
    }
    const first = await finish(outside)
    const bills = (await mockApi("billing/bills", "GET")) as BillsResponse
    expect(bills.rows.find((b) => b.ticket === first.ticket)?.status).toMatch(
      /ready|paid/
    )
    const mixed = await finish([
      ...outside,
      { medicineId: stocked.id, medicine: stocked.name },
    ])
    const requests = (await mockApi("prescriptions", "GET")) as Rx[]
    expect(requests.some((rx) => rx.encounterId === first.id)).toBe(false)
    expect(
      requests
        .find((rx) => rx.encounterId === mixed.id)
        ?.lines.map((l) => l.medicineId)
    ).toEqual([stocked.id])
    const rows = (await mockApi("queue?scope=today", "GET")) as QueueEntry[]
    expect(rows.find((e) => e.id === first.id)?.checkout).toMatch(
      /payment|complete/
    )
    expect(rows.find((e) => e.id === mixed.id)?.checkout).toBe("pharmacy")
    expect(
      rows
        .find((e) => e.id === mixed.id)
        ?.consultation?.prescriptions.map((l) => l.outside)
    ).toEqual([true, true, false])
    const updated = (await mockApi("medicines", "GET")) as MedicineRow[]
    expect(updated.find((m) => m.id === out.id)?.asked).toBe(out.asked + 2)
  } finally {
    vi.unstubAllGlobals()
  }
}, 20000)
