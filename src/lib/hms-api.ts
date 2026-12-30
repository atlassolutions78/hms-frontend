export type Patient = {
  id: string
  number: number
  firstName: string
  middleName?: string
  lastName: string
  dateOfBirth?: string
  sex?: string
  phone?: string
  email?: string
  identificationNumber?: string
  address?: string
  emergencyContact?: string
  emergencyContacts?: { phone: string; relationship: string }[] | null
  createdAt: string
  /** Soldiers registered from the military roster (mms): their id there,
   *  and what the hospital keeps of their record. */
  militaryId?: number
  serviceNumber?: string
  rank?: string
  unit?: string
  bloodGroup?: string
  /** Brought in for emergency care before anyone knew who they are: the
   *  name is a placeholder and the date of birth an estimate, until the
   *  front desk completes the details. */
  unidentified?: boolean
  /** Set when the patient died in the hospital. */
  diedAt?: string
}

export class ApiError extends Error {
  status: number
  matches?: Patient[]

  constructor(
    status: number,
    data: { message?: string | string[]; matches?: Patient[] }
  ) {
    super(
      Array.isArray(data.message)
        ? data.message.join(" ")
        : (data.message ?? "Request failed.")
    )
    this.status = status
    this.matches = data.matches
  }
}

/** Until the backend is wired in, requests go to the fake one in
 *  src/lib/mock-api.ts. Set VITE_USE_MOCK_API=false to call /api instead. */
export const USE_MOCK_API = import.meta.env.VITE_USE_MOCK_API !== "false"

export async function api<T>(
  path: string,
  body?: object,
  method = "POST"
): Promise<T> {
  if (USE_MOCK_API) {
    const { mockApi, MockHttpError } = await import("@/lib/mock-api")
    try {
      return (await mockApi(path, body ? method : "GET", body)) as T
    } catch (error) {
      if (error instanceof MockHttpError)
        throw new ApiError(error.status, error.body)
      throw error
    }
  }
  const response = await fetch(
    `/api/${path}`,
    body
      ? {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined
  )
  if (!response.ok)
    throw new ApiError(response.status, await response.json().catch(() => ({})))
  return response.status === 204 ? (undefined as T) : response.json()
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Request failed."
}

export function patientNumber(number: number) {
  return `HMS-${String(number).padStart(6, "0")}`
}
