import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/hms-api"
import { DISCOUNT_LIMIT } from "@/lib/prices"

/** The rules every signed-in screen follows, set in Roles & permissions. */
export type Settings = { discountLimit: number; idleMinutes: number }

export const SETTINGS_KEY = ["settings"] as const

export function useSettings(enabled = true) {
  return useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: () => api<Settings>("settings"),
    staleTime: 60_000,
    enabled,
  })
}

/** The discount limit, with the old fixed one until the rules have loaded. */
export function useDiscountLimit() {
  return useSettings().data?.discountLimit ?? DISCOUNT_LIMIT
}
