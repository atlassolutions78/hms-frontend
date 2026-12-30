import { Suspense, useContext } from "react"
import { Outlet } from "react-router"
import { ActAsBanner, ActAsPicker } from "@/components/act-as"
import { AppSidebar } from "@/components/app-sidebar"
import { AuthProvider } from "@/components/auth-provider"
import { HeaderUserMenu } from "@/components/header-user-menu"
import { LanguageSwitcher } from "@/components/language-switcher"
import { NotificationBell } from "@/components/notification-bell"
import { PageTitleProvider } from "@/components/page-title-provider"
import { ProgressBar } from "@/components/progress-bar"
import { SmallScreenNotice } from "@/components/small-screen-notice"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useIsMobile } from "@/hooks/use-mobile"
import { PageTitleContext } from "@/lib/page-title"

function HeaderTitle() {
  const ctx = useContext(PageTitleContext)
  if (!ctx?.title) return null
  return <h1 className="text-lg font-semibold tracking-tight">{ctx.title}</h1>
}

/** The signed-in frame: sidebar on the left, top bar with the page title,
 *  language, account and notifications, and the page below. */
export function AppLayout() {
  // A phone gets a notice instead of the app: HMS is made for a computer
  // or a tablet (the sign-in page, outside this shell, still works).
  const phone = useIsMobile()
  if (phone)
    return (
      <AuthProvider>
        <SmallScreenNotice />
      </AuthProvider>
    )
  return (
    <AuthProvider>
      <TooltipProvider>
        <PageTitleProvider>
          <SidebarProvider>
            <AppSidebar />
            <SidebarInset className="page-layout">
              <ActAsBanner />
              <header className="mb-6 flex h-16 shrink-0 items-center justify-between gap-2 border-b bg-card text-card-foreground transition-[width,height] ease-linear group-has-[[data-collapsible=icon]]/sidebar-wrapper:h-12">
                <div className="page-gutter flex items-center gap-2">
                  <SidebarTrigger className="-ml-1" />
                  <HeaderTitle />
                </div>
                <div className="page-gutter flex items-center gap-2">
                  <ActAsPicker />
                  <LanguageSwitcher />
                  <HeaderUserMenu />
                  <NotificationBell />
                </div>
              </header>
              <div className="page-gutter flex flex-1 flex-col gap-4 pb-4">
                <Suspense fallback={<ProgressBar />}>
                  <Outlet />
                </Suspense>
                <Toaster />
              </div>
            </SidebarInset>
          </SidebarProvider>
        </PageTitleProvider>
      </TooltipProvider>
    </AuthProvider>
  )
}
