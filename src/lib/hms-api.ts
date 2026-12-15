export type Patient = {
  id: string
  number: number
  firstName: string
  middleName?: string
  lastName: string
  dateOfBirth?: string
  estimatedAge?: number
  sex?: string
  phone?: string
  email?: string
  identificationNumber?: string
  address?: string
  emergencyContact?: string
  emergencyContacts?: { phone: string; relationship: string }[] | null
  unidentified: boolean
  createdAt: string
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

export async function api<T>(
  path: string,
  body?: object,
  method = "POST"
): Promise<T> {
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
