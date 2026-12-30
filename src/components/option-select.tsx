import { useMemo, useRef, useState, type ReactNode } from "react"
import { Check, ChevronDown, Clock, Search } from "lucide-react"
import { useTranslation } from "react-i18next"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { cn } from "@/lib/utils"

/** Lists longer than this get a search box. */
const SEARCH_FROM = 9

export type Option = { value: string; label: string }

/**
 * The shadcn select (as mms-frontend writes it) for a plain list of
 * options: shows the chosen option's label, or the placeholder while
 * nothing is chosen. An empty `value` means nothing chosen.
 */
export function OptionSelect({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  icon,
  className,
  "aria-label": ariaLabel,
}: {
  value: string
  onChange: (value: string) => void
  options: Option[]
  placeholder?: string
  disabled?: boolean
  /** Drawn before the label inside the trigger. */
  icon?: ReactNode
  className?: string
  "aria-label"?: string
}) {
  if (options.length >= SEARCH_FROM)
    return (
      <SearchSelect
        value={value}
        onChange={onChange}
        options={options}
        placeholder={placeholder}
        disabled={disabled}
        icon={icon}
        className={className}
        aria-label={ariaLabel}
      />
    )
  return (
    <Select
      value={value || null}
      onValueChange={(next) => onChange((next as string | null) ?? "")}
      disabled={disabled}
    >
      <SelectTrigger className={cn("w-full", className)} aria-label={ariaLabel}>
        {icon}
        <SelectValue placeholder={placeholder}>
          {(current: string | null) =>
            options.find((option) => option.value === current)?.label ??
            placeholder
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** OptionSelect for a long list: the same field, with a search box at the
 *  top of the list. Arrow keys move, Enter picks. */
function SearchSelect({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  icon,
  className,
  "aria-label": ariaLabel,
}: Parameters<typeof OptionSelect>[0]) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [active, setActive] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const selected = options.find((option) => option.value === value)
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q
      ? options.filter((option) => option.label.toLowerCase().includes(q))
      : options
  }, [options, search])

  const close = (next: boolean) => {
    setOpen(next)
    setSearch("")
    setActive(
      Math.max(
        0,
        options.findIndex((option) => option.value === value)
      )
    )
  }
  const choose = (option: Option) => {
    onChange(option.value)
    close(false)
  }
  const move = (step: number) => {
    const next = Math.min(Math.max(active + step, 0), filtered.length - 1)
    setActive(next)
    list.current
      ?.querySelector(`[data-index="${next}"]`)
      ?.scrollIntoView({ block: "nearest" })
  }

  return (
    <Popover open={open} onOpenChange={close}>
      <PopoverTrigger
        disabled={disabled}
        render={
          <Button
            type="button"
            variant="field"
            aria-label={ariaLabel}
            className={cn("w-full justify-between font-normal", className)}
          />
        }
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {icon}
          <span
            className={cn("truncate", !selected && "text-muted-foreground")}
          >
            {selected?.label ?? placeholder}
          </span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--anchor-width) max-w-(--available-width) min-w-56 gap-0 p-0"
      >
        <div className="border-b p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              aria-label={t("common.searchList")}
              placeholder={t("common.searchList")}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setActive(0)
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") move(1)
                else if (event.key === "ArrowUp") move(-1)
                else if (event.key === "Enter" && filtered[active])
                  choose(filtered[active])
                else return
                event.preventDefault()
              }}
              className="h-8 pl-8"
            />
          </div>
        </div>
        <div
          ref={list}
          role="listbox"
          aria-label={ariaLabel}
          className="max-h-64 overflow-y-auto p-1"
        >
          {filtered.length ? (
            filtered.map((option, index) => {
              const isSelected = option.value === value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-index={index}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(option)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-sm",
                    index === active && "bg-muted",
                    isSelected && "font-medium"
                  )}
                >
                  <span className="flex-1 truncate">{option.label}</span>
                  {isSelected && <Check className="size-3.5 shrink-0" />}
                </button>
              )
            })
          ) : (
            <p className="px-2 py-4 text-center text-sm text-muted-foreground">
              {t("common.noMatches")}
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** Every quarter hour from 05:00 to 22:00: a working day's possible
 *  start, end and break times. */
const TIMES = Array.from({ length: (22 - 5) * 4 + 1 }, (_, i) => {
  const minutes = 5 * 60 + i * 15
  const time = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
  return { value: time, label: time }
})

const NO_TIME = "none"

/** A time of day ("08:30"), picked from quarter hours. A saved time off
 *  the quarter hour is kept and listed too. With `noneLabel`, the time is
 *  optional: that choice comes first and gives "". */
export function TimeSelect({
  value,
  onChange,
  disabled,
  noneLabel,
  "aria-label": ariaLabel,
}: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  noneLabel?: string
  "aria-label"?: string
}) {
  const { t } = useTranslation()
  const times =
    value && !TIMES.some((time) => time.value === value)
      ? [...TIMES, { value, label: value }].sort((a, b) =>
          a.value.localeCompare(b.value)
        )
      : TIMES
  const options = noneLabel
    ? [{ value: NO_TIME, label: noneLabel }, ...times]
    : times
  return (
    <OptionSelect
      value={value || (noneLabel ? NO_TIME : "")}
      onChange={(next) => onChange(next === NO_TIME ? "" : next)}
      options={options}
      disabled={disabled}
      placeholder={t("common.time.pick")}
      icon={<Clock className="size-4 text-muted-foreground" />}
      aria-label={ariaLabel}
    />
  )
}
