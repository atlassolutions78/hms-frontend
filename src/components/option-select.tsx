import type { ReactNode } from "react"
import { Clock } from "lucide-react"
import { useTranslation } from "react-i18next"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"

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
