import type { ReactNode } from "react"
import type { Table } from "@tanstack/react-table"
import { TablePagination } from "@/components/table-pagination"

/** TablePagination for a TanStack table — the same footer every other list
 *  has ("Showing 1–10 of 52 patients", page size, page numbers), fed from the
 *  table's own pagination state. Ticked rows are counted after the range. */
export function DataTablePagination<TData>({
  table,
  noun,
  nounPlural,
  selectionActions,
}: {
  table: Table<TData>
  noun: string
  nounPlural?: string
  /** Shown beside the count while rows are ticked (Delete selected). */
  selectionActions?: ReactNode
}) {
  const { pageIndex, pageSize } = table.getState().pagination
  const total = table.getFilteredRowModel().rows.length
  const selected = table.getFilteredSelectedRowModel().rows.length

  return (
    <TablePagination
      page={pageIndex}
      pageCount={Math.max(1, table.getPageCount())}
      total={total}
      firstRow={total === 0 ? 0 : pageIndex * pageSize + 1}
      lastRow={Math.min(total, (pageIndex + 1) * pageSize)}
      setPage={(page) => table.setPageIndex(page)}
      pageSize={pageSize}
      onPageSizeChange={(size) => table.setPageSize(size)}
      noun={noun}
      nounPlural={nounPlural}
      selectedCount={selected}
      selectionActions={selectionActions}
    />
  )
}
