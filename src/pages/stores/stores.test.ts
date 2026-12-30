import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { mockApi } from "@/lib/mock-api"

const signIn = (email: string) =>
  mockApi("session", "POST", { email, password: "demo1234" })

type Request = { id: string; store: string; status: string }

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

it("sends each ward request to its own store's manager only", async () => {
  // A nurse asks the office store for paper.
  await signIn("nurse@hms.test")
  const asked = (await mockApi("supply-requests", "POST", {
    store: "office",
    ward: "medical",
    items: [{ supplyId: "paper-a4", asked: 3 }],
  })) as Request
  expect(asked.store).toBe("office")
  // Items from another store can't go in that request.
  await expect(
    mockApi("supply-requests", "POST", {
      store: "office",
      ward: "medical",
      items: [{ supplyId: "bleach", asked: 2 }],
    })
  ).rejects.toThrow()

  // The office manager sees it, and only office requests.
  await signIn("office@hms.test")
  const office = (await mockApi(
    "supply-requests?store=office",
    "GET"
  )) as Request[]
  expect(office.some((r) => r.id === asked.id)).toBe(true)
  expect(office.every((r) => r.store === "office")).toBe(true)
  await expect(
    mockApi("supply-requests?store=consumables", "GET")
  ).rejects.toThrow()

  // The medical and cleaning manager can't answer it.
  await signIn("stores@hms.test")
  await expect(
    mockApi(`supply-requests/${asked.id}/issue`, "POST", {
      items: [{ supplyId: "paper-a4", given: 3 }],
    })
  ).rejects.toThrow()
  const mine = (await mockApi("stores", "GET")) as { id: string }[]
  expect(mine.map((s) => s.id)).toEqual(["consumables", "hygiene"])

  // The pharmacy no longer runs the stores.
  await signIn("pharmacy@hms.test")
  await expect(
    mockApi("supply-requests?store=consumables", "GET")
  ).rejects.toThrow()

  // The office manager issues it, and the paper leaves the store.
  await signIn("office@hms.test")
  const before = (
    (await mockApi("supplies?store=office", "GET")) as {
      id: string
      onHand: number
    }[]
  ).find((s) => s.id === "paper-a4")!.onHand
  await mockApi(`supply-requests/${asked.id}/issue`, "POST", {
    items: [{ supplyId: "paper-a4", given: 3 }],
  })
  const after = (
    (await mockApi("supplies?store=office", "GET")) as {
      id: string
      onHand: number
    }[]
  ).find((s) => s.id === "paper-a4")!.onHand
  expect(after).toBe(before - 3)
})

it("lets any department ask a store and follow its own requests", async () => {
  // The cashier asks the office store for toner, for Billing.
  await signIn("billing@hms.test")
  const asked = (await mockApi("supply-requests", "POST", {
    store: "office",
    department: "billing",
    items: [{ supplyId: "toner", asked: 1 }],
  })) as Request & { department?: string; ward: string }
  expect(asked.department).toBe("billing")
  expect(asked.ward).toBe("")
  // It must say who it is for: a ward or a department, not neither.
  await expect(
    mockApi("supply-requests", "POST", {
      store: "office",
      items: [{ supplyId: "toner", asked: 1 }],
    })
  ).rejects.toThrow()

  // They see it in their own list, and only theirs.
  const mine = (await mockApi("supply-requests?mine=1", "GET")) as Request[]
  expect(mine.map((r) => r.id)).toContain(asked.id)
  // But not the store's whole list.
  await expect(mockApi("supply-requests?store=office", "GET")).rejects.toThrow()

  // The office manager declines it; the cashier sees why.
  await signIn("office@hms.test")
  await mockApi(`supply-requests/${asked.id}/decline`, "POST", {
    reason: "Toner arrives on Monday.",
  })
  await signIn("billing@hms.test")
  const after = (await mockApi("supply-requests?mine=1", "GET")) as (Request & {
    reason?: string
  })[]
  const row = after.find((r) => r.id === asked.id)!
  expect(row.status).toBe("declined")
  expect(row.reason).toBe("Toner arrives on Monday.")
})
