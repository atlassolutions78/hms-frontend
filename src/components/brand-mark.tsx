import { Hospital } from "lucide-react"
import { cn } from "@/lib/utils"

/** The app's mark until HMS has a logo of its own: an icon on the gold
 *  brand tile. Swap the inside for an <img> once there's an asset. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex aspect-square shrink-0 items-center justify-center rounded-xl bg-brand-gold text-brand-900",
        className
      )}
    >
      <Hospital className="size-[55%]" strokeWidth={1.75} />
    </div>
  )
}

/** The ARC emblem (public/arc-logo.png), shown as drawn: no tile, no clipping. */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex aspect-square shrink-0 items-center justify-center",
        className
      )}
    >
      <img src="/arc-logo.png" alt="ARC" className="size-full object-contain" />
    </div>
  )
}
