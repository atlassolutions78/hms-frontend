import { expect, it, vi } from "vitest"
import { mockApi } from "@/lib/mock-api"
import type { QueueEntry } from "../queue/queue"
import type { TestOrder } from "../diagnostics/diagnostics"

it("keeps the same visit through both worklists, return confirmation, review and checkout", async () => {
  const storage = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  })
  const post = (path: string, body = {}) => mockApi(path, "POST", body)
  const login = (role: string) =>
    post("session", { email: role + "@hms.test", password: "demo1234" })
  const queue = async () =>
    (await mockApi("queue?scope=today", "GET")) as QueueEntry[]
  const outcome = {
    diagnoses: [{ code: "R51", label: "Headache", main: true }],
    outcome: "home",
  }
  try {
    await login("reception")
    const patients = (await mockApi("patients", "GET")) as { id: string }[]
    const current = await queue()
    const [patient, direct] = patients.filter(
      (p) => !current.some((e) => e.patientId === p.id)
    )
    const patientId = patient.id
    const { id } = (await post("queue", {
      patientId,
      department: "Emergency Department",
      urgentReason: "Demo emergency",
    })) as QueueEntry
    const action = (name: string) =>
      post("queue/" + id + "/" + name, { doctorId: 118 })
    const row = async () => (await queue()).find((e) => e.id === id)
    const finish = () => post("visits/" + id + "/finish", outcome)
    await login("doctor")
    await action("call")
    await action("start")
    await mockApi("visits/" + id, "PATCH", { history: "Demo history" })
    const [lab, rad] = (await post("orders", {
      patientId,
      encounterId: id,
      tests: ["malaria-rdt", "xr-chest"],
    })) as TestOrder[]
    expect((await row())?.pendingServices).toEqual(["lab", "imaging"])
    await expect(finish()).rejects.toThrow()
    await login("reception")
    await expect(action("done")).rejects.toThrow()
    await expect(action("confirm-return")).rejects.toThrow()
    await login("lab")
    const work = (await mockApi("lab/orders", "GET")) as TestOrder[]
    expect(work.find((o) => o.id === lab.id)?.urgent).toBe(true)
    expect(work.findIndex((o) => o.id === lab.id)).toBeLessThan(
      work.findIndex((o) => !o.urgent)
    )
    await post("lab/orders/" + lab.id + "/collect")
    await post("lab/orders/" + lab.id + "/results", {
      send: true,
      results: { "malaria-rdt": { result: "negative" } },
    })
    await login("lab.senior")
    await post("lab/orders/" + lab.id + "/check")
    await login("nurse")
    expect((await row())?.pendingServices).toEqual(["imaging"])
    await expect(action("confirm-return")).rejects.toThrow()
    await login("radiology")
    const images = (await mockApi("radiology/orders", "GET")) as TestOrder[]
    expect(images.find((o) => o.id === rad.id)?.urgent).toBe(true)
    await post("radiology/orders/" + rad.id + "/imaged", {
      pregnancyAsked: true,
    })
    await post("radiology/orders/" + rad.id + "/report", {
      send: true,
      conclusion: "Demo report",
    })
    await login("doctor")
    expect((await row())?.investigationStage).toBe("ready")
    await expect(action("resume")).rejects.toThrow()
    await login("reception")
    await action("confirm-return")
    await login("doctor")
    await action("resume")
    expect(await row()).toMatchObject({
      doctorId: 118,
      status: "with-doctor",
      consultation: { history: "Demo history" },
    })
    await post("orders/" + lab.id + "/review")
    await post("orders/" + rad.id + "/seen")
    await expect(finish()).rejects.toThrow()
    await post("orders/" + rad.id + "/review")
    await finish()
    expect(await row()).toMatchObject({
      status: "done",
      checkout: expect.stringMatching(/payment|complete/),
    })
    const second = (await post("queue", {
      patientId: direct.id,
      department: "Emergency Department",
      urgentReason: "Test",
    })) as QueueEntry
    await post("queue/" + second.id + "/call", { doctorId: 118 })
    await post("queue/" + second.id + "/start")
    await post("visits/" + second.id + "/finish", outcome)
  } finally {
    vi.unstubAllGlobals()
  }
}, 30000)
