import { expect, it, vi } from "vitest"
import { mockApi } from "@/lib/mock-api"
import type { Department } from "@/pages/intake/departments"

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

it("starts with five departments and lets the admin add departments and services", async () => {
  stub()
  try {
    await signIn("admin@hms.test")
    const start = (await mockApi("departments", "GET")) as Department[]
    expect(start.map((d) => d.name)).toEqual([
      "Internal Medicine",
      "Gynecology",
      "Surgery",
      "Pediatrics",
      "Emergency Department",
    ])
    expect(start.find((d) => d.code === "SU")?.services).toContain(
      "Orthopedics"
    )

    await post("departments", { name: "Psychiatry Unit", code: "py" })
    await expect(
      post("departments", { name: "psychiatry unit", code: "PZ" })
    ).rejects.toThrow()
    await expect(
      post("departments", { name: "Another", code: "IM" })
    ).rejects.toThrow()

    await post("departments/PE/services", { name: "Pediatric Surgery" })
    await expect(
      post("departments/PE/services", { name: "Cardiology" })
    ).rejects.toThrow()

    const after = (await mockApi("departments", "GET")) as Department[]
    expect(after.find((d) => d.code === "PY")?.name).toBe("Psychiatry Unit")
    expect(after.find((d) => d.code === "PE")?.services).toContain(
      "Pediatric Surgery"
    )

    await signIn("reception@hms.test")
    await expect(
      post("departments", { name: "Not allowed", code: "NA" })
    ).rejects.toThrow()
  } finally {
    vi.unstubAllGlobals()
  }
})

it("renames departments and services everywhere, and deletes only unused ones", async () => {
  stub()
  try {
    await signIn("admin@hms.test")
    const list = async () =>
      (await mockApi("departments", "GET")) as Department[]
    const schedules = async () =>
      (await mockApi("doctors", "GET")) as {
        schedule?: { departments: string[]; services?: string[] }
      }[]

    // Rename: doctors' timetables follow, ticket letters stay.
    await mockApi("departments/PE", "PATCH", { name: "Child Health" })
    expect((await list()).find((d) => d.code === "PE")?.name).toBe(
      "Child Health"
    )
    const docs = await schedules()
    expect(
      docs.some((d) => d.schedule?.departments.includes("Child Health"))
    ).toBe(true)
    expect(
      docs.some((d) => d.schedule?.departments.includes("Pediatrics"))
    ).toBe(false)
    await expect(
      mockApi("departments/PE", "PATCH", { name: "Surgery" })
    ).rejects.toThrow()
    await expect(
      mockApi("departments/ER", "PATCH", { name: "Casualty" })
    ).rejects.toThrow()

    // Services: rename follows timetables; delete refused while practised.
    await mockApi("departments/PE/services", "PATCH", {
      from: "Neonatology",
      to: "Newborn Care",
    })
    expect(
      (await schedules()).some((d) =>
        d.schedule?.services?.includes("Newborn Care")
      )
    ).toBe(true)
    await expect(
      mockApi("departments/PE/services", "DELETE", { name: "Newborn Care" })
    ).rejects.toThrow()
    await post("departments/PE/services", { name: "Child Psychology" })
    await mockApi("departments/PE/services", "DELETE", {
      name: "Child Psychology",
    })
    expect((await list()).find((d) => d.code === "PE")?.services).not.toContain(
      "Child Psychology"
    )

    // Departments: delete refused while doctors work there.
    await expect(mockApi("departments/PE", "DELETE", {})).rejects.toThrow()
    await post("departments", { name: "Psychiatry Unit", code: "PY" })
    await mockApi("departments/PY", "DELETE", {})
    expect((await list()).some((d) => d.code === "PY")).toBe(false)

    await signIn("reception@hms.test")
    await expect(
      mockApi("departments/SU", "PATCH", { name: "Not allowed" })
    ).rejects.toThrow()
  } finally {
    vi.unstubAllGlobals()
  }
})
