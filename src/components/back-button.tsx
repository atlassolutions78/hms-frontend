import type { ReactNode } from "react"
import { Link } from "react-router"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"

/** The "← Back to …" above a detail page: the outline button mms uses,
 *  rather than bare grey text. */
export function BackButton({
  to,
  children,
  className,
}: {
  to: string
  children: ReactNode
  className?: string
}) {
  return (
    <Button
      variant="outline"
      nativeButton={false}
      render={<Link to={to} />}
      className={className ?? "w-fit"}
    >
      <ArrowLeft className="h-4 w-4" />
      {children}
    </Button>
  )
}
