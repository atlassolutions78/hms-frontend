import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router"
import { allPages } from "@/components/nav-items"
import { AuthProvider } from "@/components/auth-provider"
import { RequireRole } from "@/components/require-role"
import { AppLayout } from "@/layouts/app-layout"
import type { Role } from "@/lib/auth"
import { AuditPage } from "@/pages/admin/audit-page"
import { RolesPage } from "@/pages/admin/roles-page"
import SetPasswordPage from "@/pages/admin/set-password-page"
import { UserPage } from "@/pages/admin/user-page"
import { UsersPage } from "@/pages/admin/users-page"
import { AdmissionsPage } from "@/pages/care/admissions-page"
import { TriagePage } from "@/pages/care/triage-page"
import { EmergencyBoardPage } from "@/pages/care/emergency-board-page"
import { OpdPage } from "@/pages/care/opd-page"
import { StayPage } from "@/pages/care/stay-page"
import { WardSetupPage } from "@/pages/care/ward-setup-page"
import { WardsPage } from "@/pages/care/wards-page"
import { VisitPage } from "@/pages/care/visit-page"
import { BillPage } from "@/pages/billing/bill-page"
import { BillsPage } from "@/pages/billing/bills-page"
import { ClaimPage } from "@/pages/billing/claim-page"
import { PaymentsPage } from "@/pages/billing/payments-page"
import { PricesPage } from "@/pages/billing/prices-page"
import { ReportsPage } from "@/pages/billing/reports-page"
import { DepartmentsPage } from "@/pages/departments/departments-page"
import { DepartmentPage } from "@/pages/departments/department-page"
import { DashboardPage } from "@/pages/dashboard/index"
import { AppointmentsPage } from "@/pages/intake/intake-page"
import LoginPage from "@/pages/login"
import { PatientListPage } from "@/pages/patients/patient-list-page"
import { PatientProfilePage } from "@/pages/patients/patient-profile-page"
import { PlaceholderPage } from "@/pages/placeholder"
import { QueueDisplayPage } from "@/pages/queue/queue-display-page"
import { LabPage } from "@/pages/diagnostics/lab-page"
import { RadiologyPage } from "@/pages/diagnostics/radiology-page"
import { ResultsPage } from "@/pages/diagnostics/results-page"
import { DispensingPage } from "@/pages/pharmacy/dispensing-page"
import { PreparePage } from "@/pages/pharmacy/prepare-page"
import { StockPage } from "@/pages/pharmacy/stock-page"
import { QueuePage } from "@/pages/queue/queue-page"
import { SchedulesPage } from "@/pages/schedules/schedules-page"
import { EquipmentPage } from "@/pages/equipment/equipment-page"
import { GroupPage } from "@/pages/equipment/group-page"
import { StorePage } from "@/pages/stores/store-page"
import { RequestsPage } from "@/pages/stores/requests-page"
import { StoresPage } from "@/pages/stores/stores-page"

/** Who works the front desk. The API allows administrators and
 *  receptionists; doctors and nurses join once the backend has them. */
const FRONT_DESK: Role[] = ["admin", "reception", "doctor", "nurse"]

/** Pages with real screens. Every other sidebar page is a placeholder. */
const BUILT = [
  "/dashboard",
  "/patients",
  "/appointments",
  "/queue",
  "/triage",
  "/emergency",
  "/departments",
  "/opd",
  "/ipd/admissions",
  "/ipd/wards",
  "/laboratory",
  "/imaging",
  "/pharmacy/dispensing",
  "/pharmacy/stock",
  "/stores",
  "/supply-requests",
  "/equipment",
  "/admin/schedules",
  "/admin/users",
  "/admin/roles",
  "/admin/audit",
  "/billing/bills",
  "/billing/payments",
  "/billing/prices",
  "/reports",
]

const guarded = (element: React.ReactNode) => (
  <RequireRole roles={FRONT_DESK}>{element}</RequireRole>
)

/** Who sees the departments and their services. */
const DEPARTMENT_VIEWERS: Role[] = [
  "admin",
  "management",
  "doctor",
  "nurse",
  "reception",
]

/** Who looks after patients: doctors, nurses and administrators. */
const CARE: Role[] = ["admin", "doctor", "nurse"]
const labOnly = (element: React.ReactNode) => (
  <RequireRole roles={["admin", "lab"]}>{element}</RequireRole>
)

const pharmacyOnly = (element: React.ReactNode) => (
  <RequireRole roles={["admin", "pharmacist"]}>{element}</RequireRole>
)

/** The stores: administrators and the store managers. */
const storesOnly = (element: React.ReactNode) => (
  <RequireRole roles={["admin", "storekeeper"]}>{element}</RequireRole>
)

/** Who sees bills: the cashiers, the front desk and managers. */
const BILLS: Role[] = ["admin", "reception", "billing", "management"]
const billing = (roles: Role[], element: React.ReactNode) => (
  <RequireRole roles={roles}>{element}</RequireRole>
)

const adminOnly = (element: React.ReactNode) => (
  <RequireRole roles={["admin"]}>{element}</RequireRole>
)

const careOnly = (element: React.ReactNode) => (
  <RequireRole roles={CARE}>{element}</RequireRole>
)

/** /patients/:id/edit, an old link: the patient's page with the edit
 *  popup open. */
function EditRedirect() {
  const { id } = useParams()
  return <Navigate to={`/patients/${id}`} replace state={{ edit: true }} />
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        {/* A one-time link to choose a password: no sign-in. */}
        <Route path="/set-password/:token" element={<SetPasswordPage />} />
        {/* The waiting-room TV: full screen, without the app's frame. */}
        <Route
          path="/queue/display"
          element={<AuthProvider>{guarded(<QueueDisplayPage />)}</AuthProvider>}
        />
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />

          <Route path="/patients" element={guarded(<PatientListPage />)} />
          {/* Registering is a dialog on the Patients page now. */}
          <Route
            path="/patients/new"
            element={
              <Navigate to="/patients" replace state={{ register: true }} />
            }
          />
          <Route
            path="/patients/:id"
            element={guarded(<PatientProfilePage />)}
          />
          {/* Editing is a dialog on the patient's page now. */}
          <Route path="/patients/:id/edit" element={<EditRedirect />} />
          <Route path="/appointments" element={guarded(<AppointmentsPage />)} />
          <Route path="/queue" element={guarded(<QueuePage />)} />
          <Route
            path="/triage"
            element={
              <RequireRole roles={["admin", "nurse"]}>
                <TriagePage />
              </RequireRole>
            }
          />
          <Route
            path="/emergency"
            element={
              <RequireRole roles={["admin", "nurse", "doctor", "reception"]}>
                <EmergencyBoardPage />
              </RequireRole>
            }
          />
          <Route
            path="/departments"
            element={
              <RequireRole roles={DEPARTMENT_VIEWERS}>
                <DepartmentsPage />
              </RequireRole>
            }
          />
          <Route
            path="/departments/:code"
            element={
              <RequireRole roles={DEPARTMENT_VIEWERS}>
                <DepartmentPage />
              </RequireRole>
            }
          />
          <Route path="/opd" element={careOnly(<OpdPage />)} />
          <Route path="/opd/visits/:id" element={careOnly(<VisitPage />)} />
          <Route
            path="/ipd/admissions"
            element={careOnly(<AdmissionsPage />)}
          />
          <Route path="/ipd/stays/:id" element={careOnly(<StayPage />)} />
          <Route path="/ipd/wards" element={careOnly(<WardsPage />)} />
          <Route path="/laboratory" element={labOnly(<LabPage />)} />
          <Route path="/laboratory/:id" element={labOnly(<ResultsPage />)} />
          <Route path="/imaging" element={labOnly(<RadiologyPage />)} />
          <Route
            path="/radiology"
            element={<Navigate to="/imaging" replace />}
          />
          <Route
            path="/pharmacy/dispensing"
            element={pharmacyOnly(<DispensingPage />)}
          />
          <Route
            path="/pharmacy/dispensing/:id"
            element={pharmacyOnly(<PreparePage />)}
          />
          <Route path="/pharmacy/stock" element={pharmacyOnly(<StockPage />)} />
          <Route path="/stores" element={storesOnly(<StoresPage />)} />
          {/* Any department can ask the stores. */}
          <Route path="/supply-requests" element={<RequestsPage />} />
          <Route path="/stores/:store" element={storesOnly(<StorePage />)} />
          <Route path="/equipment" element={storesOnly(<EquipmentPage />)} />
          <Route path="/equipment/:group" element={storesOnly(<GroupPage />)} />
          {/* The old address, from when supplies were the pharmacy's. */}
          <Route
            path="/inventory"
            element={<Navigate to="/stores" replace />}
          />
          <Route
            path="/billing/bills"
            element={billing(BILLS, <BillsPage />)}
          />
          <Route
            path="/billing/bills/:id"
            element={billing(BILLS, <BillPage />)}
          />
          <Route
            path="/billing/claims/:insurer/:month"
            element={billing(BILLS, <ClaimPage />)}
          />
          <Route
            path="/billing/payments"
            element={billing(["admin", "billing"], <PaymentsPage />)}
          />
          <Route
            path="/billing/prices"
            element={billing(
              ["admin", "billing", "management"],
              <PricesPage />
            )}
          />
          <Route
            path="/reports"
            element={billing(
              ["admin", "billing", "management"],
              <ReportsPage />
            )}
          />
          <Route
            path="/ipd/wards/setup"
            element={
              <RequireRole roles={["admin"]}>
                <WardSetupPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin/schedules"
            element={
              <RequireRole roles={["admin"]}>
                <SchedulesPage />
              </RequireRole>
            }
          />
          <Route path="/admin/users" element={adminOnly(<UsersPage />)} />
          <Route path="/admin/users/:id" element={adminOnly(<UserPage />)} />
          <Route path="/admin/roles" element={adminOnly(<RolesPage />)} />
          <Route path="/admin/audit" element={adminOnly(<AuditPage />)} />

          {/* The rest of the sidebar, as placeholders until their screens
              are built: replace one route at a time. */}
          {allPages()
            .filter((page) => !BUILT.includes(page.url))
            .map((page) => (
              <Route
                key={page.url}
                path={page.url}
                element={
                  <RequireRole roles={page.roles}>
                    <PlaceholderPage
                      title={page.title}
                      icon={page.icon}
                      phase2={page.phase2}
                    />
                  </RequireRole>
                }
              />
            ))}
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
