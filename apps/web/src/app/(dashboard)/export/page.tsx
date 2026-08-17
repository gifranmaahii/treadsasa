"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Download, Loader2, FileDown } from "lucide-react"
import { toast } from "sonner"
import { useActiveAccount } from "@/hooks/use-active-account"
import { exportCsv } from "@/lib/api-client"

export default function ExportPage() {
  const { accounts, activeAccount, loading: accountsLoading } = useActiveAccount()
  const [selectedAccountId, setSelectedAccountId] = useState<string>("all")
  const [exporting, setExporting] = useState(false)

  const handleExport = async () => {
    setExporting(true)
    try {
      const blob = await exportCsv(
        selectedAccountId === "all" ? undefined : selectedAccountId,
      )
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `threadsage-export-${new Date().toISOString().split("T")[0]}.csv`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      window.URL.revokeObjectURL(url)
      toast.success("Export downloaded successfully")
    } catch {
      toast.error("Failed to export CSV")
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50">
          Export
        </h1>
        <p className="text-sm text-surface-500">
          Download your published posts and analytics as CSV
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">CSV Export</CardTitle>
          <CardDescription>
            Choose an account and download post data including views, likes,
            replies, and more
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {accountsLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-surface-400" />
            </div>
          ) : accounts.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <FileDown className="h-8 w-8 text-surface-300" />
              <p className="text-sm text-surface-500">
                No accounts connected
              </p>
              <p className="text-xs text-surface-400">
                Connect a Threads account in Settings to export data
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <label className="text-sm font-medium text-surface-700 dark:text-surface-300">
                  Account
                </label>
                <Select
                  value={selectedAccountId}
                  onValueChange={setSelectedAccountId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select account" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All accounts</SelectItem>
                    {accounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        @{acc.threadsUsername}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Button
                onClick={handleExport}
                disabled={exporting}
                className="gap-2"
              >
                {exporting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {exporting ? "Exporting..." : "Download CSV"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
