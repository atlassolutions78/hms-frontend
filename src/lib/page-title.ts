import { createContext, useContext, useEffect } from "react"

export interface PageTitleContextProps {
  title: string
  setTitle: (title: string) => void
}

export const PageTitleContext = createContext<PageTitleContextProps | null>(
  null
)

/** Sets the title shown in the top bar while the page is open. */
export function usePageTitle(title: string) {
  const ctx = useContext(PageTitleContext)
  useEffect(() => {
    ctx?.setTitle(title)
  }, [ctx, title])
}
