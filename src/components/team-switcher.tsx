import { useTranslation } from "react-i18next"
import { BrandLogo } from "@/components/brand-mark"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"

export function TeamSwitcher() {
  const { t } = useTranslation()
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          size="lg"
          // The app's name, not a control: no hover or press highlight.
          className="cursor-default group-data-[collapsible=icon]:overflow-visible hover:bg-transparent hover:text-sidebar-foreground active:bg-transparent active:text-sidebar-foreground"
        >
          <BrandLogo className="size-10 group-data-[collapsible=icon]:size-8" />
          <div className="grid flex-1 text-left text-sm leading-tight">
            <span className="truncate font-medium">{t("app.name")}</span>
            <span className="truncate text-xs" title={t("app.subtitle")}>
              {t("app.subtitle")}
            </span>
          </div>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
