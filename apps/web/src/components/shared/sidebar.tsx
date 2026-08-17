"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import {
  LayoutDashboard,
  FileText,
  CalendarDays,
  Image,
  Settings,
  Sparkles,
  Download,
} from "lucide-react"

type NavItem = {
  href: string
  label: string
  icon: typeof LayoutDashboard
  badge?: string
}

const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Main",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/content", label: "Content Studio", icon: FileText, badge: "AI" },
      { href: "/calendar", label: "Calendar", icon: CalendarDays },
      { href: "/media", label: "Media Library", icon: Image },
    ],
  },
  {
    label: "Tools",
    items: [{ href: "/export", label: "Export", icon: Download }],
  },
  {
    label: "Account",
    items: [{ href: "/settings", label: "Settings", icon: Settings }],
  },
]

/** Active hanya saat path persis atau sub-path dari href (hindari mis-highlight). */
function isPathActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + "/")
}

export function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="fixed left-0 top-0 z-40 flex h-screen w-64 flex-col border-r border-surface-200 bg-white dark:border-surface-800 dark:bg-surface-950">
      {/* Logo */}
      <div className="flex h-16 items-center gap-3 border-b border-surface-200 px-6 dark:border-surface-800">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600">
          <Sparkles className="h-4 w-4 text-white" />
        </div>
        <span className="text-lg font-bold text-surface-900 dark:text-white">
          ThreadSage
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto p-4" aria-label="Main navigation">
        {navGroups.map((group) => (
          <div key={group.label}>
            <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-surface-400">
              {group.label}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const isActive = isPathActive(pathname, item.href)
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-primary-50 text-primary-700 dark:bg-primary-950 dark:text-primary-300"
                        : "text-surface-600 hover:bg-surface-100 hover:text-surface-900 dark:text-surface-400 dark:hover:bg-surface-800 dark:hover:text-surface-50",
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                    {item.badge && (
                      <span className="ml-auto rounded-full bg-primary-100 px-2 py-0.5 text-[10px] font-semibold text-primary-700 dark:bg-primary-900 dark:text-primary-300">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="border-t border-surface-200 p-4 dark:border-surface-800">
        <p className="text-center text-[10px] text-surface-400">
          ThreadSage · v1.0 · status: connected
        </p>
      </div>
    </aside>
  )
}
