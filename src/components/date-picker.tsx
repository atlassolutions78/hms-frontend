import { format, parse } from "date-fns"
import { useTranslation } from "react-i18next"
import { useDateLocale } from "@/hooks/use-formatters"
import { CalendarIcon, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { YearMonthCalendar } from "@/components/year-month-calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { useState } from "react"

interface DatePickerProps {
  value?: string
  onChange?: (value: string) => void
  placeholder?: string
  disabled?: boolean
  /** "dropdown" lets the user jump straight to a year and month — the
   *  heading opens a grid of years — instead of paging with the arrows. */
  captionLayout?: "label" | "dropdown"
  fromYear?: number
  toYear?: number
  /** Days strictly before this one can't be picked — e.g. today, when the
   *  date being chosen can't be in the past (a new leave request's dates).
   *  The already-selected value still displays even if it predates this,
   *  so editing an existing record with an older date is unaffected. */
  minDate?: Date
  /** Days strictly after this one can't be picked — e.g. today, for a date
   *  of birth. */
  maxDate?: Date
  /** The month shown when there's no value yet — today otherwise. */
  defaultMonth?: Date
  /** A date that can be years away, set up in one word — the year grid,
   *  with a sensible span. Explicit props above still win.
   *  - "birth": the last 80 years, nothing in the future, opening around a
   *    typical age (25).
   *  - "past": a date in someone's record — commission, enlistment,
   *    joining — over the last 60 years, nothing in the future.
   *  - "career": 60 years back to 40 ahead, e.g. a retirement date. */
  range?: DateRange
  /** Shows a × to empty an optional date — onChange gets "". */
  clearable?: boolean
}

type DateRange = "birth" | "past" | "career"

function rangeDefaults(range: DateRange | undefined) {
  if (!range) return {}
  const year = new Date().getFullYear()
  const today = new Date()
  return {
    birth: {
      fromYear: year - 80,
      toYear: year,
      maxDate: today,
      defaultMonth: new Date(year - 25, 0),
    },
    past: { fromYear: year - 60, toYear: year, maxDate: today },
    career: { fromYear: year - 60, toYear: year + 40 },
  }[range]
}

export function DatePicker({
  range,
  clearable = false,
  ...props
}: DatePickerProps) {
  const {
    value,
    onChange,
    placeholder,
    disabled,
    captionLayout = range ? "dropdown" : "label",
    fromYear,
    toYear,
    minDate,
    maxDate,
    defaultMonth,
  } = { ...rangeDefaults(range), ...definedOnly(props) }
  const { t } = useTranslation()
  const locale = useDateLocale()
  const [open, setOpen] = useState(false)

  const date = value ? parse(value, "yyyy-MM-dd", new Date()) : undefined
  const isValidDate = date && !isNaN(date.getTime())
  const currentYear = new Date().getFullYear()

  const select = (day: Date | undefined) => {
    if (day) onChange?.(format(day, "yyyy-MM-dd"))
    setOpen(false)
  }

  const showClear = clearable && isValidDate && !disabled

  const picker = (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="field"
            disabled={disabled}
            className={cn(
              "w-full min-w-0 justify-start text-left font-normal",
              !isValidDate && "text-muted-foreground",
              showClear && "pr-9"
            )}
          />
        }
      >
        <CalendarIcon className="mr-2 h-4 w-4" />
        <span className="truncate">
          {isValidDate
            ? format(date, "dd MMM yyyy", { locale })
            : (placeholder ?? t("common.date.pick"))}
        </span>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        {captionLayout === "dropdown" ? (
          <YearMonthCalendar
            selected={isValidDate ? date : undefined}
            onSelect={select}
            defaultMonth={defaultMonth ?? minDate}
            fromYear={fromYear ?? currentYear - 80}
            toYear={toYear ?? currentYear}
            minDate={minDate}
            maxDate={maxDate}
          />
        ) : (
          <Calendar
            mode="single"
            selected={isValidDate ? date : undefined}
            onSelect={select}
            defaultMonth={isValidDate ? date : (defaultMonth ?? minDate)}
            disabled={[
              ...(minDate ? [{ before: minDate }] : []),
              ...(maxDate ? [{ after: maxDate }] : []),
            ]}
          />
        )}
      </PopoverContent>
    </Popover>
  )

  if (!clearable) return picker
  return (
    <div className="relative">
      {picker}
      {showClear && (
        <button
          type="button"
          aria-label={t("common.date.clear")}
          className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-muted-foreground hover:text-foreground"
          onClick={() => onChange?.("")}
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}

/** Leaves out props passed as undefined, so they don't hide a default. */
function definedOnly<T extends object>(props: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(props).filter(([, value]) => value !== undefined)
  ) as Partial<T>
}
