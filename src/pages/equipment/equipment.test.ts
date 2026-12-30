import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { mockApi } from "@/lib/mock-api"

const signIn = (email: string) =>
  mockApi("session", "POST", { email, password: "demo1234" })

type Item = { id: string; code: string; group: string; condition: string }

beforeEach(() => {
  const storage = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

it("lets only each group's manager add equipment and change its condition", async () => {
  await signIn("biomedical@hms.test")
  const groups = (await mockApi("equipment-groups", "GET")) as { id: string }[]
  expect(groups.map((g) => g.id)).toEqual(["medical", "machines"])

  // A new item gets the next code in its group and starts as working.
  const before = (await mockApi("equipment?group=medical", "GET")) as Item[]
  const added = (await mockApi("equipment", "POST", {
    group: "medical",
    name: "Pulse oximeter",
    serial: "NO-PO60-3100",
    place: "maternity",
  })) as Item
  expect(added.code).toBe(`MED-${String(before.length + 1).padStart(3, "0")}`)
  expect(added.condition).toBe("working")

  // Its manager sends it for repair.
  const changed = (await mockApi(`equipment/${added.id}`, "PATCH", {
    condition: "repair",
  })) as Item
  expect(changed.condition).toBe("repair")
  await expect(
    mockApi(`equipment/${added.id}`, "PATCH", { condition: "broken" })
  ).rejects.toThrow()

  // Transport isn't theirs.
  await expect(mockApi("equipment?group=transport", "GET")).rejects.toThrow()

  // The logistics manager can't touch medical equipment, nor can a nurse.
  await signIn("logistics@hms.test")
  await expect(
    mockApi(`equipment/${added.id}`, "PATCH", { condition: "out" })
  ).rejects.toThrow()
  await signIn("nurse@hms.test")
  await expect(mockApi("equipment?group=medical", "GET")).rejects.toThrow()
})
