import { flexRender, type Table as TanstackTable } from "@tanstack/react-table"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

/** Cells that act on their own (ticks, row menus) and so don't open the row. */
const OWN_CLICK_COLUMNS = ["select", "actions"]

/**
 * A TanStack table drawn the mms-frontend way: a muted header, rows without
 * borders that open the record when clicked, and one full-width line when
 * there is nothing to show (loading, or no results).
 */
export function DataTable<TData>({
  table,
  onRowClick,
  loading,
  loadingText,
  emptyText,
}: {
  table: TanstackTable<TData>
  onRowClick?: (row: TData) => void
  loading?: boolean
  loadingText: string
  emptyText: string
}) {
  const rows = table.getRowModel().rows
  const columnCount = table.getVisibleLeafColumns().length

  return (
    <div className="overflow-hidden">
      <Table>
        <TableHeader className="bg-muted/50 [&_tr]:border-b-0">
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead key={header.id}>
                  {header.isPlaceholder
                    ? null
                    : flexRender(
                        header.column.columnDef.header,
                        header.getContext()
                      )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {rows.length && !loading ? (
            rows.map((row) => (
              <TableRow
                key={row.id}
                data-state={row.getIsSelected() && "selected"}
                className={
                  onRowClick ? "cursor-pointer border-b-0" : "border-b-0"
                }
                onClick={onRowClick && (() => onRowClick(row.original))}
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    onClick={
                      OWN_CLICK_COLUMNS.includes(cell.column.id)
                        ? (event) => event.stopPropagation()
                        : undefined
                    }
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow className="border-b-0">
              <TableCell
                colSpan={columnCount}
                className="h-24 text-center text-muted-foreground"
                role={loading ? "status" : undefined}
              >
                {loading ? loadingText : emptyText}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
}

/** The card header row every list shares: the title on the left, the search
 *  in the middle and the actions (Add, Export) on the right. */
export function ListHeader({
  title,
  search,
  actions,
}: {
  title: string
  search: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-y-3 py-4">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <div className="flex flex-1 justify-center px-4">{search}</div>
      <div className="flex items-center gap-2">{actions}</div>
    </div>
  )
}
