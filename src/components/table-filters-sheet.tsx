import { useState, type ReactNode } from "react"
import { Filter } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"

/** A table's Filters button, and the panel it slides in from the right —
 *  as in mms-frontend. The filters are the caller's
 *  controlled state, so a change applies to the table as it's made; the
 *  footer resets them or closes the panel. */
export function TableFiltersSheet({
  activeCount,
  onClear,
  title,
  description,
  children,
}: {
  activeCount: number
  onClear: () => void
  title?: string
  description?: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Filter className="mr-2 h-4 w-4" />
        {t("common.filters")}
        {activeCount > 0 && (
          <span className="ml-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-medium text-primary-foreground">
            {activeCount}
          </span>
        )}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full gap-0 data-[side=right]:sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-xl">
              {title ?? t("common.filters")}
            </SheetTitle>
            <SheetDescription>
              {description ?? t("common.filtersDescription")}
            </SheetDescription>
          </SheetHeader>
          <div className="flex-1 space-y-5 overflow-y-auto px-4 pb-4">
            {children}
          </div>
          <SheetFooter className="grid grid-cols-2 gap-3 border-t">
            <Button
              variant="outline"
              onClick={onClear}
              disabled={activeCount === 0}
            >
              {t("common.resetFilters")}
            </Button>
            <Button onClick={() => setOpen(false)}>{t("common.done")}</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  )
}
