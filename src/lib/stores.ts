/**
 * The hospital's stores of things that get used up, apart from the
 * pharmacy's medicines. Each has its own manager (a "storekeeper" account
 * holding that store), who receives deliveries, counts stock and answers
 * the wards' requests.
 */
export const STORES = ["consumables", "hygiene", "office"] as const
export type StoreId = (typeof STORES)[number]

/** The extra an account holds to manage a store. */
export const STORE_EXTRA = {
  consumables: "storeConsumables",
  hygiene: "storeHygiene",
  office: "storeOffice",
} as const satisfies Record<StoreId, string>

export type StoreExtra = (typeof STORE_EXTRA)[StoreId]

export function isStore(value: unknown): value is StoreId {
  return STORES.includes(value as StoreId)
}

/** The stores an account manages: every store for an administrator, the
 *  ones they hold for a storekeeper, none for anyone else. */
export function storesOf(user: {
  role: string
  extras?: readonly string[]
}): StoreId[] {
  if (user.role === "administrator") return [...STORES]
  if (user.role !== "storekeeper") return []
  return STORES.filter((s) => user.extras?.includes(STORE_EXTRA[s]))
}

/**
 * Equipment: things the hospital keeps and tracks one by one rather than
 * counts, in six groups, each with its own manager (a storekeeper holding
 * that group). Each item has a code, where it is and its condition.
 */
export const EQUIPMENT_GROUPS = [
  "medical",
  "machines",
  "furniture",
  "power",
  "it",
  "transport",
] as const
export type EquipmentGroup = (typeof EQUIPMENT_GROUPS)[number]

/** The extra an account holds to manage an equipment group. */
export const EQUIPMENT_EXTRA = {
  medical: "equipMedical",
  machines: "equipMachines",
  furniture: "equipFurniture",
  power: "equipPower",
  it: "equipIt",
  transport: "equipTransport",
} as const satisfies Record<EquipmentGroup, string>

export type EquipmentExtra = (typeof EQUIPMENT_EXTRA)[EquipmentGroup]

/** The start of each group's item codes: "MED-004". */
export const EQUIPMENT_PREFIX: Record<EquipmentGroup, string> = {
  medical: "MED",
  machines: "MAC",
  furniture: "FUR",
  power: "PWR",
  it: "IT",
  transport: "TRN",
}

/** Kept simple: it works, it's being repaired, or it's out of use. */
export const CONDITIONS = ["working", "repair", "out"] as const
export type Condition = (typeof CONDITIONS)[number]

/** Where a piece of equipment can be. */
export const PLACES = [
  "emergency",
  "opd",
  "medicalWard",
  "surgicalWard",
  "maternity",
  "children",
  "icu",
  "theatre",
  "laboratory",
  "radiology",
  "pharmacy",
  "reception",
  "office",
  "store",
  "powerHouse",
  "garage",
] as const
export type Place = (typeof PLACES)[number]

/** Which department a location belongs to, to see equipment by
 *  department. "support" is everything outside patient care; "store" is
 *  what is left over, not in use anywhere. */
export const PLACE_AREA: Record<Place, string> = {
  emergency: "emergency",
  opd: "outpatients",
  medicalWard: "internalMedicine",
  surgicalWard: "surgery",
  theatre: "surgery",
  maternity: "gynecology",
  children: "pediatrics",
  icu: "icu",
  laboratory: "support",
  radiology: "support",
  pharmacy: "support",
  reception: "support",
  office: "support",
  powerHouse: "support",
  garage: "support",
  store: "store",
}
export const AREAS = [
  "internalMedicine",
  "gynecology",
  "surgery",
  "pediatrics",
  "emergency",
  "icu",
  "outpatients",
  "support",
  "store",
] as const

export function isEquipmentGroup(value: unknown): value is EquipmentGroup {
  return EQUIPMENT_GROUPS.includes(value as EquipmentGroup)
}

/** The equipment groups an account manages: all of them for an
 *  administrator, the ones they hold for a storekeeper. */
export function equipmentOf(user: {
  role: string
  extras?: readonly string[]
}): EquipmentGroup[] {
  if (user.role === "administrator") return [...EQUIPMENT_GROUPS]
  if (user.role !== "storekeeper") return []
  return EQUIPMENT_GROUPS.filter((g) =>
    user.extras?.includes(EQUIPMENT_EXTRA[g])
  )
}

/** Places that ask the stores for supplies, besides the wards (which come
 *  from Wards & beds, since an administrator can add more). */
export const DEPARTMENTS = [
  "emergency",
  "opd",
  "theatre",
  "laboratory",
  "radiology",
  "pharmacy",
  "reception",
  "billing",
  "administration",
  "cleaning",
] as const
export type DepartmentId = (typeof DEPARTMENTS)[number]

export const isDepartment = (value: unknown): value is DepartmentId =>
  DEPARTMENTS.includes(value as DepartmentId)

/** Who a request comes from, as one value for a picker:
 *  "ward:medical" or "dept:laboratory". */
export type RequestFrom = `ward:${string}` | `dept:${DepartmentId}`

/** Where someone usually asks from, by where their account says they work
 *  (the admin's "Works in"). */
export const FROM_WORKS_IN: Record<string, RequestFrom> = {
  hospital: "dept:administration",
  frontDesk: "dept:reception",
  generalMedicine: "dept:opd",
  surgery: "dept:theatre",
  paediatrics: "ward:children",
  maternity: "ward:maternity",
  medicalWard: "ward:medical",
  surgicalWard: "ward:surgical",
  laboratory: "dept:laboratory",
  radiology: "dept:radiology",
  pharmacy: "dept:pharmacy",
  cashDesk: "dept:billing",
  stores: "dept:administration",
}
