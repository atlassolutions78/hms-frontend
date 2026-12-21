import type { ElementType, ReactNode } from "react"
import { cn } from "@/lib/utils"
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card"

export function SectionCard({
  icon: Icon,
  title,
  subtitle,
  action,
  badge,
  titleClassName,
  children,
}: {
  /** Omit for a heading that stands on its own. */
  icon?: ElementType
  title: string
  subtitle?: string
  action?: ReactNode
  /** Overrides the default small heading — a table that owns its page
   *  wants a bigger title than a card tucked into a column. */
  titleClassName?: string
  /** Sits beside the title — a chip naming what the section is scoped to. */
  badge?: ReactNode
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle
            className={cn(
              "flex items-center gap-2 text-sm font-semibold",
              titleClassName
            )}
          >
            {Icon && <Icon className="h-4 w-4" />}
            {title}
            {badge}
          </CardTitle>
          {subtitle && (
            <CardDescription className="text-xs">{subtitle}</CardDescription>
          )}
        </div>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}
