import { useContext } from "react"
import { NavMain } from "@/components/nav-main"
import { navSectionsFor } from "@/components/nav-items"
import { TeamSwitcher } from "@/components/team-switcher"
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar"
import { AuthContext } from "@/lib/auth"

export function AppSidebar(props: React.ComponentProps<typeof Sidebar>) {
  const auth = useContext(AuthContext)

  return (
    <Sidebar collapsible="icon" {...props}>
      {/* As tall as the top bar, so their bottom borders meet in one
          line. */}
      <SidebarHeader className="h-16 justify-center border-b border-sidebar-border group-data-[collapsible=icon]:h-12">
        <TeamSwitcher />
      </SidebarHeader>
      <SidebarContent>
        <NavMain sections={navSectionsFor(auth)} />
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  )
}
