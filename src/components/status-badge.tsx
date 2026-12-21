import type { ReactNode } from "react"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

// The soft status badge (as in mms-frontend): a tinted
// pill rather than a solid block of colour, so a table full of them stays
// readable. Every status badge in the app should be built on this rather
// than hand-rolling `bg-<colour>-500 text-white` per call site.
export type StatusTone =
  "emerald" | "blue" | "amber" | "red" | "violet" | "muted"

const TONE_CLASS: Record<StatusTone, string> = {
  emerald:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  blue: "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300",
  amber: "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300",
  red: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
  // Handed on elsewhere: a referred patient, say.
  violet:
    "bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300",
  // For statuses that carry no signal — "not started", "completed and
  // filed" — so they don't compete with the ones that need attention.
  muted: "bg-muted text-muted-foreground",
}

export function StatusBadge({
  tone = "muted",
  className,
  children,
}: {
  tone?: StatusTone
  className?: string
  children: ReactNode
}) {
  return (
    <Badge
      className={cn(
        "rounded-md border-transparent px-2",
        TONE_CLASS[tone],
        className
      )}
    >
      {children}
    </Badge>
  )
}
