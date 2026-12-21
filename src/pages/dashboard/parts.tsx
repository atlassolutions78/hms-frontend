import type { ReactNode } from "react"
import { Link } from "react-router"
import { useTranslation } from "react-i18next"
import { cn } from "@/lib/utils"
import { greetingKey, todayLine } from "./dashboard"

/** The day, the greeting and the page's main buttons. */
export function Greeting({
  name,
  line,
  intro,
  actions,
}: {
  name: string
  /** Extra words after the date: departments, hours. */
  line?: string
  intro: string
  actions?: ReactNode
}) {
  const { t, i18n } = useTranslation()
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          {[todayLine(i18n.language), line].filter(Boolean).join(" · ")}
        </p>
        <h2 className="text-2xl font-semibold tracking-tight">
          {t(`dash.greeting.${greetingKey()}`, { name })}
        </h2>
        <p className="text-sm text-muted-foreground">{intro}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

/** One number at the top of the page. The dark one leads. */
export function Figure({
  label,
  value,
  of,
  sub,
  dark,
  alert,
}: {
  label: string
  value: string
  /** " of 58", after the number. */
  of?: string
  sub?: string
  dark?: boolean
  /** The line under the number is a warning. */
  alert?: boolean
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-[18px] p-4",
        dark
          ? "border-t-4 border-brand-gold bg-brand-700 text-brand-canvas"
          : "border bg-card"
      )}
    >
      <span
        className={cn(
          "text-xs",
          dark ? "text-brand-canvas/75" : "text-muted-foreground"
        )}
      >
        {label}
      </span>
      <span className="text-[26px] leading-tight font-semibold tabular-nums">
        {value}
        {of && (
          <span
            className={cn(
              "text-sm font-medium",
              dark ? "text-brand-canvas/75" : "text-muted-foreground"
            )}
          >
            {" "}
            {of}
          </span>
        )}
      </span>
      {sub && (
        <span
          className={cn(
            "text-xs",
            alert
              ? "font-medium text-destructive"
              : dark
                ? "text-brand-gold"
                : "text-muted-foreground"
          )}
        >
          {sub}
        </span>
      )}
    </div>
  )
}

/** A white card with a title and, on the right, a link or a note. */
export function Card({
  title,
  link,
  className,
  children,
}: {
  title: string
  link?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section
      className={cn(
        "flex flex-col gap-2 rounded-[18px] border bg-card px-5 py-4",
        className
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold">{title}</h3>
        {link}
      </div>
      {children}
    </section>
  )
}

export function CardLink({
  to,
  children,
}: {
  to: string
  children: ReactNode
}) {
  return (
    <Link
      to={to}
      className="text-xs font-medium text-brand-700 underline-offset-4 hover:underline dark:text-brand-200"
    >
      {children}
    </Link>
  )
}

/** "Being tested ........ 7". */
export function Row({
  label,
  value,
  alert,
}: {
  label: string
  value: number
  alert?: boolean
}) {
  return (
    <div className="flex justify-between gap-3 border-b py-2 last:border-0">
      <dt>{label}</dt>
      <dd
        className={cn(
          "font-semibold tabular-nums",
          alert && "text-destructive"
        )}
      >
        {value}
      </dd>
    </div>
  )
}
