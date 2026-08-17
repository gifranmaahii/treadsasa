"use client"

import { SessionProvider } from "next-auth/react"
import { ThemeProvider } from "@/components/ui/theme-provider"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "sonner"
import { ThreadsLinkSync } from "@/components/threads-link-sync"

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ThreadsLinkSync />
      <ThemeProvider defaultTheme="system" enableSystem>
        <TooltipProvider>
          {children}
          <Toaster
            position="bottom-right"
            richColors
            closeButton
            toastOptions={{
              className: "dark:bg-surface-800 dark:text-surface-50",
            }}
          />
        </TooltipProvider>
      </ThemeProvider>
    </SessionProvider>
  )
}
