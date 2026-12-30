import { expect, it, vi } from "vitest"
import type { HealthItem } from "@/lib/health-types"
import { mockApi } from "@/lib/mock-api"

const stub = () => {
  const storage = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  })
}
const post = (path: string, body = {}) => mockApi(path, "POST", body)
const signIn = (email: string) =>
  post("session", { email, password: "demo1234" })
const read = async () =>
  (await mockApi("patients/p1/health", "GET")) as HealthItem[]

it("keeps a health history that doctors and nurses write and reception reads in part", async () => {
  stub()
  try {
    await signIn("nurse@hms.test")
    const start = await read()
    expect(start.map((h) => h.kind).sort()).toEqual([
      "allergy",
      "condition",
      "operation",
    ])

    const added = (await post("patients/p1/health", {
      kind: "allergy",
      name: "Peanuts",
      note: "Hives",
    })) as HealthItem
    expect(added).toMatchObject({ by: "Jean Nkurunziza", source: "hms" })
    expect(added.serviceNumber).toBe("SN-10231")
    await expect(
      post("patients/p1/health", { kind: "allergy", name: "peanuts" })
    ).rejects.toThrow()
    await expect(
      post("patients/p1/health", { kind: "allergy", name: " " })
    ).rejects.toThrow()

    await signIn("reception@hms.test")
    const seen = await read()
    expect(seen.every((h) => h.kind === "allergy")).toBe(true)
    expect(seen.map((h) => h.name)).toContain("Peanuts")
    await expect(
      post("patients/p1/health", { kind: "condition", name: "Asthma" })
    ).rejects.toThrow()

    await signIn("doctor@hms.test")
    await mockApi(`patients/p1/health/${added.id}`, "DELETE", {})
    expect((await read()).map((h) => h.name)).not.toContain("Peanuts")
  } finally {
    vi.unstubAllGlobals()
  }
})
