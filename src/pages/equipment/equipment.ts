import { useContext } from "react"
import { useQuery } from "@tanstack/react-query"
import { AuthContext } from "@/lib/auth"
import { api } from "@/lib/hms-api"
import {
  isEquipmentGroup,
  type Condition,
  type EquipmentGroup,
  type Place,
} from "@/lib/stores"
import { cn } from "@/lib/utils"

/** A piece of equipment, as the API sends it. */
export type EquipmentItem = {
  id: string
  code: string
  group: EquipmentGroup
  name: string
  serial?: string
  place: Place
  condition: Condition
  changedAt: string
  changedBy: string
  addedAt: string
}

/** One group on /equipment: how many items, and how many need attention. */
export type GroupSummary = {
  id: EquipmentGroup
  total: number
  working: number
  repair: number
  out: number
}

/** Everything an equipment change touches, to refresh after it. */
export const EQUIPMENT_KEYS = ["equipment", "equipment-groups"]

export function useEquipmentGroups() {
  return useQuery({
    queryKey: ["equipment-groups"],
    queryFn: () => api<GroupSummary[]>("equipment-groups"),
  })
}

export function useEquipment(group: EquipmentGroup) {
  return useQuery({
    queryKey: ["equipment", group],
    queryFn: () => api<EquipmentItem[]>(`equipment?group=${group}`),
  })
}

/** The equipment groups the signed-in person manages, from their session. */
export function useMyEquipment(): EquipmentGroup[] {
  const auth = useContext(AuthContext)
  return (auth?.user.equipment ?? []).filter(isEquipmentGroup)
}

/** The pill for a condition: plain when working, gold in repair, red when
 *  out of service. */
export const conditionChip = (condition: Condition) =>
  cn(
    "rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
    condition === "out"
      ? "bg-destructive/10 text-destructive"
      : condition === "repair"
        ? "bg-brand-gold/20 text-[#6b5c2e] dark:text-brand-gold"
        : "bg-muted text-brand-800"
  )
