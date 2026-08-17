"use client"

import { Suspense, useEffect, useMemo } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Loader2 } from "lucide-react"

function CallbackContent() {
  const searchParams = useSearchParams()
  const router = useRouter()

  const { status, error } = useMemo(() => {
    const code = searchParams.get("code")
    const errorParam = searchParams.get("error")

    if (errorParam) {
      return {
        status: "error" as const,
        error:
          errorParam === "access_denied"
            ? "Access denied. Please try again."
            : `OAuth error: ${errorParam}`,
      }
    }

    if (!code) {
      return { status: "error" as const, error: "No authorization code received." }
    }

    return { status: "success" as const, error: "" }
  }, [searchParams])

  useEffect(() => {
    if (status === "success") {
      const timer = setTimeout(() => router.push("/dashboard"), 1500)
      return () => clearTimeout(timer)
    }
  }, [status, router])

  return (
    <CardContent className="flex flex-col items-center gap-4 text-center">
      {status === "success" && (
        <>
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-900 dark:text-emerald-400">
            ✓
          </div>
          <p className="text-sm text-surface-500">
            Redirecting you to the dashboard...
          </p>
        </>
      )}
      {status === "error" && (
        <>
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-900 dark:text-red-400">
            ✗
          </div>
          <p className="text-sm text-red-500">{error}</p>
          <button
            onClick={() => router.push("/login")}
            className="text-sm font-medium text-primary-600 hover:underline"
          >
            Back to login
          </button>
        </>
      )}
    </CardContent>
  )
}

export default function AuthCallbackPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-primary-50 via-white to-primary-50 p-4 dark:from-surface-950 dark:via-surface-900 dark:to-surface-950">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle>Connecting your account...</CardTitle>
        </CardHeader>
        <Suspense
          fallback={
            <CardContent className="flex flex-col items-center gap-4 text-center">
              <Loader2 className="h-12 w-12 animate-spin text-primary-600" />
              <p className="text-sm text-surface-500">
                Loading...
              </p>
            </CardContent>
          }
        >
          <CallbackContent />
        </Suspense>
      </Card>
    </div>
  )
}
