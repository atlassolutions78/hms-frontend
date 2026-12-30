import { expect, it, vi } from "vitest"
import { mockApi } from "@/lib/mock-api"
import type { Staff } from "@/lib/session"

it("lets an administrator act as someone and come back", async () => {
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
    await login("admin")
    const people = (await mockApi("session/people", "GET")) as Staff[]
    const reception = people.find((p) => p.role === "receptionist")!
    await mockApi("session/act-as", "POST", { userId: reception.id })
    const acting = (await mockApi("session", "GET")) as Staff
    expect(acting.id).toBe(reception.id)
    expect(acting.realUser?.name).toBe("Alice Mukamana")
    // Every request is now theirs: an admin-only list is refused.
    await expect(mockApi("users", "GET")).rejects.toThrow()
    await mockApi("session/act-as", "DELETE")
    const back = (await mockApi("session", "GET")) as Staff
    expect(back.role).toBe("administrator")
    expect(back.realUser).toBeUndefined()
    // Only administrators can act as someone.
    await login("reception")
    await expect(mockApi("session/people", "GET")).rejects.toThrow()
  } finally {
    vi.unstubAllGlobals()
  }
})
