import { useQuery } from "@tanstack/react-query"
import { api, ApiError } from "@/lib/hms-api"
import type { EquipmentGroup, StoreId } from "@/lib/stores"

/** The signed-in staff member, as GET /api/session returns them. */
export type Staff = {
  id: string
  email: string
  name: string
  role: string
  /** A doctor's place on the roster, which ties them to a schedule. */
  doctorId?: number
  /** The stores this person runs: all of them for an administrator. */
  stores?: StoreId[]
  /** The equipment groups this person manages. */
  equipment?: EquipmentGroup[]
  /** Where they work (admin "Works in"), e.g. "laboratory". */
  worksIn?: string
  /** A translation key that names the role more exactly, if any. */
  label?: string
  /** While an administrator acts as this person: the administrator. */
  realUser?: { id: string; name: string }
  /** Whether the account signed in here may act as someone else. */
  canActAs?: boolean
}

export const SESSION_KEY = ["session"] as const

/** The current session: the staff member, `null` when nobody is signed in
 *  (the API answers 401), or an error when the API can't be reached. */
export function useSession() {
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: async () => {
      try {
        return await api<Staff>("session")
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null
        throw error
      }
    },
    retry: false,
  })
}

export function signIn(email: string, password: string) {
  return api<Staff>("session", { email, password })
}

export function signOut() {
  return api<void>("session/logout", {})
}

/** The accounts an administrator can act as. */
export function usePeople(enabled: boolean) {
  return useQuery({
    queryKey: ["session-people"],
    queryFn: () => api<Staff[]>("session/people"),
    enabled,
  })
}

export function actAs(userId: string) {
  return api<Staff>("session/act-as", { userId })
}

export function stopActing() {
  return api<Staff>("session/act-as", {}, "DELETE")
}
