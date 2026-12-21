import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** The row just above a table that holds its Filters (and Columns) — kept
 *  out of the header, whose row is for the title, the search and the
 *  actions (Add, Import, Export). As in mms-frontend. */
export function TableFiltersRow({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn("flex flex-wrap items-center justify-end gap-2", className)}
    >
      {children}
    </div>
  )
}
