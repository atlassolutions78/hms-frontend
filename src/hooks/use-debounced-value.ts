import { useEffect, useState } from "react"

/** `value`, once it has stopped changing for `delay` ms: a search box that
 *  asks the server as you type, without asking on every key. */
export function useDebouncedValue<T>(value: T, delay = 250) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}
