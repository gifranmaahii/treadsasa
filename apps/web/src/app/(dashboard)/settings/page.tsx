"use client"

import { Suspense, useState, useEffect, useCallback } from "react"
import { useSession } from "next-auth/react"
import { useSearchParams } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useTheme } from "@/components/ui/theme-provider"
import type { ToneOption, LengthOption, ThemeMode, ThreadsAccount } from "@/types"
import {
  Link2,
  Unlink,
  Palette,
  Save,
  Loader2,
  CheckCircle2,
} from "lucide-react"
import { toast } from "sonner"
import { useActiveAccount } from "@/hooks/use-active-account"
import { apiClient, fetchAccounts, updateUserPreferences, deleteAccount } from "@/lib/api-client"

const toneOptions: { value: ToneOption; label: string }[] = [
  { value: "casual", label: "Casual" },
  { value: "professional", label: "Professional" },
  { value: "witty", label: "Witty" },
  { value: "inspirational", label: "Inspirational" },
  { value: "educational", label: "Educational" },
]

const lengthOptions: { value: LengthOption; label: string }[] = [
  { value: "short", label: "Short (< 100 chars)" },
  { value: "medium", label: "Medium (200-300 chars)" },
  { value: "long", label: "Long (400-500 chars)" },
]

const timezoneOptions = [
  "Asia/Jakarta",
  "Asia/Singapore",
  "Asia/Tokyo",
  "America/New_York",
  "America/Los_Angeles",
  "America/Chicago",
  "Europe/London",
  "Europe/Berlin",
  "Australia/Sydney",
  "Pacific/Auckland",
]

function SettingsContent() {
  const { theme, setTheme } = useTheme()
  const { refresh } = useActiveAccount()
  const { data: session } = useSession()
  const searchParams = useSearchParams()
  const [accounts, setAccounts] = useState<ThreadsAccount[]>([])
  const [accountsLoading, setAccountsLoading] = useState(true)
  const { status: sessionStatus } = useSession()
  const [defaultTone, setDefaultTone] = useState<ToneOption>("casual")
  const [defaultLength, setDefaultLength] = useState<LengthOption>("medium")
  const [timezone, setTimezone] = useState("Asia/Jakarta")
  const [saving, setSaving] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [disconnecting, setDisconnecting] = useState<string | null>(null)

  const handleConnect = useCallback(async () => {
    setConnecting(true)
    try {
      const res = await apiClient.get("/auth/threads")
      const { url } = res.data
      window.location.href = url
    } catch {
      toast.error("Failed to start OAuth connection")
      setConnecting(false)
    }
  }, [])

  useEffect(() => {
    const connected = searchParams.get("connected")
    const error = searchParams.get("error")

    if (connected === "1") {
      toast.success("Threads account connected!")
      refresh()
    }

    if (error) {
      const messages: Record<string, string> = {
        invalid_state: "OAuth session expired. Please try again.",
        oauth_failed: "Failed to connect Threads account. Please try again.",
        missing_params: "Invalid OAuth response from Meta.",
      }
      toast.error(messages[error] || "Failed to connect Threads account.")
    }
  }, [searchParams, refresh])

  useEffect(() => {
    if (sessionStatus === "loading") return // tunggu session siap → accessToken API ter-set (anti-race 401)
    let cancelled = false
    async function load() {
      setAccountsLoading(true)
      try {
        const data = await fetchAccounts()
        if (!cancelled) {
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
        }
      } catch {
        if (!cancelled) setAccounts([])
      } finally {
        if (!cancelled) setAccountsLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [sessionStatus])

  const handleSavePreferences = async () => {
    setSaving(true)
    try {
      await updateUserPreferences({
        defaultTone,
        defaultPostLength: defaultLength,
        timezone,
      })
      toast.success("Preferences saved!")
    } catch {
      toast.error("Failed to save preferences")
    } finally {
      setSaving(false)
    }
  }

  const handleDisconnectAccount = async (accountId: string) => {
    setDisconnecting(accountId)
    try {
      await deleteAccount(accountId)
      setAccounts((prev) => prev.filter((a) => a.id !== accountId))
      toast.success("Account disconnected")
      refresh()
    } catch {
      toast.error("Failed to disconnect account")
    } finally {
      setDisconnecting(null)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50">
          Settings
        </h1>
        <p className="text-sm text-surface-500">
          Manage your account, preferences, and connections
        </p>
      </div>

      <Tabs defaultValue="accounts">
        <TabsList>
          <TabsTrigger value="accounts">Accounts</TabsTrigger>
          <TabsTrigger value="preferences">Preferences</TabsTrigger>
          <TabsTrigger value="appearance">Appearance</TabsTrigger>
        </TabsList>

        <TabsContent value="accounts" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">
                Connected Accounts
              </CardTitle>
              <CardDescription>
                Manage your Threads by Meta accounts
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950">
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  <strong>Location tagging</strong> requires reconnecting your Threads account with updated OAuth scope. Click &quot;Connect another Threads account&quot; to re-authorize.
                </p>
              </div>
              {accountsLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-5 w-5 animate-spin text-surface-400" />
                </div>
              ) : accounts.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-8 text-center">
                  <p className="text-sm text-surface-500">
                    No accounts connected
                  </p>
                  <p className="text-xs text-surface-400">
                    Connect a Threads account to get started
                  </p>
                </div>
              ) : (
                accounts.map((account) => (
                  <div
                    key={account.id}
                    className="flex items-center justify-between rounded-lg border border-surface-200 p-4 dark:border-surface-800"
                  >
                    <div className="flex items-center gap-3">
                      <Avatar className="h-10 w-10">
                        <AvatarImage
                          src={account.threadsProfilePic ?? ""}
                          alt={account.threadsName}
                        />
                        <AvatarFallback className="bg-primary-100 text-primary-700 dark:bg-primary-900 dark:text-primary-300">
                          {account.threadsName.charAt(0)}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <p className="font-medium text-surface-900 dark:text-surface-50">
                          {account.threadsName}
                        </p>
                        <p className="text-xs text-surface-500">
                          @{account.threadsUsername}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge variant="success" className="gap-1">
                        <CheckCircle2 className="h-3 w-3" />
                        Connected
                      </Badge>
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-2 text-red-600 hover:text-red-700 dark:text-red-400"
                        onClick={() => handleDisconnectAccount(account.id)}
                        disabled={disconnecting === account.id}
                      >
                        {disconnecting === account.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Unlink className="h-4 w-4" />
                        )}
                        Disconnect
                      </Button>
                    </div>
                  </div>
                ))
              )}

              <Button
                variant="outline"
                className="w-full gap-2"
                onClick={handleConnect}
                disabled={connecting}
              >
                {connecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Link2 className="h-4 w-4" />
                )}
                Connect another Threads account
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="preferences" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">
                Content Preferences
              </CardTitle>
              <CardDescription>
                Set your default tone, post length, and timezone
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <label className="text-sm font-medium text-surface-700 dark:text-surface-300">
                  Default Tone
                </label>
                <Select
                  value={defaultTone}
                  onValueChange={(v) => setDefaultTone(v as ToneOption)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {toneOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-surface-400">
                  This will be preselected when generating AI content
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-surface-700 dark:text-surface-300">
                  Default Post Length
                </label>
                <Select
                  value={defaultLength}
                  onValueChange={(v) => setDefaultLength(v as LengthOption)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {lengthOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-surface-700 dark:text-surface-300">
                  Timezone
                </label>
                <Select value={timezone} onValueChange={setTimezone}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {timezoneOptions.map((tz) => (
                      <SelectItem key={tz} value={tz}>
                        {tz}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Separator />

              <Button
                onClick={handleSavePreferences}
                disabled={saving}
                className="gap-2"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save Preferences
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="appearance" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">
                Appearance
              </CardTitle>
              <CardDescription>
                Customize how ThreadSage looks for you
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-surface-200 p-4 dark:border-surface-800">
                <div className="flex items-center gap-3">
                  <Palette className="h-5 w-5 text-surface-400" />
                  <div>
                    <p className="text-sm font-medium text-surface-900 dark:text-surface-50">
                      Dark Mode
                    </p>
                    <p className="text-xs text-surface-500">
                      Toggle between light and dark themes
                    </p>
                  </div>
                </div>
                <Select
                  value={theme}
                  onValueChange={(v) => {
                    if (v === "light" || v === "dark" || v === "system") {
                      setTheme(v)
                    }
                  }}
                >
                  <SelectTrigger className="w-[140px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="light">Light</SelectItem>
                    <SelectItem value="dark">Dark</SelectItem>
                    <SelectItem value="system">System</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

export default function SettingsPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-surface-400" />
      </div>
    }>
      <SettingsContent />
    </Suspense>
  )
}
