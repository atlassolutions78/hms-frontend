import { useQuery } from "@tanstack/react-query"
import { api, ApiError } from "@/lib/hms-api"

/** The signed-in staff member, as GET /api/session returns them. */
export type Staff = {
  id: string
  email: string
  name: string
  role: string
  /** A doctor's place on the roster, which ties them to a schedule. */
  doctorId?: number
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
