import { createContext } from "react"

/**
 * Staff roles as the frontend knows them. The backend has three so far
 * (administrator, receptionist, management: see `fromBackendRole`); the
 * clinical roles from the spec are here so the sidebar can already be laid
 * out for them, and come alive once the backend has them.
 */
export const ROLES = [
  "admin",
  "reception",
  "doctor",
  "nurse",
  "lab",
  "pharmacist",
  "billing",
  "management",
] as const
export type Role = (typeof ROLES)[number]

/** The backend's role names, mapped to ours. Unknown roles get none, so
 *  they see only what every role sees. */
const BACKEND_ROLES: Record<string, Role> = {
  administrator: "admin",
  receptionist: "reception",
  management: "management",
  // Only the fake backend (src/lib/mock-api.ts) has these for now.
  doctor: "doctor",
  nurse: "nurse",
  lab: "lab",
  pharmacist: "pharmacist",
  billing: "billing",
}

export function fromBackendRole(role: string): Role | undefined {
  return BACKEND_ROLES[role]
}

export type UserType = {
  id: string
  name: string
  email: string
  role?: Role
  /** Set for a doctor: their roster id, for their own OPD day. */
  doctorId?: number
}

export type AuthContextProps = {
  user: UserType
  logout: () => Promise<void>
}

export const AuthContext = createContext<AuthContextProps | null>(null)

/** Whether the signed-in user's role is one of `roles` (unset: everyone).
 *  UI only: it hides and shows. The backend enforces every request. */
export function hasRole(
  auth: Pick<AuthContextProps, "user"> | null | undefined,
  roles: readonly Role[] | undefined
): boolean {
  if (!roles) return true
  return !!auth?.user.role && roles.includes(auth.user.role)
}
