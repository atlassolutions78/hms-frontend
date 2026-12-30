import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import i18n from "@/i18n"
import { api } from "@/lib/hms-api"
import {
  rememberCodes,
  SEED_DEPARTMENTS,
  type Department,
} from "@/pages/intake/departments"

/** The clinical departments and their services, as the hospital set them. */
export function useDepartments() {
  return useQuery({
    queryKey: ["departments"],
    queryFn: async () => {
      const list = await api<Department[]>("departments")
      rememberCodes(list)
      return list
    },
  })
}

/** The department names; the starting list until the API answers. */
export function useDepartmentNames() {
  const { data } = useDepartments()
  return useMemo(() => (data ?? SEED_DEPARTMENTS).map((d) => d.name), [data])
}

/** A department's, service's or ward's name in the current language. Names the
 *  hospital adds later have no translation and show as typed. */
export function unitLabel<T extends string | undefined>(name: T): T {
  if (!name) return name
  return i18n.t(`dname.${name}`, { defaultValue: name }) as T
}
