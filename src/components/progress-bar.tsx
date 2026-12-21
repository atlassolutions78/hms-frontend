import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"

interface ProgressBarProps {
  isLoading?: boolean
  color?: string
  height?: number
  zIndex?: number
}

export function ProgressBar({
  isLoading = true,
  color = "bg-primary",
  height = 5,
  zIndex = 50,
}: ProgressBarProps) {
  const [progress, setProgress] = useState(0)
  const [visible, setVisible] = useState(false)

  // Starting or finishing shows the bar / fills it at once — set while
  // rendering, when isLoading changes, rather than from the effect below,
  // which only runs the timers.
  const [seenLoading, setSeenLoading] = useState<boolean | null>(null)
  if (isLoading !== seenLoading) {
    setSeenLoading(isLoading)
    if (isLoading) setVisible(true)
    else setProgress(100)
  }

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>
    let timeout: ReturnType<typeof setTimeout>

    if (isLoading) {
      interval = setInterval(() => {
        setProgress((prev) => {
          const remaining = 100 - prev
          const increment = Math.max(0.1, remaining * 0.03)
          const nextProgress = prev + increment
          return nextProgress > 90 ? 90 : nextProgress
        })
      }, 100)
    } else {
      timeout = setTimeout(() => {
        setVisible(false)
        setTimeout(() => setProgress(0), 500)
      }, 700)
    }

    return () => {
      clearInterval(interval)
      clearTimeout(timeout)
    }
  }, [isLoading])

  return (
    <div
      className={cn(
        "fixed top-0 left-0 w-full transition-opacity duration-500",
        visible ? "opacity-100" : "opacity-0"
      )}
      style={{ height: `${height}px`, zIndex }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progress}
    >
      <div
        className={cn("h-full transition-all duration-300 ease-out", color)}
        style={{
          width: `${progress}%`,
          boxShadow: `0 0 8px 0 hsla(var(--primary) / 0.5)`,
          transition: "width 300ms cubic-bezier(0.4, 0, 0.2, 1)",
        }}
      />
    </div>
  )
}
