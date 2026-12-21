import { useMemo, useState } from "react"
import { Check, ChevronsUpDown, Search } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { nameWithRank, type RosterPerson } from "@/lib/roster"
import { cn } from "@/lib/utils"

/**
 * Picking a soldier from the military roster: a field that opens a search
 * by name or service number. mms-frontend's MilitaryCombobox, for HMS.
 */
export function RosterCombobox({
  value,
  onChange,
  people,
  placeholder,
  emptyText,
  unavailable,
}: {
  /** The chosen soldier's id, as a string ("" for none). */
  value: string
  onChange: (id: string) => void
  people: RosterPerson[]
  placeholder?: string
  /** Shown when there is nobody to offer. */
  emptyText?: string
  /** People listed but not offered: greyed, with why beside them. */
  unavailable?: Map<number, string>
}) {
  const { t } = useTranslation()
  placeholder ??= t("roster.search")
  emptyText ??= t("roster.none")
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const selected = people.find((person) => String(person.id) === value)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return people
    return people.filter(
      (person) =>
        person.name.toLowerCase().includes(q) ||
        person.serviceNumber.toLowerCase().includes(q)
    )
  }, [people, search])

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSearch("")
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="field"
            className="w-full justify-between font-normal"
          />
        }
      >
        <span
          className={cn(
            "min-w-0 truncate",
            !selected && "text-muted-foreground"
          )}
        >
          {selected
            ? `${nameWithRank(selected)} (${selected.serviceNumber})`
            : placeholder}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--anchor-width) max-w-(--available-width) min-w-[22rem] p-0"
      >
        <div className="border-b p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              placeholder={t("roster.search")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="h-8 pl-7"
            />
          </div>
        </div>
        <div className="max-h-64 min-h-0 flex-1 overflow-y-auto p-1">
          {filtered.length ? (
            filtered.map((person) => {
              const isSelected = value === String(person.id)
              const why = unavailable?.get(person.id)
              return (
                <button
                  key={person.id}
                  type="button"
                  disabled={why !== undefined}
                  onClick={() => {
                    onChange(String(person.id))
                    setOpen(false)
                    setSearch("")
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent",
                    isSelected && "bg-accent font-medium text-accent-foreground"
                  )}
                >
                  <span className="flex-1 truncate">
                    {nameWithRank(person)}{" "}
                    <span className="text-muted-foreground">
                      ({person.serviceNumber})
                    </span>
                  </span>
                  {why && (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {why}
                    </span>
                  )}
                  {isSelected && <Check className="size-3.5 shrink-0" />}
                </button>
              )
            })
          ) : (
            <p className="px-2 py-4 text-center text-sm text-muted-foreground">
              {search.trim() ? t("roster.noMatches") : emptyText}
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
