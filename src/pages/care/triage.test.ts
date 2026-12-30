import { expect, it, vi } from "vitest"
import type { Patient } from "@/lib/hms-api"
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
    // Reception sends the walk-in to triage, with no department yet.
    const ticket = (await post("queue", { patientId })) as QueueEntry
    expect(ticket.department).toBe("Triage")
    expect(ticket.ticket).toMatch(/^TR-\d{3}$/)
    const action = (name: string, body = {}) =>
      post("queue/" + ticket.id + "/" + name, body)
    expect(needsTriage(ticket)).toBe(true)
    await expect(action("call")).rejects.toThrow()
    await expect(action("begin-triage")).rejects.toThrow()
    await expect(action("vitals", { pulse: 75 })).rejects.toThrow()
    await login("nurse")
    await action("begin-triage")
    await expect(action("call")).rejects.toThrow()
    // The nurse must choose where the patient goes.
    await expect(
      action("complete-triage", { pulse: 75, complaint: "Headache" })
    ).rejects.toThrow()
    const result = (await action("complete-triage", {
      pulse: 75,
      complaint: "Headache",
      note: "Demo note",
      urgentReason: "Demo reason",
      department: "Internal Medicine",
    })) as QueueEntry
    expect(needsTriage(result)).toBe(false)
    expect(result.department).toBe("Internal Medicine")
    expect(result.ticket).toMatch(/^IM-\d{3}$/)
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
  expect(
    needsTriage({ department: "Emergency Department", status: "waiting" })
  ).toBe(false)
  expect(needsTriage({ department: "Surgery", status: "waiting" })).toBe(true)
})

it("lets reception send someone in danger straight to Emergency", async () => {
  const storage = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  })
  try {
    await mockApi("session", "POST", {
      email: "reception@hms.test",
      password: "demo1234",
    })
    const patients = (await mockApi("patients", "GET")) as { id: string }[]
    const queue = (await mockApi("queue", "GET")) as QueueEntry[]
    const patientId = patients.find(
      (p) => !queue.some((e) => e.patientId === p.id)
    )!.id
    // Emergency needs a reason for the team.
    await expect(
      mockApi("queue", "POST", {
        patientId,
        department: "Emergency Department",
      })
    ).rejects.toThrow()
    const entry = (await mockApi("queue", "POST", {
      patientId,
      department: "Emergency Department",
      urgentReason: "Heavy bleeding",
    })) as QueueEntry
    expect(entry.ticket).toMatch(/^ER-\d{3}$/)
    expect(entry.priority).toBe("urgent")
    expect(needsTriage(entry)).toBe(false)
  } finally {
    vi.unstubAllGlobals()
  }
})

it("registers an unidentified emergency patient and completes them later", async () => {
  const storage = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  })
  try {
    await mockApi("session", "POST", {
      email: "reception@hms.test",
      password: "demo1234",
    })
    // Sex and an approximate age are needed.
    await expect(
      mockApi("patients", "POST", { unidentified: true, gender: "Male" })
    ).rejects.toThrow()
    const patient = (await mockApi("patients", "POST", {
      unidentified: true,
      gender: "Male",
      approximateAge: 30,
    })) as Patient
    expect(patient.unidentified).toBe(true)
    expect(patient.firstName).toBe("Unknown")
    const entry = (await mockApi("queue", "POST", {
      patientId: patient.id,
      department: "Emergency Department",
      urgentReason: "Found unconscious",
    })) as QueueEntry
    expect(entry.ticket).toMatch(/^ER-\d{3}$/)
    // Once identified, the real name replaces the placeholder.
    await expect(
      mockApi(`patients/${patient.id}`, "PATCH", { identified: true })
    ).rejects.toThrow()
    const named = (await mockApi(`patients/${patient.id}`, "PATCH", {
      identified: true,
      firstName: "Eric",
      lastName: "Mugisha",
      gender: "Male",
      dateOfBirth: null,
    })) as Patient
    expect(named.unidentified).toBeUndefined()
    expect(named.firstName).toBe("Eric")
    expect(named.dateOfBirth).toBeUndefined()
  } finally {
    vi.unstubAllGlobals()
  }
})

it("orders the Emergency Department by the level the team sets", async () => {
  const storage = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  })
  const login = (role: string) =>
    mockApi("session", "POST", {
      email: role + "@hms.test",
      password: "demo1234",
    })
  try {
    await login("reception")
    const arrive = async (age: number) => {
      const patient = (await mockApi("patients", "POST", {
        unidentified: true,
        gender: "Female",
        approximateAge: age,
      })) as Patient
      return (await mockApi("queue", "POST", {
        patientId: patient.id,
        department: "Emergency Department",
        urgentReason: "Test",
      })) as QueueEntry
    }
    const first = await arrive(60)
    const second = await arrive(20)
    // Reception can't grade; the nurse can.
    await expect(
      mockApi(`queue/${second.id}/acuity`, "POST", { level: 1 })
    ).rejects.toThrow()
    await login("nurse")
    await expect(
      mockApi(`queue/${second.id}/acuity`, "POST", { level: 7 })
    ).rejects.toThrow()
    await mockApi(`queue/${first.id}/acuity`, "POST", { level: 4 })
    await mockApi(`queue/${second.id}/acuity`, "POST", { level: 1 })
    const er = (
      (await mockApi(
        "queue?department=Emergency Department",
        "GET"
      )) as QueueEntry[]
    ).map((e) => e.id)
    // The later arrival at level 1 goes before the earlier one at level 4.
    expect(er.indexOf(second.id)).toBeLessThan(er.indexOf(first.id))
    // Assessing records the readings and the level together.
    await expect(
      mockApi(`queue/${first.id}/vitals`, "POST", { level: 2 })
    ).rejects.toThrow()
    await mockApi(`queue/${first.id}/vitals`, "POST", {
      level: 2,
      systolic: 85,
      diastolic: 50,
      pulse: 128,
      spo2: 89,
    })
    const after = (
      (await mockApi(
        "queue?department=Emergency Department",
        "GET"
      )) as QueueEntry[]
    ).find((e) => e.id === first.id)!
    expect(after.acuity).toBe(2)
    expect(after.vitals?.pulse).toBe(128)
  } finally {
    vi.unstubAllGlobals()
  }
})
