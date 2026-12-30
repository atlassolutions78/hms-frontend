import { useMemo, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  type ColumnDef,
  type VisibilityState,
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from "@tanstack/react-table"
import {
  CalendarClock,
  Eye,
  LogIn,
  MoreHorizontal,
  PlusCircle,
  UserX,
  XCircle,
} from "lucide-react"
import type { ReactElement } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ColumnVisibilityDropdown } from "@/components/column-visibility-dropdown"
import { DataTable, ListHeader } from "@/components/data-table"
import { DataTablePagination } from "@/components/data-table-pagination"
import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog"
import { ErrorNote } from "@/components/field"
import { StatusBadge } from "@/components/status-badge"
import { TableFiltersRow } from "@/components/table-filters-row"
import { TableFiltersSheet } from "@/components/table-filters-sheet"
import { TruncatedText } from "@/components/truncated-text"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { api, errorText } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import { fullName, patientNumber, usePatient } from "@/lib/patients"
import { useDepartmentNames, unitLabel } from "@/lib/departments"
import {
  APPOINTMENT_STATUSES,
  STATUS_TONE,
  formatKigaliTime,
  type IntakeEntry,
} from "./intake"
import { AppointmentsCalendar, Segmented } from "./appointments-calendar"
import { IntakeFormDialog, type BookingPreset } from "./intake-form-dialog"

/** What the form dialog is open for: a new booking or check-in (maybe for
 *  a patient already chosen), or rescheduling an appointment. */
type DialogState = {
  key: string
  patient?: { id: string; name: string; number: number }
  editing?: IntakeEntry
  preset?: BookingPreset
}

/** Whether a scheduled appointment's time has come and gone. */
const isOverdue = (entry: IntakeEntry) =>
  entry.status === "scheduled" &&
  !!entry.startsAt &&
  new Date(entry.startsAt) <= new Date()

/** /appointments: the list and the calendar. Opened from a patient's
 *  record (?patient=…), the booking form opens for them. (The queue has
 *  its own page: src/pages/queue.) */
export function AppointmentsPage() {
  const departmentNames = useDepartmentNames()
  const { t } = useTranslation()
  usePageTitle(t("intake.appointments.title"))
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const patientId = searchParams.get("patient")

  const [search, setSearch] = useState("")
  const [department, setDepartment] = useState("ALL")
  const [status, setStatus] = useState("ALL")
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({})
  const [dialog, setDialog] = useState<DialogState>()
  const [cancelling, setCancelling] = useState<IntakeEntry>()
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<"list" | "calendar">("list")

  const entries = useQuery({
    queryKey: ["appointments"],
    queryFn: () => api<IntakeEntry[]>("appointments"),
  })

  // Opened from a patient's record: the form opens for them once they've
  // loaded (set while rendering, when they arrive, rather than in an effect).
  const patient = usePatient(patientId)
  const [openedFor, setOpenedFor] = useState<string | null>(null)
  if (patient.data && patientId && openedFor !== patientId) {
    setOpenedFor(patientId)
    setDialog({
      key: `new-${patientId}`,
      patient: {
        id: patient.data.id,
        name: fullName(patient.data),
        number: patient.data.number,
      },
    })
  }

  function closeDialog() {
    setDialog(undefined)
    if (patientId) setSearchParams({}, { replace: true })
  }

  async function act(path: string, success: string) {
    setBusy(true)
    try {
      await api(path, {})
      for (const key of ["appointments", "queue", "intake-history"])
        void queryClient.invalidateQueries({ queryKey: [key] })
      toast.success(success)
    } catch (cause) {
      toast.error(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  // Departments saved before the current list, so they can still be picked.
  const departments = useMemo(
    () => [
      ...departmentNames,
      ...new Set(
        entries.data
          ?.map((entry) => entry.department)
          .filter((name) => !departmentNames.includes(name))
      ),
    ],
    [entries.data, departmentNames]
  )

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (entries.data ?? []).filter(
      (entry) =>
        (department === "ALL" || entry.department === department) &&
        (status === "ALL" || entry.status === status) &&
        (!needle ||
          [
            entry.patientName,
            patientNumber(entry.patientNumber),
            entry.department,
            entry.doctorName ?? "",
            entry.reason ?? "",
          ].some((text) => text.toLowerCase().includes(needle)))
    )
  }, [entries.data, department, status, search])

  const actions: EntryActions = {
    busy,
    onCheckIn: (entry) =>
      void act(
        `appointments/${entry.id}/check-in`,
        t("intake.toast.checkedIn", { name: entry.patientName })
      ),
    onNoShow: (entry) =>
      void act(
        `appointments/${entry.id}/no-show`,
        t("intake.toast.noShow", { name: entry.patientName })
      ),
    onReschedule: (entry) =>
      setDialog({ key: `edit-${entry.id}`, editing: entry }),
    onCancel: setCancelling,
  }
  const columns = useAppointmentColumns(actions)

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onColumnVisibilityChange: setColumnVisibility,
    state: { columnVisibility },
    autoResetPageIndex: true,
  })

  const columnLabels: Record<string, string> = {
    department: t("intake.col.department"),
    doctor: t("intake.col.doctor"),
    time: t("intake.col.appointmentTime"),
    reason: t("intake.reason"),
    status: t("intake.col.status"),
  }
  const activeFilters = Number(department !== "ALL") + Number(status !== "ALL")

  return (
    <Card>
      <CardContent>
        <ListHeader
          title={t("intake.appointments.title")}
          search={
            <Input
              type="search"
              aria-label={t("intake.search")}
              placeholder={t("intake.searchPlaceholder")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              autoComplete="off"
              className="max-w-sm"
            />
          }
          actions={
            <>
              <Segmented
                label={t("intake.calendar.view")}
                value={view}
                onChange={(value) => setView(value as "list" | "calendar")}
                options={[
                  { value: "list", label: t("intake.calendar.list") },
                  { value: "calendar", label: t("intake.calendar.calendar") },
                ]}
              />
              <Button onClick={() => setDialog({ key: `new-${Date.now()}` })}>
                <PlusCircle className="mr-2 h-4 w-4" />
                {t("intake.form.book")}
              </Button>
            </>
          }
        />

        {view === "calendar" ? (
          <AppointmentsCalendar
            onBook={(preset) => setDialog({ key: `new-${Date.now()}`, preset })}
            menu={(entry, trigger) => (
              <EntryMenu entry={entry} trigger={trigger} actions={actions} />
            )}
          />
        ) : (
          <>
            <TableFiltersRow className="py-2">
              <TableFiltersSheet
                activeCount={activeFilters}
                onClear={() => {
                  setDepartment("ALL")
                  setStatus("ALL")
                }}
              >
                <FilterSelect
                  label={t("intake.department")}
                  value={department}
                  onChange={setDepartment}
                  allLabel={t("intake.allDepartments")}
                  options={departments.map((name) => ({
                    value: name,
                    label: unitLabel(name),
                  }))}
                />
                <FilterSelect
                  label={t("intake.col.status")}
                  value={status}
                  onChange={setStatus}
                  allLabel={t("intake.allStatuses")}
                  options={APPOINTMENT_STATUSES.map((value) => ({
                    value,
                    label: t(`intake.status.${value}`),
                  }))}
                />
              </TableFiltersSheet>
              <ColumnVisibilityDropdown table={table} labels={columnLabels} />
            </TableFiltersRow>

            {entries.error && <ErrorNote>{errorText(entries.error)}</ErrorNote>}
            {patientId && patient.error && (
              <ErrorNote>{errorText(patient.error)}</ErrorNote>
            )}

            <DataTable
              table={table}
              loading={entries.isPending}
              loadingText={t("intake.loading")}
              emptyText={
                search || activeFilters
                  ? t("intake.noMatches")
                  : t("intake.noAppointments")
              }
              onRowClick={(entry) => navigate(`/patients/${entry.patientId}`)}
            />

            <DataTablePagination
              table={table}
              noun={t("intake.appointments.noun")}
              nounPlural={t("intake.appointments.nounPlural")}
            />
            {entries.data?.length === 100 && (
              <p className="text-xs text-muted-foreground">
                {t("intake.limit")}
              </p>
            )}
          </>
        )}

        {dialog && (
          <IntakeFormDialog
            key={dialog.key}
            mode="appointments"
            open
            onOpenChange={(open) => !open && closeDialog()}
            patient={dialog.patient}
            editing={dialog.editing}
            preset={dialog.preset}
          />
        )}

        <DeleteConfirmationDialog
          open={!!cancelling}
          onOpenChange={(open) => !open && setCancelling(undefined)}
          onConfirm={() =>
            cancelling &&
            void act(
              `appointments/${cancelling.id}/cancel`,
              t("intake.toast.cancelled", { name: cancelling.patientName })
            )
          }
          title={t("intake.cancelAppointment")}
          description={t("intake.cancelBody", {
            name: cancelling?.patientName,
          })}
          confirmLabel={t("intake.confirmCancel")}
          dismissLabel={t("intake.keep")}
        />
      </CardContent>
    </Card>
  )
}

/** One select in the Filters panel, with an "All …" choice first. */
function FilterSelect({
  label,
  value,
  onChange,
  allLabel,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  allLabel: string
  options: { value: string; label: string }[]
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium">{label}</label>
      <Select value={value} onValueChange={(next) => onChange(next ?? "ALL")}>
        <SelectTrigger className="w-full">
          <SelectValue>
            {(current: string | null) =>
              !current || current === "ALL"
                ? allLabel
                : (options.find((option) => option.value === current)?.label ??
                  current)
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">{allLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** What a row's menu can do. */
type EntryActions = {
  busy: boolean
  onCheckIn: (entry: IntakeEntry) => void
  onNoShow: (entry: IntakeEntry) => void
  onReschedule: (entry: IntakeEntry) => void
  onCancel: (entry: IntakeEntry) => void
}

/** A row's (or a calendar booking's) menu. "Mark as no-show" shows once a
 *  scheduled appointment's time has passed. */
function EntryMenu({
  entry,
  trigger,
  actions,
}: {
  entry: IntakeEntry
  trigger: ReactElement
  actions: EntryActions
}) {
  const { t } = useTranslation()
  const open = entry.status === "scheduled"
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger} disabled={actions.busy} />
      <DropdownMenuContent align="end">
        <DropdownMenuItem render={<Link to={`/patients/${entry.patientId}`} />}>
          <Eye className="mr-2 h-4 w-4" />
          {t("intake.viewPatient")}
        </DropdownMenuItem>
        {open && (
          <>
            <DropdownMenuItem onClick={() => actions.onCheckIn(entry)}>
              <LogIn className="mr-2 h-4 w-4" />
              {t("intake.checkIn")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => actions.onReschedule(entry)}>
              <CalendarClock className="mr-2 h-4 w-4" />
              {t("intake.reschedule")}
            </DropdownMenuItem>
            {isOverdue(entry) && (
              <DropdownMenuItem
                variant="destructive"
                onClick={() => actions.onNoShow(entry)}
              >
                <UserX className="mr-2 h-4 w-4" />
                {t("intake.markNoShow")}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => actions.onCancel(entry)}
            >
              <XCircle className="mr-2 h-4 w-4" />
              {t("intake.cancelAppointmentAction")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function useAppointmentColumns(
  actions: EntryActions
): ColumnDef<IntakeEntry>[] {
  const { t } = useTranslation()
  return [
    {
      id: "patient",
      header: t("intake.col.patient"),
      cell: ({ row }) => (
        <div>
          <Link
            to={`/patients/${row.original.patientId}`}
            className="font-medium text-primary hover:underline dark:text-foreground"
            onClick={(event) => event.stopPropagation()}
          >
            {row.original.patientName}
          </Link>
          <div className="font-mono text-xs text-muted-foreground">
            {patientNumber(row.original.patientNumber)}
          </div>
        </div>
      ),
      enableHiding: false,
    },
    {
      id: "department",
      header: t("intake.col.department"),
      cell: ({ row }) => row.original.department,
    },
    {
      id: "doctor",
      header: t("intake.col.doctor"),
      cell: ({ row }) =>
        row.original.doctorName ?? (
          <span className="text-muted-foreground italic">
            {t("intake.anyDoctor")}
          </span>
        ),
    },
    {
      id: "time",
      header: t("intake.col.appointmentTime"),
      cell: ({ row }) => formatKigaliTime(row.original.startsAt ?? ""),
    },
    {
      id: "reason",
      header: t("intake.reason"),
      cell: ({ row }) => (
        <TruncatedText text={row.original.reason} className="max-w-56" />
      ),
    },
    {
      id: "status",
      header: t("intake.col.status"),
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <StatusBadge tone={STATUS_TONE[row.original.status]}>
            {t(`intake.status.${row.original.status}`, {
              defaultValue: row.original.status,
            })}
          </StatusBadge>
          {isOverdue(row.original) && (
            <span className="text-xs text-amber-700 dark:text-amber-400">
              {t("intake.overdue")}
            </span>
          )}
        </div>
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: ({ row }) => (
        <div className="flex justify-end">
          <EntryMenu
            entry={row.original}
            actions={actions}
            trigger={
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("common.openMenu")}
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            }
          />
        </div>
      ),
      enableHiding: false,
    },
  ]
}
