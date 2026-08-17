"use client"

import { useSession, signOut } from "next-auth/react"
import { useTheme } from "@/components/ui/theme-provider"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Check,
  Moon,
  Sun,
  LogOut,
  Settings,
  ChevronDown,
  Menu,
} from "lucide-react"
import { useActiveAccount } from "@/hooks/use-active-account"

interface HeaderProps {
  onMenuClick?: () => void
}

export function Header({ onMenuClick }: HeaderProps) {
  const { data: session } = useSession()
  const { theme, setTheme } = useTheme()
  const { accounts, activeAccount, dashboardScope, setDashboardScope, setActiveAccountId } = useActiveAccount()
  const connected = accounts.length > 0
  const accountsCount = accounts.length

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-surface-200 bg-white/80 px-6 backdrop-blur-sm dark:border-surface-800 dark:bg-surface-950/80">
      {/* Mobile menu trigger */}
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        onClick={onMenuClick}
      >
        <Menu className="h-5 w-5" />
      </Button>

      {/* Spacer */}
      <div className="flex-1" />

      {/* Theme toggle */}
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        className="text-surface-500"
      >
        <Sun className="h-5 w-5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
        <Moon className="absolute h-5 w-5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
        <span className="sr-only">Toggle theme</span>
      </Button>

      {/* Account selector */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className="flex items-center gap-2 px-2"
          >
            {dashboardScope === "all" && accounts.length > 1 ? (
              <>
                <Avatar className="h-8 w-8 bg-primary/10">
                  <AvatarFallback className="text-xs font-semibold text-primary dark:text-primary-300">
                    A
                  </AvatarFallback>
                </Avatar>
                <div className="hidden text-left sm:block">
                  <p className="text-sm font-medium leading-tight text-surface-900 dark:text-surface-50">
                    All accounts
                  </p>
                  <p className="text-xs text-surface-500 dark:text-surface-400">
                    {connected
                      ? `${accountsCount} account${accountsCount > 1 ? "s" : ""} connected`
                      : "Not connected"}
                  </p>
                </div>
              </>
            ) : (
              <>
                <Avatar className="h-8 w-8">
                  <AvatarImage
                    src={activeAccount?.threadsProfilePic ?? ""}
                    alt={activeAccount?.threadsUsername ?? ""}
                  />
                  <AvatarFallback className="text-xs dark:text-surface-50">
                    {activeAccount?.threadsUsername?.charAt(0)?.toUpperCase() ?? "U"}
                  </AvatarFallback>
                </Avatar>
                <div className="hidden text-left sm:block">
                  <p className="text-sm font-medium leading-tight text-surface-900 dark:text-surface-50">
                    {activeAccount
                      ? `@${activeAccount.threadsUsername}`
                      : "No account"}
                  </p>
                  <p className="text-xs text-surface-500 dark:text-surface-400">
                    {connected
                      ? `${accountsCount} account${accountsCount > 1 ? "s" : ""} connected`
                      : "Not connected"}
                  </p>
                </div>
              </>
            )}
            <ChevronDown className="hidden h-4 w-4 text-surface-400 sm:block" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {connected && (
            <>
              <DropdownMenuLabel>Threads Accounts</DropdownMenuLabel>
              {accounts.length > 1 && (
                <DropdownMenuItem onClick={() => setDashboardScope("all")}>
                  <Check
                    className={`mr-2 h-4 w-4 shrink-0 text-surface-900 dark:text-surface-50 ${
                      dashboardScope === "all" ? "opacity-100" : "opacity-0"
                    }`}
                  />
                  All accounts
                </DropdownMenuItem>
              )}
              {accounts.map((account) => (
                <DropdownMenuItem
                  key={account.id}
                  onClick={() => setActiveAccountId(account.id)}
                >
                  <Check
                    className={`mr-2 h-4 w-4 shrink-0 text-surface-900 dark:text-surface-50 ${
                      dashboardScope === "account" &&
                      activeAccount?.id === account.id
                        ? "opacity-100"
                        : "opacity-0"
                    }`}
                  />
                  <Avatar className="mr-2 h-5 w-5">
                    <AvatarImage
                      src={account.threadsProfilePic ?? ""}
                      alt={account.threadsUsername}
                    />
                    <AvatarFallback className="text-[10px] dark:text-surface-50">
                      {account.threadsUsername?.charAt(0)?.toUpperCase() ?? "U"}
                    </AvatarFallback>
                  </Avatar>
                  <span className="flex-1">@{account.threadsUsername}</span>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onClick={() => (window.location.href = "/settings")}>
            <Settings className="mr-2 h-4 w-4 shrink-0" />
            Settings
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => signOut({ callbackUrl: "/login" })}>
            <LogOut className="mr-2 h-4 w-4 shrink-0" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  )
}
