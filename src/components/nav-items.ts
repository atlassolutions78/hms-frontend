import {
  HeartPulse,
  Siren,
  BedDouble,
  Building2,
  CalendarClock,
  ClipboardList,
  CalendarCog,
  ChartColumn,
  FlaskConical,
  KeyRound,
  LayoutDashboard,
  ListOrdered,
  PackageOpen,
  Pill,
  Receipt,
  ScanLine,
  ScrollText,
  Tag,
  Stethoscope,
  UserCog,
  Users,
  Wallet,
  Warehouse,
  Wrench,
} from "lucide-react"
import type { NavItem, NavSection } from "@/components/nav-main"
import { hasRole, ROLES, type AuthContextProps } from "@/lib/auth"

/**
 * The whole sidebar, in order: flat links under section labels, with who
 * sees each link. Every page in src/App.tsx comes from this list, so a
 * module is added in one place. Roles follow the spec's table; Phase 2
 * pages are tagged.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    items: [
      {
        title: "nav.dashboard",
        url: "/dashboard",
        icon: LayoutDashboard,
        // A store manager's home is their store.
        roles: ROLES.filter((r) => r !== "storekeeper"),
      },
    ],
  },
  {
    label: "nav.section.frontDesk",
    items: [
      {
        title: "nav.patients",
        url: "/patients",
        icon: Users,
        roles: ["admin", "reception", "doctor", "nurse"],
      },
      {
        title: "nav.appointments.list",
        url: "/appointments",
        icon: CalendarClock,
        roles: ["admin", "reception", "doctor", "nurse"],
      },
      {
        title: "nav.appointments.queue",
        url: "/queue",
        icon: ListOrdered,
        roles: ["admin", "reception", "doctor", "nurse"],
      },
    ],
  },
  {
    label: "nav.section.care",
    items: [
      {
        title: "nav.departments",
        url: "/departments",
        icon: Building2,
        roles: ["admin", "management", "doctor", "nurse", "reception"],
      },
      {
        title: "nav.triage",
        url: "/triage",
        icon: HeartPulse,
        roles: ["admin", "nurse"],
      },
      {
        title: "nav.emergency",
        url: "/emergency",
        icon: Siren,
        roles: ["admin", "nurse", "doctor", "reception"],
      },
      {
        title: "nav.opd",
        url: "/opd",
        icon: Stethoscope,
        roles: ["admin", "doctor", "nurse"],
      },
      {
        title: "nav.ipd.admissions",
        url: "/ipd/admissions",
        icon: BedDouble,
        roles: ["admin", "doctor", "nurse"],
      },
      {
        title: "nav.ipd.wards",
        url: "/ipd/wards",
        icon: Building2,
        roles: ["admin", "doctor", "nurse"],
      },
    ],
  },
  {
    label: "nav.diagnostics",
    items: [
      {
        title: "nav.diagnostics.laboratory",
        url: "/laboratory",
        icon: FlaskConical,
        roles: ["admin", "lab"],
      },
      {
        title: "nav.diagnostics.radiology",
        url: "/imaging",
        icon: ScanLine,
        roles: ["admin", "lab"],
      },
    ],
  },
  {
    label: "nav.pharmacy",
    items: [
      {
        title: "nav.pharmacy.dispensing",
        url: "/pharmacy/dispensing",
        icon: Pill,
        roles: ["admin", "pharmacist"],
      },
      {
        title: "nav.pharmacy.stock",
        url: "/pharmacy/stock",
        icon: PackageOpen,
        roles: ["admin", "pharmacist"],
      },
    ],
  },
  {
    label: "nav.section.stores",
    items: [
      {
        title: "nav.requestSupplies",
        url: "/supply-requests",
        icon: ClipboardList,
        roles: ROLES,
      },
      {
        title: "nav.stores",
        url: "/stores",
        icon: Warehouse,
        roles: ["admin", "storekeeper"],
      },
      {
        title: "nav.equipment",
        url: "/equipment",
        icon: Wrench,
        roles: ["admin", "storekeeper"],
      },
    ],
  },
  {
    label: "nav.section.finance",
    items: [
      {
        title: "nav.billing.bills",
        url: "/billing/bills",
        icon: Receipt,
        roles: ["admin", "reception", "billing", "management"],
      },
      {
        title: "nav.billing.payments",
        url: "/billing/payments",
        icon: Wallet,
        roles: ["admin", "billing"],
      },
      {
        title: "nav.billing.prices",
        url: "/billing/prices",
        icon: Tag,
        roles: ["admin", "billing", "management"],
      },
      {
        title: "nav.reports",
        url: "/reports",
        icon: ChartColumn,
        roles: ["admin", "billing", "management"],
      },
    ],
  },
  {
    label: "nav.admin",
    items: [
      {
        title: "nav.admin.users",
        url: "/admin/users",
        icon: UserCog,
        roles: ["admin"],
      },
      {
        title: "nav.admin.schedules",
        url: "/admin/schedules",
        icon: CalendarCog,
        roles: ["admin"],
      },
      {
        title: "nav.admin.roles",
        url: "/admin/roles",
        icon: KeyRound,
        roles: ["admin"],
      },
      {
        title: "nav.admin.audit",
        url: "/admin/audit",
        icon: ScrollText,
        roles: ["admin"],
      },
    ],
  },
]

/** The sidebar as this user sees it: the links their role opens, and a
 *  section only when something in it is left. */
export function navSectionsFor(
  auth: Pick<AuthContextProps, "user"> | null | undefined
): NavSection[] {
  return NAV_SECTIONS.flatMap((section) => {
    const items = section.items.filter((item) => hasRole(auth, item.roles))
    return items.length ? [{ ...section, items }] : []
  })
}

/** Every page as one list: what App.tsx turns into routes. */
export function allPages(): NavItem[] {
  return NAV_SECTIONS.flatMap((section) => section.items)
}
