export { cn } from "cn"

/** Two letters for an avatar, whatever the name's length: the first and
 *  last names' ("Jean Pierre Habimana" → "JH"), or one for a single name. */
export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return ""
  const first = words[0].charAt(0)
  const last = words.length > 1 ? words[words.length - 1].charAt(0) : ""
  return (first + last).toUpperCase()
}
