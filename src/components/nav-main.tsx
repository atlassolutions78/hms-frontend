import type { LucideIcon } from "lucide-react"
import { NavLink, useLocation } from "react-router"
import { useTranslation } from "react-i18next"
import type { Role } from "@/lib/auth"
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"

export type NavItem = {
  /** An i18n key, translated at render. */
  title: string
  url: string
  icon: LucideIcon
  /** Roles that see it. Unset: everyone. */
  roles?: readonly Role[]
  /** Planned for Phase 2 of the spec: tagged in the sidebar. */
  phase2?: boolean
}

/** Related links under one label. The first section has none. */
export type NavSection = {
  /** An i18n key, translated at render. */
  label?: string
  items: NavItem[]
}

/** The current page's link: a light highlight rather than a filled pill. */
const ACTIVE_ITEM =
  "font-normal data-active:bg-sidebar-foreground/10 data-active:font-medium data-active:text-sidebar-foreground"

/** The small "Phase 2" tag beside a planned page. */
function Phase2Tag() {
  const { t } = useTranslation()
  return (
    <span className="ml-auto rounded-full bg-sidebar-foreground/10 px-1.5 py-0.5 text-[10px] leading-none font-medium text-sidebar-foreground/70 group-data-[collapsible=icon]:hidden">
      {t("app.placeholder.phase2")}
    </span>
  )
}

export function NavMain({ sections }: { sections: NavSection[] }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const isPathActive = (url: string) =>
    pathname === url || pathname.startsWith(`${url}/`)

  return sections.map((section) => (
    <SidebarGroup key={section.label ?? "main"} className="py-1">
      {section.label && (
        <SidebarGroupLabel className="text-[11px] font-semibold tracking-wider text-sidebar-foreground/55 uppercase">
          {t(section.label)}
        </SidebarGroupLabel>
      )}
      <SidebarMenu>
        {section.items.map((item) => (
          <SidebarMenuItem key={item.url}>
            <SidebarMenuButton
              render={<NavLink to={item.url} />}
              isActive={isPathActive(item.url)}
              tooltip={t(item.title)}
              className={ACTIVE_ITEM}
            >
              <item.icon />
              <span>{t(item.title)}</span>
            </SidebarMenuButton>
            {item.phase2 && (
              <SidebarMenuBadge className="right-2">
                <Phase2Tag />
              </SidebarMenuBadge>
            )}
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  ))
}
