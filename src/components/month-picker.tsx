import { useState } from "react"
import { format, parse } from "date-fns"
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useDateLocale } from "@/hooks/use-formatters"
import { cn } from "@/lib/utils"

/** Picks a month, such as a batch's expiry. The value is "yyyy-MM". */
export function MonthPicker({
  value,
  onChange,
  fromYear,
  toYear,
  className,
  "aria-label": ariaLabel,
}: {
  value: string
  onChange: (value: string) => void
  fromYear: number
  toYear: number
  className?: string
  "aria-label"?: string
}) {
  const { t } = useTranslation()
  const locale = useDateLocale()
  const [open, setOpen] = useState(false)
  const date = value ? parse(value, "yyyy-MM", new Date()) : undefined
  const valid = date && !isNaN(date.getTime())
  const [year, setYear] = useState(
    valid ? date.getFullYear() : new Date().getFullYear()
  )
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="field"
            aria-label={ariaLabel}
            className={cn(
              "w-full min-w-0 justify-start text-left font-normal",
              !valid && "text-muted-foreground",
              className
            )}
          />
        }
      >
        <CalendarIcon className="mr-2 h-4 w-4" />
        <span className="truncate">
          {valid
            ? format(date, "MMM yyyy", { locale })
            : t("common.date.pickMonth")}
        </span>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3" align="start">
        <div className="mb-2 flex items-center justify-between">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("common.previous")}
            disabled={year <= fromYear}
            onClick={() => setYear((y) => y - 1)}
          >
            <ChevronLeft />
          </Button>
          <span className="text-sm font-semibold">{year}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("common.next")}
            disabled={year >= toYear}
            onClick={() => setYear((y) => y + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: 12 }, (_, m) => {
            const month = new Date(year, m)
            const id = format(month, "yyyy-MM")
            return (
              <Button
                key={id}
                variant={id === value ? "default" : "ghost"}
                size="sm"
                className="capitalize"
                onClick={() => {
                  onChange(id)
                  setOpen(false)
                }}
              >
                {format(month, "MMM", { locale })}
              </Button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
