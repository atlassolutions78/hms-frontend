import { useContext } from "react"
import { useQuery } from "@tanstack/react-query"
import { AuthContext } from "@/lib/auth"
import { api } from "@/lib/hms-api"
import type { TFunction } from "i18next"
import {
  FROM_WORKS_IN,
  isStore,
  type RequestFrom,
  type StoreId,
} from "@/lib/stores"
import type { SupplyRequest } from "@/pages/pharmacy/pharmacy"
import { unitLabel } from "@/lib/departments"

/** One store as its manager sees it on /stores. */
export type StoreSummary = {
  id: StoreId
  items: number
  low: number
  out: number
  waiting: number
  /** When the longest-waiting request came in. */
  oldest?: string
}

/** The stores the signed-in person runs, with what needs them today. */
export function useStores() {
  return useQuery({
    queryKey: ["stores"],
    queryFn: () => api<StoreSummary[]>("stores"),
    refetchInterval: 30_000,
  })
}

/** The stores the signed-in person runs, from their session. */
export function useMyStores(): StoreId[] {
  const auth = useContext(AuthContext)
  return (auth?.user.stores ?? []).filter(isStore)
}

/** The requests the signed-in person sent this week, newest first. */
export function useMyRequests() {
  return useQuery({
    queryKey: ["supply-requests", "mine"],
    queryFn: () => api<SupplyRequest[]>("supply-requests?mine=1"),
    refetchInterval: 30_000,
  })
}

/** "Medical ward" or "Laboratory": who a request comes from. */
export function requestFrom(
  t: TFunction,
  r: Pick<SupplyRequest, "department" | "wardName" | "ward">
) {
  return r.department
    ? t(`stores.dept.${r.department}`)
    : unitLabel(r.wardName ?? r.ward)
}

/** Where the signed-in person usually asks from, for the request form. */
export function useMyRequestFrom(): RequestFrom | "" {
  const auth = useContext(AuthContext)
  return FROM_WORKS_IN[auth?.user.worksIn ?? ""] ?? ""
}
