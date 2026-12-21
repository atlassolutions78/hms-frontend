import { useState } from "react"
import { addMonths, addYears, format } from "date-fns"
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { cn } from "@/lib/utils"
import { useDateLocale } from "@/hooks/use-formatters"

const YEARS_PER_PAGE = 12

type View = "days" | "months" | "years"

/** A calendar that gets to a far-off date in three clicks instead of a long
 *  scroll: the heading opens a grid of years, a year opens its months, a
 *  month opens its days. For dates of birth and other dates years away. */
export function YearMonthCalendar({
  selected,
  onSelect,
  defaultMonth,
  fromYear,
  toYear,
  minDate,
  maxDate,
}: {
  selected?: Date
  onSelect: (day: Date | undefined) => void
  defaultMonth?: Date
  fromYear: number
  toYear: number
  minDate?: Date
  maxDate?: Date
}) {
  const { t } = useTranslation()
  const locale = useDateLocale()
  const clamp = (date: Date) => {
    const year = Math.min(Math.max(date.getFullYear(), fromYear), toYear)
    return new Date(year, year === date.getFullYear() ? date.getMonth() : 0)
  }
  const [month, setMonth] = useState(() =>
    clamp(selected ?? defaultMonth ?? new Date())
  )
  const [view, setView] = useState<View>("days")
  // The page of years in view: one that holds the shown year.
  const [pageStart, setPageStart] = useState(
    () =>
      month.getFullYear() -
      ((((month.getFullYear() - fromYear) % YEARS_PER_PAGE) + YEARS_PER_PAGE) %
        YEARS_PER_PAGE)
  )

  const year = month.getFullYear()
  const firstMonth = new Date(fromYear, 0)
  const lastMonth = new Date(toYear, 11)

  // A month (or year) can be picked if any day in it can be.
  const monthAllowed = (y: number, m: number) => {
    const start = new Date(y, m, 1)
    const end = new Date(y, m + 1, 0)
    return (
      (!minDate || end >= startOfDay(minDate)) && (!maxDate || start <= maxDate)
    )
  }
  const yearAllowed = (y: number) =>
    y >= fromYear &&
    y <= toYear &&
    Array.from({ length: 12 }, (_, m) => monthAllowed(y, m)).some(Boolean)

  const previous = {
    days: () => setMonth((m) => addMonths(m, -1)),
    months: () => setMonth((m) => addYears(m, -1)),
    years: () => setPageStart((p) => p - YEARS_PER_PAGE),
  }[view]
  const next = {
    days: () => setMonth((m) => addMonths(m, 1)),
    months: () => setMonth((m) => addYears(m, 1)),
    years: () => setPageStart((p) => p + YEARS_PER_PAGE),
  }[view]
  const canGoBack = {
    days: month > firstMonth,
    months: year > fromYear,
    years: pageStart > fromYear,
  }[view]
  const canGoOn = {
    days: month < lastMonth,
    months: year < toYear,
    years: pageStart + YEARS_PER_PAGE <= toYear,
  }[view]

  const heading = {
    days: format(month, "MMMM yyyy", { locale }),
    months: String(year),
    years: `${pageStart} – ${pageStart + YEARS_PER_PAGE - 1}`,
  }[view]

  const openYears = () => {
    setPageStart(
      year -
        ((((year - fromYear) % YEARS_PER_PAGE) + YEARS_PER_PAGE) %
          YEARS_PER_PAGE)
    )
    setView("years")
  }

  // `active`: the picked date's. `current`: where you're browsing from,
  // marked quietly so you can see where you are.
  const cell = (active: boolean, current = false) =>
    cn(
      "h-9 rounded-md text-sm transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40",
      current && !active && "bg-muted font-medium",
      active && "bg-primary text-primary-foreground hover:bg-primary/90"
    )

  return (
    <div className="w-[15.5rem] p-2">
      <div className="mb-2 flex items-center justify-between gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={previous}
          disabled={!canGoBack}
          aria-label={t("common.previous")}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="font-medium"
          // Days → years (the far jump); months → back to years.
          onClick={view === "years" ? () => setView("days") : openYears}
          aria-label={
            view === "years"
              ? t("common.date.backToDays")
              : t("common.date.chooseYear")
          }
        >
          {heading}
          <ChevronDown
            className={cn(
              "ml-1 h-3.5 w-3.5 text-muted-foreground transition-transform",
              view === "years" && "rotate-180"
            )}
          />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={next}
          disabled={!canGoOn}
          aria-label={t("common.next")}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {view === "years" && (
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: YEARS_PER_PAGE }, (_, i) => pageStart + i).map(
            (y) => (
              <button
                key={y}
                type="button"
                disabled={!yearAllowed(y)}
                className={cell(
                  y === (selected?.getFullYear() ?? -1),
                  !selected && y === year
                )}
                onClick={() => {
                  setMonth(new Date(y, month.getMonth()))
                  setView("months")
                }}
              >
                {y}
              </button>
            )
          )}
        </div>
      )}

      {view === "months" && (
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: 12 }, (_, m) => m).map((m) => (
            <button
              key={m}
              type="button"
              disabled={!monthAllowed(year, m)}
              className={cell(
                selected?.getFullYear() === year && selected.getMonth() === m
              )}
              onClick={() => {
                setMonth(new Date(year, m))
                setView("days")
              }}
            >
              {format(new Date(year, m), "MMM", { locale })}
            </button>
          ))}
        </div>
      )}

      {view === "days" && (
        <Calendar
          mode="single"
          className="w-full p-0 [--cell-size:--spacing(8)]"
          classNames={{ month_caption: "hidden", root: "w-full" }}
          hideNavigation
          month={month}
          onMonthChange={setMonth}
          selected={selected}
          onSelect={onSelect}
          startMonth={firstMonth}
          endMonth={lastMonth}
          disabled={[
            ...(minDate ? [{ before: minDate }] : []),
            ...(maxDate ? [{ after: maxDate }] : []),
          ]}
        />
      )}
    </div>
  )
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}
