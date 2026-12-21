import { useEffect, useMemo, useState } from "react"
import { Link, useLocation, useNavigate } from "react-router"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import {
  type ColumnDef,
  type VisibilityState,
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from "@tanstack/react-table"
import { Eye, MoreHorizontal, Pencil, PlusCircle, Trash2 } from "lucide-react"
import { useTranslation } from "react-i18next"
import { ColumnVisibilityDropdown } from "@/components/column-visibility-dropdown"
import { DataTable, ListHeader } from "@/components/data-table"
import { DataTablePagination } from "@/components/data-table-pagination"
import { ErrorNote } from "@/components/field"
import { TableFiltersRow } from "@/components/table-filters-row"
import { TableFiltersSheet } from "@/components/table-filters-sheet"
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
import { useDebouncedValue } from "@/hooks/use-debounced-value"
import { api, errorText, type Patient } from "@/lib/hms-api"
import { usePageTitle } from "@/lib/page-title"
import {
  GENDERS,
  formatKigaliDate,
  fullName,
  patientNumber,
} from "@/lib/patients"
import { bloodGroupLabel, rankLabel } from "@/lib/roster"
import { DeletePatientDialog, useDeletePatient } from "./delete-patient"
import { EditPatientDialog } from "./edit-patient-dialog"
import { RegisterPatientDialog } from "./register-patient-dialog"

/** The gender filter: one of GENDERS, "none" for not recorded, or "ALL". */
type GenderFilter = (typeof GENDERS)[number] | "none" | "ALL"

// i18n keys, translated at render: the column picker's names.
const COLUMN_LABELS: Record<string, string> = {
  name: "patients.col.patient",
  serviceNumber: "roster.serviceNumber",
  number: "patients.col.number",
  unit: "roster.unit",
  bloodGroup: "roster.bloodGroup",
  sex: "patients.col.gender",
  phone: "patients.col.phone",
  createdAt: "patients.col.registered",
}

export function PatientListPage() {
  const { t } = useTranslation()
  usePageTitle(t("patients.title"))
  const navigate = useNavigate()
  const location = useLocation()
  const deletion = useDeletePatient()
  // The dashboard's Register Patient shortcut opens the dialog straight away.
  const [editing, setEditing] = useState<Patient>()
  const [registering, setRegistering] = useState(
    () => location.state?.register === true
  )
  useEffect(() => {
    if (location.state?.register) navigate(".", { replace: true, state: null })
  }, [location.state, navigate])
  const [search, setSearch] = useState("")
  const [gender, setGender] = useState<GenderFilter>("ALL")
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({})

  // The server searches (name, number, telephone, ID, date of birth), so the
  // search box asks it, a moment after the typing stops.
  const query = useDebouncedValue(search.trim())
  const patients = useQuery({
    queryKey: ["patients", query],
    queryFn: () => api<Patient[]>(`patients?q=${encodeURIComponent(query)}`),
    placeholderData: keepPreviousData,
  })

  const rows = useMemo(
    () =>
      (patients.data ?? []).filter((patient) =>
        gender === "ALL"
          ? true
          : gender === "none"
            ? !patient.sex
            : patient.sex === gender
      ),
    [patients.data, gender]
  )

  const columns = usePatientColumns({
    onEdit: setEditing,
    onDelete: deletion.ask,
  })

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onColumnVisibilityChange: setColumnVisibility,
    state: { columnVisibility },
    // A new search or filter starts again from the first page.
    autoResetPageIndex: true,
  })

  const columnLabels = Object.fromEntries(
    Object.entries(COLUMN_LABELS).map(([id, key]) => [id, t(key)])
  )

  return (
    <Card>
      <CardContent>
        <ListHeader
          title={t("patients.title")}
          search={
            <Input
              type="search"
              aria-label={t("patients.search")}
              placeholder={t("patients.searchPlaceholder")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              autoComplete="off"
              maxLength={150}
              className="max-w-sm"
            />
          }
          actions={
            <Button onClick={() => setRegistering(true)}>
              <PlusCircle className="mr-2 h-4 w-4" />
              {t("patients.register")}
            </Button>
          }
        />

        <TableFiltersRow className="py-2">
          <TableFiltersSheet
            activeCount={gender === "ALL" ? 0 : 1}
            onClear={() => setGender("ALL")}
          >
            <div className="space-y-1.5">
              <label className="text-sm font-medium">
                {t("patients.col.gender")}
              </label>
              <Select
                value={gender}
                onValueChange={(value) =>
                  setGender((value as GenderFilter | null) ?? "ALL")
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {(value: GenderFilter | null) =>
                      !value || value === "ALL"
                        ? t("patients.filters.allGenders")
                        : value === "none"
                          ? t("patients.gender.none")
                          : t(`patients.gender.${value}`)
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">
                    {t("patients.filters.allGenders")}
                  </SelectItem>
                  {GENDERS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {t(`patients.gender.${value}`)}
                    </SelectItem>
                  ))}
                  <SelectItem value="none">
                    {t("patients.gender.none")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </TableFiltersSheet>
          <ColumnVisibilityDropdown table={table} labels={columnLabels} />
        </TableFiltersRow>

        {deletion.error && <ErrorNote>{deletion.error}</ErrorNote>}
        {patients.error && <ErrorNote>{errorText(patients.error)}</ErrorNote>}

        <DataTable
          table={table}
          loading={patients.isPending}
          loadingText={t("patients.loading")}
          emptyText={
            query || gender !== "ALL"
              ? t("patients.noMatches")
              : t("patients.noneYet")
          }
          onRowClick={(patient) => navigate(`/patients/${patient.id}`)}
        />

        <DataTablePagination
          table={table}
          noun={t("patients.noun")}
          nounPlural={t("patients.nounPlural")}
        />
        {patients.data?.length === 100 && (
          <p className="text-xs text-muted-foreground">{t("patients.limit")}</p>
        )}

        <DeletePatientDialog deletion={deletion} />
        {editing && (
          <EditPatientDialog
            key={editing.id}
            patient={editing}
            onClose={() => setEditing(undefined)}
          />
        )}
        <RegisterPatientDialog
          open={registering}
          onOpenChange={setRegistering}
        />
      </CardContent>
    </Card>
  )
}

function usePatientColumns({
  onEdit,
  onDelete,
}: {
  onEdit: (patient: Patient) => void
  onDelete: (patient: Patient) => void
}): ColumnDef<Patient>[] {
  const { t } = useTranslation()
  const none = t("common.none")

  return [
    {
      id: "name",
      header: t("patients.col.patient"),
      cell: ({ row }) => (
        <Link
          to={`/patients/${row.original.id}`}
          className="font-medium text-primary hover:underline dark:text-foreground"
          onClick={(event) => event.stopPropagation()}
        >
          {[rankLabel(row.original.rank), fullName(row.original)]
            .filter(Boolean)
            .join(" ")}
        </Link>
      ),
      enableHiding: false,
    },
    {
      id: "serviceNumber",
      header: t("roster.serviceNumber"),
      cell: ({ row }) => (
        <span className="font-mono text-xs">
          {row.original.serviceNumber ?? none}
        </span>
      ),
    },
    {
      id: "number",
      header: t("patients.col.number"),
      cell: ({ row }) => (
        <span className="font-mono text-xs">
          {patientNumber(row.original.number)}
        </span>
      ),
    },
    {
      id: "unit",
      header: t("roster.unit"),
      cell: ({ row }) => row.original.unit ?? none,
    },
    {
      id: "bloodGroup",
      header: t("roster.bloodGroup"),
      cell: ({ row }) => bloodGroupLabel(row.original.bloodGroup) ?? none,
    },
    {
      id: "sex",
      header: t("patients.col.gender"),
      cell: ({ row }) =>
        row.original.sex ? t(`patients.gender.${row.original.sex}`) : none,
    },
    {
      id: "phone",
      header: t("patients.col.phone"),
      cell: ({ row }) => row.original.phone ?? none,
    },
    {
      id: "createdAt",
      header: t("patients.col.registered"),
      cell: ({ row }) => formatKigaliDate(row.original.createdAt),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      cell: ({ row }) => (
        <div className="flex justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("common.openMenu")}
                />
              }
            >
              <MoreHorizontal className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                render={<Link to={`/patients/${row.original.id}`} />}
              >
                <Eye className="mr-2 h-4 w-4" />
                {t("common.view")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onEdit(row.original)}>
                <Pencil className="mr-2 h-4 w-4" />
                {t("common.edit")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onDelete(row.original)}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                {t("common.delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
      enableHiding: false,
    },
  ]
}
