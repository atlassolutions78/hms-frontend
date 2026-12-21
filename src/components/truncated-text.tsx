import { useRef, useState, type ReactNode } from "react"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

/**
 * Long text in a table cell, kept to one line and cut with "…". Hovering
 * shows the whole text in a tooltip — only when it was actually cut, so a
 * short value has no tooltip. The width it may take is `className`'s
 * (`max-w-60` unless given).
 */
export function TruncatedText({
  text,
  children,
  className,
  empty = "—",
}: {
  /** The full text, for the tooltip (and the cell, without children). */
  text: string | null | undefined
  /** What the cell shows, when it's more than the plain text. */
  children?: ReactNode
  className?: string
  /** Shown when there's no text: "—" for a cell, nothing (null) for a
   *  second line under a name. */
  empty?: ReactNode
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  if (!text) return <>{children ?? empty}</>

  return (
    <Tooltip
      open={open}
      onOpenChange={(next) => {
        const el = ref.current
        setOpen(next && !!el && el.scrollWidth > el.clientWidth)
      }}
    >
      <TooltipTrigger
        render={
          <span
            ref={ref}
            className={cn("block max-w-60 truncate", className)}
          />
        }
      >
        {children ?? text}
      </TooltipTrigger>
      <TooltipContent className="block break-words whitespace-normal">
        {text}
      </TooltipContent>
    </Tooltip>
  )
}
