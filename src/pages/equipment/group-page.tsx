import { useState } from "react"
import { useParams } from "react-router"
import { useQueryClient } from "@tanstack/react-query"
import { Pencil, Search, X } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { BackButton } from "@/components/back-button"
import { ErrorNote } from "@/components/field"
import { ProgressBar } from "@/components/progress-bar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import {
  AREAS,
  CONDITIONS,
  PLACE_AREA,
  isEquipmentGroup,
  type Condition,
  type EquipmentGroup,
  type Place,
} from "@/lib/stores"
import { cn } from "@/lib/utils"
import { whenText } from "@/pages/pharmacy/pharmacy"
import {
  EQUIPMENT_KEYS,
  conditionChip,
  useEquipment,
  useMyEquipment,
  type EquipmentItem,
} from "./equipment"
import { EquipmentDialog } from "./equipment-dialog"

/** /equipment/:group: one group's equipment, for its manager only (the
 *  API refuses everyone else too). */
export function GroupPage() {
  const { t } = useTranslation()
  const { group } = useParams()
  const mine = useMyEquipment()
  usePageTitle(
    isEquipmentGroup(group) ? t(`equip.group.${group}`) : t("nav.equipment")
  )
  if (!isEquipmentGroup(group) || !mine.includes(group))
    return <ErrorNote>{t("equip.notYours")}</ErrorNote>
  return <Group key={group} group={group} several={mine.length > 1} />
}

function Group({
  group,
  several,
}: {
  group: EquipmentGroup
  several: boolean
}) {
  const { t } = useTranslation()
  const equipment = useEquipment(group)
  const [query, setQuery] = useState("")
  const [show, setShow] = useState<"all" | Condition>("all")
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<EquipmentItem>()
  const [view, setView] = useState<"list" | "area">("list")
  const [place, setPlace] = useState<Place>()

  if (equipment.error)
    return <ErrorNote>{errorText(equipment.error)}</ErrorNote>
  const all = equipment.data ?? []
  const q = query.trim().toLowerCase()
  const rows = all
    .filter((e) => !place || e.place === place)
    .filter((e) => show === "all" || e.condition === show)
    .filter(
      (e) =>
        !q ||
        [e.code, e.name, e.serial, t(`equip.place.${e.place}`)]
          .filter(Boolean)
          .some((text) => text!.toLowerCase().includes(q))
    )
  const count = (c: "all" | Condition) =>
    c === "all" ? all.length : all.filter((e) => e.condition === c).length

  return (
    <div className="flex flex-col gap-5">
      {several && (
        <BackButton to="/equipment">{t("equip.allGroups")}</BackButton>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">
            {t(`equip.what.${group}`)}
          </span>
          <h2 className="text-2xl font-semibold tracking-tight">
            {t(`equip.group.${group}`)}
          </h2>
        </div>
        <Button className="h-10 rounded-full" onClick={() => setAdding(true)}>
          {t("equip.form.addTitle")}
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-full bg-muted p-1">
          {(["list", "area"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => setView(value)}
              className={cn(
                "h-8 rounded-full px-3.5 text-sm transition-colors",
                view === value
                  ? "bg-card font-medium shadow-sm"
                  : "text-muted-foreground"
              )}
            >
              {t(value === "list" ? "equip.view.list" : "equip.view.byArea")}
            </button>
          ))}
        </div>
        <span className="text-sm text-muted-foreground">
          {t("equip.inUse")}:{" "}
          <b className="text-foreground tabular-nums">
            {all.filter((e) => e.place !== "store").length}
          </b>
          {" · "}
          {t("equip.remaining")}:{" "}
          <b className="text-foreground tabular-nums">
            {all.filter((e) => e.place === "store").length}
          </b>
        </span>
      </div>

      {view === "area" && (
        <ByArea
          items={all}
          onPick={(p) => {
            setPlace(p)
            setShow("all")
            setView("list")
          }}
        />
      )}

      {view === "list" && (
        <section className="flex flex-col gap-3.5 rounded-[20px] border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" className="flex flex-wrap gap-1.5">
              {(["all", ...CONDITIONS] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  role="tab"
                  aria-selected={show === c}
                  onClick={() => setShow(c)}
                  className={cn(
                    "h-9 rounded-full border px-3.5 text-[13px]",
                    show === c
                      ? "border-primary bg-primary font-medium text-primary-foreground"
                      : "bg-card hover:bg-muted/50"
                  )}
                >
                  {c === "all" ? t("equip.showAll") : t(`equip.condition.${c}`)}{" "}
                  <span className="tabular-nums opacity-70">{count(c)}</span>
                </button>
              ))}
              {place && (
                <button
                  type="button"
                  onClick={() => setPlace(undefined)}
                  className="flex h-9 items-center gap-1.5 rounded-full border border-primary px-3.5 text-[13px] font-medium"
                  aria-label={t("equip.clearFilter")}
                >
                  {t("equip.filteredBy", { place: t(`equip.place.${place}`) })}
                  <X className="size-3.5" />
                </button>
              )}
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder={t("equip.search")}
                aria-label={t("equip.search")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
          {equipment.isPending && <ProgressBar />}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] border-separate border-spacing-0 overflow-clip text-[13px]">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  {[
                    ["code", "w-[10%]"],
                    ["name", "w-[26%]"],
                    ["serial", "w-[17%]"],
                    ["place", "w-[16%]"],
                    ["condition", "w-[17%]"],
                    ["since", "w-[10%]"],
                  ].map(([key, width]) => (
                    <th
                      key={key}
                      scope="col"
                      className={cn(
                        "border-b bg-muted/30 px-3 py-2.5 font-medium",
                        width
                      )}
                    >
                      {t(`equip.col.${key}`)}
                    </th>
                  ))}
                  <th scope="col" className="w-[4%] border-b bg-muted/30">
                    <span className="sr-only">{t("equip.edit")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <Row key={e.id} item={e} onEdit={() => setEditing(e)} />
                ))}
              </tbody>
            </table>
          </div>
          {!equipment.isPending && !rows.length && (
            <p className="px-1 text-sm text-muted-foreground">
              {all.length ? t("equip.noMatch") : t("equip.empty")}
            </p>
          )}
        </section>
      )}

      {adding && (
        <EquipmentDialog group={group} onClose={() => setAdding(false)} />
      )}
      {editing && (
        <EquipmentDialog
          group={group}
          item={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </div>
  )
}

/** One piece of equipment; its condition changes right here. */
function Row({ item: e, onEdit }: { item: EquipmentItem; onEdit: () => void }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const [pending, setPending] = useState(false)

  async function setCondition(condition: string) {
    if (condition === e.condition) return
    setPending(true)
    try {
      await api(`equipment/${e.id}`, { condition }, "PATCH")
      for (const key of EQUIPMENT_KEYS)
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(
        t("equip.toast.condition", {
          code: e.code,
          condition: t(`equip.condition.${condition}`),
        })
      )
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <tr>
      <td className="border-b px-3 py-2.5 font-mono text-xs">{e.code}</td>
      <td className="border-b px-3 py-2.5 font-semibold">{e.name}</td>
      <td className="border-b px-3 py-2.5 text-muted-foreground">
        {e.serial ?? "—"}
      </td>
      <td className="border-b px-3 py-2.5">{t(`equip.place.${e.place}`)}</td>
      <td className="border-b px-3 py-1.5">
        <Select
          value={e.condition}
          onValueChange={(c) => void setCondition(String(c))}
          disabled={pending}
        >
          <SelectTrigger
            aria-label={t("equip.conditionOf", { code: e.code })}
            className="h-8 w-fit gap-1.5 border-transparent bg-transparent px-1 shadow-none hover:bg-muted/60"
          >
            <SelectValue>
              {(current: Condition) => (
                <span className={conditionChip(current)}>
                  {t(`equip.condition.${current}`)}
                </span>
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {CONDITIONS.map((c) => (
              <SelectItem key={c} value={c}>
                {t(`equip.condition.${c}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </td>
      <td
        className="border-b px-3 py-2.5 text-xs text-muted-foreground"
        title={t("equip.changedBy", { name: e.changedBy })}
      >
        {whenText(t, e.changedAt, i18n.language)}
      </td>
      <td className="border-b px-1 py-1.5 text-right">
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("equip.editOf", { code: e.code })}
          onClick={onEdit}
        >
          <Pencil className="size-4" />
        </Button>
      </td>
    </tr>
  )
}

/** Each department's equipment: what is in use there, place by place,
 *  and what is left in the central store. */
/** "Patient monitor ×2": the items of a list, by name. */
function byName(list: EquipmentItem[]) {
  const counts = new Map<string, number>()
  for (const e of list) counts.set(e.name, (counts.get(e.name) ?? 0) + 1)
  return [...counts].map(([name, count]) =>
    count > 1 ? `${name} ×${count}` : name
  )
}

/** How many names a cell shows before "more". */
const SHOWN = 2

/** The items in one state, by name; a long list opens in a popover. */
function NamesCell({ items }: { items: EquipmentItem[] }) {
  const { t } = useTranslation()
  if (!items.length) return <span className="text-muted-foreground">—</span>
  const names = byName(items)
  const hidden = names.length - SHOWN
  return (
    <div className="flex flex-col gap-0.5">
      {names.slice(0, SHOWN).map((name) => (
        <span key={name}>{name}</span>
      ))}
      {hidden > 0 && (
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                className="w-fit text-xs font-medium text-foreground underline-offset-2 hover:underline"
              />
            }
          >
            {t("equip.more", { count: hidden })}
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 gap-2 rounded-2xl p-4">
            <ul className="flex flex-col gap-1.5 text-[13px] text-foreground">
              {items.map((e) => (
                <li key={e.id} className="flex justify-between gap-3">
                  <span>{e.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {e.code} · {t(`equip.place.${e.place}`)}
                  </span>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}

function ByArea({
  items,
  onPick,
}: {
  items: EquipmentItem[]
  onPick: (place: Place) => void
}) {
  const { t } = useTranslation()
  const areas = AREAS.map((area) => {
    const here = items.filter((e) => PLACE_AREA[e.place] === area)
    const places = [...new Set(here.map((e) => e.place))]
    return { area, here, places }
  }).filter((a) => a.here.length > 0)

  return (
    <section className="overflow-x-auto rounded-[20px] border bg-card p-5">
      <table className="w-full min-w-[44rem] text-[13px]">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th scope="col" className="border-b px-3 py-2.5 font-medium">
              {t("equip.areaCol")}
            </th>
            {CONDITIONS.map((c) => (
              <th
                key={c}
                scope="col"
                className="border-b px-3 py-2.5 font-medium"
              >
                {t(`equip.condition.${c}`)}
              </th>
            ))}
            <th
              scope="col"
              className="border-b px-3 py-2.5 text-right font-medium"
            >
              {t("equip.total")}
            </th>
            <th scope="col" className="border-b px-3 py-2.5 font-medium">
              {t("equip.locations")}
            </th>
          </tr>
        </thead>
        <tbody>
          {areas.map(({ area, here, places }) => (
            <tr
              key={area}
              className={cn(area === "store" && "bg-muted/40 font-medium")}
            >
              <th
                scope="row"
                className="border-b px-3 py-3 text-left align-top font-medium"
              >
                {t(`equip.area.${area}`)}
              </th>
              {CONDITIONS.map((c) => (
                <td
                  key={c}
                  className={cn(
                    "border-b px-3 py-3 align-top",
                    c === "out" && "text-destructive"
                  )}
                >
                  <NamesCell items={here.filter((e) => e.condition === c)} />
                </td>
              ))}
              <td className="border-b px-3 py-3 text-right align-top font-semibold tabular-nums">
                {here.length}
              </td>
              <td className="border-b px-3 py-3 align-top">
                <div className="flex flex-wrap gap-1.5">
                  {places.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onPick(p)}
                      title={t("equip.showItems")}
                      className="rounded-full bg-muted px-2.5 py-1 text-xs hover:bg-accent"
                    >
                      {t(`equip.place.${p}`)}{" "}
                      <span className="tabular-nums opacity-70">
                        {here.filter((e) => e.place === p).length}
                      </span>
                    </button>
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
