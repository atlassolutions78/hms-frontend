import { useMemo, useState } from "react"

/** The first of TablePagination's page sizes — every list opens on it. */
export const DEFAULT_PAGE_SIZE = 10

export interface PaginationState {
  page: number
  pageCount: number
  firstRow: number
  lastRow: number
  total: number
  setPage: (page: number) => void
  reset: () => void
  /** Rows per page, and how to change it — so a spread of this state into
   *  TablePagination shows its page-size selector. */
  pageSize: number
  onPageSizeChange?: (pageSize: number) => void
}

// Slices a list into pages and keeps the page in range when the list shrinks
// under the reader (a filter, a withdrawal, a removed row).
//
// The page size is the hook's own unless the caller passes one (a page that
// keeps it in its own state); either way the result carries it, so every
// list's pagination offers the same "10 / 25 / 50 / 100 per page" choice.
export function usePagedRows<T>(
  rows: T[],
  controlledPageSize?: number
): PaginationState & { pageRows: T[] } {
  const [page, setPage] = useState(0)
  const [ownPageSize, setOwnPageSize] = useState(DEFAULT_PAGE_SIZE)
  const pageSize = controlledPageSize ?? ownPageSize

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const safePage = Math.min(page, pageCount - 1)

  const pageRows = useMemo(
    () => rows.slice(safePage * pageSize, safePage * pageSize + pageSize),
    [rows, safePage, pageSize]
  )

  return {
    pageRows,
    page: safePage,
    pageCount,
    total: rows.length,
    firstRow: rows.length === 0 ? 0 : safePage * pageSize + 1,
    lastRow: Math.min(rows.length, (safePage + 1) * pageSize),
    setPage,
    reset: () => setPage(0),
    pageSize,
    // A caller that owns the size passes its own setter to TablePagination.
    onPageSizeChange:
      controlledPageSize === undefined ? setOwnPageSize : undefined,
  }
}
