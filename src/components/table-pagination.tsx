import type { ReactNode } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { PaginationState } from "@/components/use-paged-rows"

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100]

// Page numbers, with an ellipsis once there are more pages than fit: the first
// page, a window around the current one, and the last page.
function pageNumbers(page: number, pageCount: number): (number | "gap")[] {
  if (pageCount <= 5) {
    return Array.from({ length: pageCount }, (_, index) => index)
  }

  const pages = new Set([0, pageCount - 1, page])
  if (page - 1 > 0) pages.add(page - 1)
  if (page + 1 < pageCount - 1) pages.add(page + 1)

  const sorted = [...pages].sort((a, b) => a - b)
  const out: (number | "gap")[] = []
  sorted.forEach((value, index) => {
    if (index > 0 && value - (sorted[index - 1] as number) > 1) out.push("gap")
    out.push(value)
  })
  return out
}

export function TablePagination({
  page,
  pageCount,
  firstRow,
  lastRow,
  total,
  setPage,
  noun,
  nounPlural,
  pageSize,
  onPageSizeChange,
  selectedCount = 0,
  selectionActions,
}: Omit<PaginationState, "reset" | "pageSize" | "onPageSizeChange"> & {
  noun: string
  // Nouns whose plural isn't just an "s" ("eligible personnel") pass their own.
  nounPlural?: string
  // Pass both to let the reader change how many rows a page holds; omit them
  // and the control is hidden, which is how every existing call site behaves.
  pageSize?: number
  onPageSizeChange?: (pageSize: number) => void
  /** Rows ticked in a selectable table, shown after the range. */
  selectedCount?: number
  /** Actions on the ticked rows (Delete selected), beside the count. */
  selectionActions?: ReactNode
}) {
  const { t } = useTranslation()
  // "class" → "classes", "event" → "events". English words the count with
  // the noun; French counts rows without it.
  const plural =
    nounPlural ?? (/(s|x|ch|sh)$/.test(noun) ? `${noun}es` : `${noun}s`)
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="text-sm text-muted-foreground">
          {total === 0
            ? t("common.pagination.none", { noun: plural })
            : t("common.pagination.range", {
                first: firstRow,
                last: lastRow,
                total,
                noun: total === 1 ? noun : plural,
              })}
          {selectedCount > 0 && (
            <span className="font-medium text-foreground">
              {" "}
              · {t("common.pagination.selected", { count: selectedCount })}
            </span>
          )}
        </div>
        {selectedCount > 0 && selectionActions}
      </div>
      <div className="flex items-center gap-2">
        {pageSize !== undefined && onPageSizeChange && (
          <Select
            value={String(pageSize)}
            onValueChange={(value) => {
              onPageSizeChange(Number(value))
              setPage(0)
            }}
          >
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZE_OPTIONS.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {t("common.pagination.perPage", { count: size })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Button
          variant="outline"
          size="icon"
          onClick={() => setPage(page - 1)}
          disabled={page === 0}
        >
          <ChevronLeft className="h-4 w-4" />
          <span className="sr-only">{t("common.pagination.previous")}</span>
        </Button>
        {pageNumbers(page, pageCount).map((value, index) =>
          value === "gap" ? (
            <span
              key={`gap-${index}`}
              className="px-2 text-sm text-muted-foreground"
            >
              …
            </span>
          ) : (
            <Button
              key={value}
              variant={value === page ? "default" : "outline"}
              size="icon"
              onClick={() => setPage(value)}
            >
              {value + 1}
            </Button>
          )
        )}
        <Button
          variant="outline"
          size="icon"
          onClick={() => setPage(page + 1)}
          disabled={page >= pageCount - 1}
        >
          <ChevronRight className="h-4 w-4" />
          <span className="sr-only">{t("common.pagination.next")}</span>
        </Button>
      </div>
    </div>
  )
}
