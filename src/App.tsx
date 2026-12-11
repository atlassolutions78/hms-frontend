import { BrowserRouter, Route, Routes } from "react-router"

import { Button } from "@/components/ui/button"

function Home() {
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="flex max-w-md flex-col gap-3 text-center">
        <h1 className="text-2xl font-semibold">HMS</h1>
        <p className="text-sm text-muted-foreground">
          hms-frontend is ready. Start adding pages and components.
        </p>
        <Button className="mx-auto mt-2">Get started</Button>
      </div>
    </div>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
