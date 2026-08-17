"use client"

import { useEffect, useRef, useState } from "react"
import { Sidebar } from "@/components/shared/sidebar"
import { Header } from "@/components/shared/header"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"
import { AccountProvider } from "@/hooks/use-active-account"

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const drawerRef = useRef<HTMLDivElement>(null)

  // A11y drawer: tutup dengan Esc, scroll-lock body saat terbuka
  useEffect(() => {
    if (!sidebarOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSidebarOpen(false)
    }
    document.addEventListener("keydown", onKeyDown)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    // Pindah fokus ke drawer nav saat buka
    drawerRef.current?.focus()
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      document.body.style.overflow = prevOverflow
    }
  }, [sidebarOpen])

  return (
    <AccountProvider>
    <div className="flex min-h-screen bg-surface-50 dark:bg-surface-950">
      {/* Sidebar — desktop always visible */}
      <div className="hidden md:block">
        <Sidebar />
      </div>

      {/* Sidebar — mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 md:hidden"
          onClick={() => setSidebarOpen(false)}
        >
          <div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            tabIndex={-1}
            className="h-full w-64"
            onClick={(e) => e.stopPropagation()}
          >
            <Sidebar />
          </div>
        </div>
      )}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col md:ml-64">
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <ScrollArea className="flex-1">
          <main className={cn(
            "container mx-auto p-6",
            "max-w-7xl",
          )}>
            {children}
          </main>
        </ScrollArea>
      </div>
    </div>
    </AccountProvider>
  )
}
