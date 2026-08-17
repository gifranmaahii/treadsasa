"use client"

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from "react"
import { useSession } from "next-auth/react"
import { fetchAccounts } from "@/lib/api-client"
import type { ThreadsAccount } from "@/types"

interface ActiveAccountContextValue {
  accounts: ThreadsAccount[]
  activeAccount: ThreadsAccount | null
  setActiveAccountId: (id: string) => void
  dashboardScope: "all" | "account"
  setDashboardScope: (scope: "all" | "account") => void
  loading: boolean
  refresh: () => Promise<void>
}

const ActiveAccountContext = createContext<ActiveAccountContextValue>({
  accounts: [],
  activeAccount: null,
  setActiveAccountId: () => {},
  dashboardScope: "account",
  setDashboardScope: () => {},
  loading: true,
  refresh: async () => {},
})

const STORAGE_KEY = "threadsage_active_account_id"
const STORAGE_KEY_SCOPE = "threadsage_dashboard_scope"

export function AccountProvider({ children }: { children: ReactNode }) {
  const { data: session, status } = useSession()
  const [accounts, setAccounts] = useState<ThreadsAccount[]>([])
  const [activeAccountId, setActiveAccountIdState] = useState<string | null>(null)
  const [dashboardScope, setDashboardScopeState] = useState<"all" | "account">(() => {
    if (typeof window === "undefined") return "account"
    const saved = localStorage.getItem(STORAGE_KEY_SCOPE)
    return saved === "all" || saved === "account" ? saved : "account"
  })
  const [loading, setLoading] = useState(true)
  const fetchedRef = useRef(false)

  const scopeFromAccounts = useCallback((len: number) => {
    if (len <= 1) {
      if (typeof window !== "undefined") {
        localStorage.setItem(STORAGE_KEY_SCOPE, "account")
      }
      return "account" as const
    }
    return undefined
  }, [])

  const refresh = useCallback(async () => {
    fetchedRef.current = true
    try {
      const data = await fetchAccounts()
      const mapped: ThreadsAccount[] = (Array.isArray(data) ? data : []).map(
        (acc: Record<string, unknown>) => ({
          id: acc.id as string,
          threadsUserId: acc.providerAccountId as string,
          threadsUsername: (acc.threadsUsername as string) ?? "",
          threadsName: (acc.threadsName as string) ?? "",
          threadsProfilePic: (acc.threadsImage as string) ?? null,
          isActive: true,
          lastSyncedAt: (acc.updatedAt as string) ?? null,
          followerCount: (acc.threadsFollowerCount as number) ?? undefined,
        }),
      )
      setAccounts(mapped)
      const forced = scopeFromAccounts(mapped.length)
      if (forced) setDashboardScopeState(forced)
    } catch {
      setAccounts([])
      scopeFromAccounts(0)
    } finally {
      setLoading(false)
    }
  }, [scopeFromAccounts])

  useEffect(() => {
    if (status === "loading") return
    if (status !== "authenticated" || !session?.apiToken) {
      fetchedRef.current = false
      return
    }
    if (fetchedRef.current) return
    fetchedRef.current = true
    ;(async () => {
      try {
        const data = await fetchAccounts()
        const mapped: ThreadsAccount[] = (Array.isArray(data) ? data : []).map(
          (acc: Record<string, unknown>) => ({
            id: acc.id as string,
            threadsUserId: acc.providerAccountId as string,
            threadsUsername: (acc.threadsUsername as string) ?? "",
            threadsName: (acc.threadsName as string) ?? "",
            threadsProfilePic: (acc.threadsImage as string) ?? null,
            isActive: true,
            lastSyncedAt: (acc.updatedAt as string) ?? null,
            followerCount: (acc.threadsFollowerCount as number) ?? undefined,
          }),
        )
        setAccounts(mapped)
        const forced = scopeFromAccounts(mapped.length)
        if (forced) setDashboardScopeState(forced)
      } catch {
        setAccounts([])
        scopeFromAccounts(0)
      } finally {
        setLoading(false)
      }
    })()
  }, [status, session?.apiToken, scopeFromAccounts])

  const isAuthenticated = status === "authenticated" && !!session?.apiToken
  const stored = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null

  const effectiveAccounts = isAuthenticated ? accounts : []
  const effectiveLoading = status === "loading" || (isAuthenticated && loading)
  const effectiveActiveAccount = isAuthenticated
    ? accounts.find((a) => a.id === (activeAccountId ?? stored)) ?? accounts[0] ?? null
    : null

  const setActiveAccountId = useCallback((id: string) => {
    setActiveAccountIdState(id)
    setDashboardScopeState("account")
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, id)
      localStorage.setItem(STORAGE_KEY_SCOPE, "account")
    }
  }, [])

  const setDashboardScope = useCallback((scope: "all" | "account") => {
    setDashboardScopeState(scope)
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY_SCOPE, scope)
    }
  }, [])

  return (
    <ActiveAccountContext.Provider
      value={{
        accounts: effectiveAccounts,
        activeAccount: effectiveActiveAccount,
        setActiveAccountId,
        dashboardScope,
        setDashboardScope,
        loading: effectiveLoading,
        refresh,
      }}
    >
      {children}
    </ActiveAccountContext.Provider>
  )
}

export function useActiveAccount() {
  return useContext(ActiveAccountContext)
}
