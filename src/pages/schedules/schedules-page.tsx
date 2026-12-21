import { useMemo, useState } from "react"
import {
  type ColumnDef,
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from "@tanstack/react-table"
import { useTranslation } from "react-i18next"
import { DataTable, ListHeader } from "@/components/data-table"
import { DataTablePagination } from "@/components/data-table-pagination"
import { ErrorNote } from "@/components/field"
import { StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { doctorName, useDoctors } from "@/lib/doctors"
import { errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { WEEKDAYS, type Doctor, type Schedule } from "@/lib/schedule"
import { ScheduleDialog } from "./schedule-dialog"

/** "Mon–Fri", or the days one by one: "Mon, Wed, Thu". */
function daysSummary(schedule: Schedule, short: (day: string) => string) {
  const on = WEEKDAYS.filter((day) => schedule.days[day])
  const weekdays = WEEKDAYS.slice(0, 5)
  if (on.length === 5 && weekdays.every((day) => on.includes(day)))
    return `${short("monday")}–${short("friday")}`
  return on.map(short).join(", ")
}

/** "08:00–16:00", or null when the days differ. */
function hoursSummary(schedule: Schedule) {
  const hours = WEEKDAYS.flatMap((day) => {
    const value = schedule.days[day]
    return value ? [`${value.from}–${value.to}`] : []
  })
  return new Set(hours).size === 1 ? hours[0] : null
}

/** /admin/schedules: when each doctor can be booked. Admins only. */
export function SchedulesPage() {
  const { t } = useTranslation()
  usePageTitle(t("schedules.title"))
  const doctors = useDoctors()
  const [search, setSearch] = useState("")
  const [editing, setEditing] = useState<Doctor>()

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (doctors.data ?? []).filter(
      (doctor) =>
        !needle ||
        [
          doctorName(doctor),
          doctor.serviceNumber,
          doctor.speciality ?? "",
          ...(doctor.schedule?.departments ?? []),
        ].some((text) => text.toLowerCase().includes(needle))
    )
  }, [doctors.data, search])

  const short = (day: string) => t(`schedules.dayShort.${day}`)
  const columns: ColumnDef<Doctor>[] = [
    {
      id: "doctor",
      header: t("schedules.col.doctor"),
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{doctorName(row.original)}</div>
          <div className="text-xs text-muted-foreground">
            {row.original.speciality}
          </div>
        </div>
      ),
    },
    {
      id: "serviceNumber",
      header: t("schedules.col.serviceNumber"),
      cell: ({ row }) => (
        <span className="font-mono text-xs">{row.original.serviceNumber}</span>
      ),
    },
    {
      id: "departments",
      header: t("schedules.col.departments"),
      cell: ({ row }) =>
        row.original.schedule ? (
          <div className="flex flex-wrap gap-1">
            {row.original.schedule.departments.map((name) => (
              <Badge key={name} variant="secondary">
                {name}
              </Badge>
            ))}
          </div>
        ) : (
          <span className="text-muted-foreground">{t("schedules.notSet")}</span>
        ),
    },
    {
      id: "days",
      header: t("schedules.col.days"),
      cell: ({ row }) =>
        row.original.schedule ? daysSummary(row.original.schedule, short) : "—",
    },
    {
      id: "hours",
      header: t("schedules.col.hours"),
      cell: ({ row }) =>
        row.original.schedule
          ? (hoursSummary(row.original.schedule) ?? t("schedules.varies"))
          : "—",
    },
    {
      id: "slot",
      header: t("schedules.col.slot"),
      cell: ({ row }) =>
        row.original.schedule
          ? t("schedules.minutes", {
              count: row.original.schedule.slotMinutes,
            })
          : "—",
    },
    {
      id: "status",
      header: t("schedules.col.status"),
      cell: ({ row }) =>
        row.original.schedule ? (
          <StatusBadge tone="emerald">
            {t("schedules.status.active")}
          </StatusBadge>
        ) : (
          <StatusBadge tone="amber">{t("schedules.status.none")}</StatusBadge>
        ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: ({ row }) => (
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setEditing(row.original)}
          >
            {row.original.schedule ? t("schedules.edit") : t("schedules.set")}
          </Button>
        </div>
      ),
    },
  ]

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: true,
  })

  return (
    <Card>
      <CardContent>
        <ListHeader
          title={t("schedules.title")}
          search={
            <Input
              type="search"
              aria-label={t("schedules.search")}
              placeholder={t("schedules.searchPlaceholder")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              autoComplete="off"
              className="max-w-sm"
            />
          }
        />
        <p className="-mt-2 mb-3 text-sm text-muted-foreground">
          {t("schedules.intro")}
        </p>
        {doctors.error && <ErrorNote>{errorText(doctors.error)}</ErrorNote>}
        <DataTable
          table={table}
          loading={doctors.isPending}
          loadingText={t("schedules.loading")}
          emptyText={search ? t("schedules.noMatches") : t("schedules.none")}
          onRowClick={setEditing}
        />
        <DataTablePagination
          table={table}
          noun={t("schedules.noun")}
          nounPlural={t("schedules.nounPlural")}
        />
        <p className="mt-2 text-xs text-muted-foreground">
          {t("schedules.footnote")}
        </p>
        {editing && (
          <ScheduleDialog
            key={editing.id}
            doctor={editing}
            onClose={() => setEditing(undefined)}
          />
        )}
      </CardContent>
    </Card>
  )
}
